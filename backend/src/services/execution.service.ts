import { HttpError } from "../utils/httpError";
import { prisma } from "../config/prisma";
import { ActivityStatus, ParticipantStatus } from "../generated/prisma/enums";
import { redis } from "../config/redis";
import { logger } from "../utils/logger";

export async function mergeGroups(activityId: string) {
  return prisma.$transaction(async (tx) => {
    const activity = await tx.activity.findUnique({
      where: { id: activityId },
      include: {
        participants: { where: { status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] } } }
      }
    });

    if (!activity) throw new HttpError(404, "Activity not found.");
    if (activity.participants.length >= activity.minPeople) return { merged: false };
    if (!activity.geohash) return { merged: false };
    
    // Safety check: must not be completely finalized
    if (activity.status !== ActivityStatus.MATCHING && activity.status !== ActivityStatus.TEMP_GROUP) {
      return { merged: false };
    }

    // 1-hour time constraints
    const timeWindowStart = new Date(activity.time.getTime() - 1 * 60 * 60 * 1000);
    const timeWindowEnd = new Date(activity.time.getTime() + 1 * 60 * 60 * 1000);

    const similar = await tx.activity.findFirst({
      where: {
        id: { not: activityId },
        type: activity.type,
        geohash: activity.geohash,
        time: { gte: timeWindowStart, lte: timeWindowEnd },
        status: { in: [ActivityStatus.MATCHING, ActivityStatus.TEMP_GROUP] }
      },
      include: {
        participants: { where: { status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] } } }
      }
    });

    if (!similar) return { merged: false };

    // Prevent combined size exceeding maxPeople
    const newParticipants = similar.participants.filter(sp => 
      !activity.participants.some(ap => ap.userId === sp.userId)
    );
    const newCount = activity.participants.length + newParticipants.length;

    if (newCount > activity.maxPeople) {
      return { merged: false, reason: "Combined maxPeople exceeded" };
    }

    if (newParticipants.length > 0) {
      await tx.participant.createMany({
        data: newParticipants.map(p => ({
          userId: p.userId,
          activityId: activity.id,
          status: ParticipantStatus.JOINED,
          committed: false,
          checkedIn: false
        }))
      });
    }

    await tx.activity.update({
      where: { id: similar.id },
      data: { status: ActivityStatus.CANCELLED }
    });

    let newStatus: ActivityStatus = activity.status;
    if (newCount >= activity.minPeople) {
      newStatus = (activity.isTimeDecided && activity.isLocationDecided) ? ActivityStatus.PUBLIC : ActivityStatus.TEMP_GROUP;
    }
    
    if (newStatus !== activity.status) {
      await tx.activity.update({
        where: { id: activity.id },
        data: { status: newStatus }
      });
    }

    logger.info("GROUP_MERGED", {
      targetActivityId: activity.id,
      mergedActivityId: similar.id,
      newParticipantCount: newCount
    });

    return { merged: true, mergedWith: similar.id, newCount };
  });
}

export async function autoCancel(activityId: string) {
  const activity = await prisma.activity.findUnique({
    where: { id: activityId },
    select: { id: true, status: true, time: true, minPeople: true, maxPeople: true },
  });
  if (!activity) throw new HttpError(404, "Activity not found.");
  if (
    activity.status === ActivityStatus.CANCELLED ||
    activity.status === ActivityStatus.COMPLETED ||
    activity.status === ActivityStatus.PENDING_COMPLETION
  ) {
    return { cancelled: false };
  }

  const joined = await prisma.participant.count({
    where: {
      activityId,
      status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] },
    },
  });

  if (activity.time <= new Date()) {
    if (joined < activity.minPeople) {
      await prisma.activity.update({
        where: { id: activityId },
        data: { status: ActivityStatus.CANCELLED },
      });
      logger.info("ACTIVITY_CANCELLED", { activityId, reason: "Auto-cancel criteria met (time passed, insufficient participants)" });
      return { cancelled: true };
    } else {
      await prisma.activity.update({
        where: { id: activityId },
        data: { status: ActivityStatus.PENDING_COMPLETION },
      });
      logger.info("ACTIVITY_PENDING_COMPLETION", { activityId, reason: "Time passed, sufficient participants, waiting for attendance votes" });
      return { cancelled: false, transitioned: true, status: ActivityStatus.PENDING_COMPLETION };
    }
  }

  return { cancelled: false };
}

export async function boostActivities() {
  const activities = await prisma.activity.findMany({
    where: {
      status: { in: [ActivityStatus.MATCHING, ActivityStatus.TEMP_GROUP] }
    },
    include: {
      _count: {
        select: {
          participants: { where: { status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] } } }
        }
      }
    }
  });

  const boostedList: string[] = [];

  for (const act of activities) {
    // Boost if only 1 person away from minPeople
    if (act._count.participants === act.minPeople - 1) {
      boostedList.push(act.id);
    }
  }

  if (boostedList.length > 0) {
    await redis.sadd("boosted_activities", ...boostedList);
    await redis.expire("boosted_activities", 600); // 10 minutes TTL
  } else {
    // Careful: del throws if key not found but generally safe in ioredis
    await redis.del("boosted_activities");
  }

  return { boosted: boostedList.length, activities: boostedList };
}

export async function recoverActivity(activityId: string) {
  return prisma.$transaction(async (tx) => {
    const activity = await tx.activity.findUnique({
      where: { id: activityId },
      include: {
        _count: {
          select: { participants: { where: { status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] } } } }
        }
      }
    });

    if (!activity) throw new HttpError(404, "Activity not found");

    if (activity._count.participants < activity.minPeople && activity.status === ActivityStatus.PUBLIC) {
      await tx.activity.update({
        where: { id: activity.id },
        data: { status: ActivityStatus.TEMP_GROUP }
      });

      await redis.sadd("boosted_activities", activity.id);
      
      return { recovered: true, status: ActivityStatus.TEMP_GROUP };
    }

    return { recovered: false, status: activity.status };
  });
}
