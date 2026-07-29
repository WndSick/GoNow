import { prisma } from "../config/prisma";
import {
  ActivityStatus,
  ActivityType,
  ParticipantStatus,
} from "../generated/prisma/enums";
import { HttpError } from "../utils/httpError";
import { boundingBoxKm, distanceKm } from "../utils/geo";
import { redis } from "../config/redis";

export type CreateActivityInput = {
  title: string;
  type: (typeof ActivityType)[keyof typeof ActivityType];
  locationName?: string;
  lat: number;
  lng: number;
  time: Date;
  minPeople: number;
  maxPeople: number;
  createdById: string;
};

export type JoinLeaveActivityInput = {
  activityId: string;
  userId: string;
};

export function assertNonNegativeInt(value: number, name: string) {
  if (!Number.isInteger(value) || value < 0) {
    throw new HttpError(400, `${name} must be a non-negative integer.`);
  }
}

export function assertLatLng(lat: number, lng: number) {
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new HttpError(400, "Invalid lat/lng bounds.");
  }
}

export function evaluateActivityState(activity: {
  status: ActivityStatus;
  isTimeDecided: boolean;
  isLocationDecided: boolean;
  minPeople: number;
  maxPeople: number;
  joinedCount: number;
}): ActivityStatus {
  if (
    activity.status === ActivityStatus.CANCELLED ||
    activity.status === ActivityStatus.COMPLETED ||
    activity.status === ActivityStatus.PENDING_COMPLETION ||
    activity.status === ActivityStatus.LOCKED
  ) {
    return activity.status;
  }

  if (activity.joinedCount < activity.minPeople) {
    return ActivityStatus.MATCHING;
  }

  if (activity.isTimeDecided && activity.isLocationDecided) {
    if (activity.joinedCount >= activity.maxPeople) {
      return ActivityStatus.CONFIRMED;
    }
    return ActivityStatus.PUBLIC;
  }

  return ActivityStatus.TEMP_GROUP;
}

async function refreshLockStatus(tx: any, activityId: string, now: Date) {
  const activity = await tx.activity.findUnique({
    where: { id: activityId },
    select: { id: true, status: true, time: true, isTimeDecided: true, isLocationDecided: true, decisionDeadline: true },
  });

  if (!activity) throw new HttpError(404, "Activity not found.");
  if (
    activity.status === ActivityStatus.CANCELLED || 
    activity.status === ActivityStatus.COMPLETED ||
    activity.status === ActivityStatus.PENDING_COMPLETION
  ) {
    return activity.status;
  }
  if (activity.status === ActivityStatus.LOCKED) return activity.status;

  // Enforce decisionDeadline: auto cancel if exceeded and not decided
  if (!activity.isTimeDecided || !activity.isLocationDecided) {
    if (activity.decisionDeadline && activity.decisionDeadline.getTime() <= now.getTime()) {
      await tx.activity.update({
        where: { id: activityId },
        data: { status: ActivityStatus.CANCELLED },
      });
      return ActivityStatus.CANCELLED;
    }
  }

  // Lock 1 hour before the activity starts.
  const shouldLock = activity.time.getTime() - 60 * 60 * 1000 <= now.getTime();
  if (!shouldLock) return activity.status;

  await tx.activity.update({
    where: { id: activityId },
    data: { status: ActivityStatus.LOCKED },
    select: { id: true, status: true },
  });

  return ActivityStatus.LOCKED;
}

export async function createActivity(input: CreateActivityInput) {
  if (!input.title.trim()) throw new HttpError(400, "title is required.");
  assertLatLng(input.lat, input.lng);
  if (input.maxPeople < input.minPeople) {
    throw new HttpError(400, "maxPeople must be >= minPeople.");
  }
  assertNonNegativeInt(input.minPeople, "minPeople");
  assertNonNegativeInt(input.maxPeople, "maxPeople");

  const isDecided = input.type === ActivityType.DEPENDENT;
  
  // Create as MATCHING initially, or evaluate if needed.
  // We'll just set the decided flags based on type for MVP compatibility.
  return prisma.activity.create({
    data: {
      title: input.title,
      type: input.type,
      locationName: input.locationName,
      lat: input.lat,
      lng: input.lng,
      time: input.time,
      minPeople: input.minPeople,
      maxPeople: input.maxPeople,
      status: ActivityStatus.MATCHING,
      isTimeDecided: isDecided,
      isLocationDecided: isDecided,
      createdById: input.createdById,
      participants: {
        create: {
          userId: input.createdById,
        }
      }
    },
    select: {
      id: true,
      title: true,
      type: true,
      lat: true,
      lng: true,
      time: true,
      minPeople: true,
      maxPeople: true,
      status: true,
      createdById: true,
      createdAt: true,
    },
  });
}

async function countActiveParticipants(tx: any, activityId: string) {
  return tx.participant.count({
    where: {
      activityId,
      status: {
        in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED],
      },
    },
  });
}

export async function checkMinMaxConstraints(
  tx: any,
  activityId: string
) {
  const activity = await tx.activity.findUnique({
    where: { id: activityId },
    select: {
      id: true,
      minPeople: true,
      maxPeople: true,
      status: true,
      type: true,
      time: true,
      isTimeDecided: true,
      isLocationDecided: true,
    },
  });
  if (!activity) throw new HttpError(404, "Activity not found.");
  if (
    activity.status === ActivityStatus.CANCELLED || 
    activity.status === ActivityStatus.COMPLETED ||
    activity.status === ActivityStatus.PENDING_COMPLETION
  ) {
    return activity.status;
  }

  // Lock 1 hour before the activity starts.
  const lockedOrCurrent = await refreshLockStatus(tx, activityId, new Date());
  if (lockedOrCurrent === ActivityStatus.LOCKED || lockedOrCurrent === ActivityStatus.CANCELLED) return lockedOrCurrent;

  const current = await countActiveParticipants(tx, activityId);

  let desired = evaluateActivityState({
    status: activity.status,
    isTimeDecided: activity.isTimeDecided,
    isLocationDecided: activity.isLocationDecided,
    minPeople: activity.minPeople,
    maxPeople: activity.maxPeople,
    joinedCount: current,
  });

  if (activity.status !== desired) {
    await tx.activity.update({
      where: { id: activityId },
      data: { status: desired },
    });
  }
  return desired;
}

export async function joinActivity(input: JoinLeaveActivityInput) {
  // Join is concurrency-sensitive (must not exceed maxPeople), so we use
  // a DB transaction and lock the activity row for correctness.
  return prisma.$transaction(async (tx) => {
    const { activityId, userId } = input;

    const activity = await tx.activity.findUnique({
      where: { id: activityId },
      select: {
        id: true,
        maxPeople: true,
        minPeople: true,
        status: true,
        time: true,
      },
    });
    if (!activity) throw new HttpError(404, "Activity not found.");
    if (
      activity.status === ActivityStatus.CANCELLED ||
      activity.status === ActivityStatus.COMPLETED ||
      activity.status === ActivityStatus.PENDING_COMPLETION
    ) {
      throw new HttpError(409, `Cannot join activity in status ${activity.status}.`);
    }

    // Lock activity row to prevent concurrent joins from overshooting maxPeople.
    await tx.$queryRaw`SELECT "id" FROM "Activity" WHERE "id" = ${activityId} FOR UPDATE`;

    const existing = await tx.participant.findUnique({
      where: { userId_activityId: { userId, activityId } },
    });

    const alreadyActive = !!existing && existing.status !== ParticipantStatus.LEFT;

    const lockedStatus = await refreshLockStatus(tx, activityId, new Date());
    if (lockedStatus === ActivityStatus.LOCKED && !alreadyActive) {
      throw new HttpError(409, "Activity is locked; cannot join anymore.");
    }

    // Only enforce maxPeople when this join increases active participants.
    if (!alreadyActive) {
      const current = await countActiveParticipants(tx, activityId);
      if (current >= activity.maxPeople) throw new HttpError(409, "Activity is full.");

      if (existing) {
        await tx.participant.update({
          where: { id: existing.id },
          data: { status: ParticipantStatus.JOINED, committed: false },
        });
      } else {
        await tx.participant.create({
          data: {
            userId,
            activityId,
            status: ParticipantStatus.JOINED,
            committed: false,
          },
        });
      }
    }

    // Update activity status based on min/max constraints.
    await checkMinMaxConstraints(tx, activityId);

    return { activityId, userId, joined: true, alreadyActive };
  }, { timeout: 15000 });
}

export async function leaveActivity(input: JoinLeaveActivityInput) {
  return prisma.$transaction(async (tx) => {
    const { activityId, userId } = input;

    await tx.$queryRaw`SELECT "id" FROM "Activity" WHERE "id" = ${activityId} FOR UPDATE`;

    const participant = await tx.participant.findUnique({
      where: { userId_activityId: { userId, activityId } },
    });
    if (!participant) throw new HttpError(404, "Not a participant of this activity.");
    if (participant.status === ParticipantStatus.LEFT) {
      return { activityId, userId, left: true };
    }

    const lockedStatus = await refreshLockStatus(tx, activityId, new Date());
    if (lockedStatus === ActivityStatus.LOCKED) {
      throw new HttpError(409, "Activity is locked; cannot leave now.");
    }

    // Mark as left. (Commitment/payment release handled later; MVP keeps it simple.)
    await tx.participant.update({
      where: { id: participant.id },
      data: { status: ParticipantStatus.LEFT, committed: false },
    });

    await checkMinMaxConstraints(tx, activityId);
    return { activityId, userId, left: true };
  }, { timeout: 15000 });
}

export async function updateStatus(activityId: string, status: string) {
  // Minimal endpoint-level helper; service-layer callers should validate status.
  return prisma.activity.update({
    where: { id: activityId },
    data: { status: status as any },
    select: { id: true, status: true },
  });
}

export type NearbyActivity = {
  id: string;
  title: string;
  type: (typeof ActivityType)[keyof typeof ActivityType];
  lat: number;
  lng: number;
  time: Date;
  minPeople: number;
  maxPeople: number;
  status: (typeof ActivityStatus)[keyof typeof ActivityStatus];
  distanceKm: number;
  joinedCount: number;
};

export async function findNearbyActivities(params: {
  lat: number;
  lng: number;
  radiusKm: number;
  statuses?: Array<(typeof ActivityStatus)[keyof typeof ActivityStatus]>;
  limit?: number;
  cursor?: string;
}) {
  const { lat, lng, radiusKm, statuses, limit = 20, cursor } = params;
  assertLatLng(lat, lng);
  if (radiusKm <= 0 || radiusKm > 500) {
    throw new HttpError(400, "radiusKm must be > 0 and <= 500.");
  }

  const statusStr = params.statuses?.join(",") || "default";
  // We use lat/lng rounded to 2 decimal places to simulate a ~1.1km geohash block key
  const geohashApprox = `${lat.toFixed(2)}_${lng.toFixed(2)}`;
  const cacheKey = `nearby:${geohashApprox}:${radiusKm}:${statusStr}`;

  let cached = null;
  if (redis.status === "ready") {
    try {
      cached = await redis.get(cacheKey);
    } catch (e) {
      console.warn("Redis GET failed:", e);
    }
  }

  if (cached) {
    const parsed = JSON.parse(cached);
    return parsed.map((a: any) => ({ ...a, time: new Date(a.time) }));
  }

  const { minLat, maxLat, minLng, maxLng } = boundingBoxKm(lat, lng, radiusKm);

  const statusesFilter = params.statuses?.length
    ? params.statuses
    : [
        ActivityStatus.MATCHING,
        ActivityStatus.TEMP_GROUP,
        ActivityStatus.CONFIRMED,
        ActivityStatus.PUBLIC,
      ];

  const raw = await prisma.activity.findMany({
    where: {
      status: { in: statusesFilter },
      lat: { gte: minLat, lte: maxLat },
      lng: { gte: minLng, lte: maxLng },
    },
    select: {
      id: true,
      title: true,
      type: true,
      lat: true,
      lng: true,
      time: true,
      minPeople: true,
      maxPeople: true,
      status: true,
      participants: {
        where: { status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] } },
        select: { id: true },
      },
    },
  });

  let boostedList: string[] = [];
  if (redis.status === "ready") {
    try {
      boostedList = await redis.smembers("boosted_activities");
    } catch (e) {
      console.warn("Redis SMEMBERS failed:", e);
    }
  }
  const boostedSet = new Set(boostedList);
  const nowTime = Date.now();

  const activities: NearbyActivity[] = raw
    .map((a) => {
      const d = distanceKm(lat, lng, a.lat, a.lng);
      
      const timeRemainingHours = (a.time.getTime() - nowTime) / (1000 * 60 * 60);
      const recentActivityBoost = boostedSet.has(a.id);
      const currentPeople = a.participants.length;

      let score = 0;
      if (currentPeople < a.minPeople) {
        score += (a.minPeople - currentPeople) * 5;
      }
      if (timeRemainingHours > 0 && timeRemainingHours < 6) {
        score += 3;
      }
      if (recentActivityBoost) {
        score += 2;
      }

      return {
        id: a.id,
        title: a.title,
        type: a.type,
        lat: a.lat,
        lng: a.lng,
        time: a.time,
        minPeople: a.minPeople,
        maxPeople: a.maxPeople,
        status: a.status,
        distanceKm: d,
        joinedCount: currentPeople,
        score
      } as NearbyActivity & { score: number };
    })
    .filter((a) => a.distanceKm <= radiusKm)
    .sort((x, y) => {
      if (y.score !== x.score) return y.score - x.score;
      return x.distanceKm - y.distanceKm;
    });

  if (redis.status === "ready") {
    try {
      await redis.setex(cacheKey, 10, JSON.stringify(activities));
    } catch (e) {
      console.warn("Redis SETEX failed:", e);
    }
  }

  const startIndex = cursor ? activities.findIndex(a => a.id === cursor) + 1 : 0;
  const safeStart = startIndex > 0 || !cursor ? startIndex : 0;
  
  return activities.slice(safeStart, safeStart + limit);
}

