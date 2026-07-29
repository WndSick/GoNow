import { prisma } from "../config/prisma";
import { HttpError } from "../utils/httpError";
import { ActivityStatus, ParticipantStatus } from "../generated/prisma/enums";
import { evaluateActivityState } from "./activity.service";

export async function proposeOption(activityId: string, userId: string, time: Date, locationName: string, lat: number, lng: number) {
  const activity = await prisma.activity.findUnique({
    where: { id: activityId },
    include: {
      participants: {
        where: { userId, status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] } }
      }
    }
  });

  if (!activity) throw new HttpError(404, "Activity not found");
  if (activity.participants.length === 0) throw new HttpError(403, "Must be a participant to propose");
  if (activity.status === ActivityStatus.CANCELLED || activity.status === ActivityStatus.COMPLETED || activity.status === ActivityStatus.LOCKED) {
    throw new HttpError(400, "Activity status does not allow proposing");
  }
  if (activity.isTimeDecided && activity.isLocationDecided) throw new HttpError(400, "Activity already decided");

  // Clear previous vote (assuming one vote per user)
  await prisma.decisionVote.deleteMany({
    where: { activityId, userId }
  });

  // Create an initial vote to act as the "proposed option"
  const vote = await prisma.decisionVote.create({
    data: {
      activityId,
      userId,
      proposedTime: time,
      proposedLocationName: locationName,
      proposedLat: lat,
      proposedLng: lng
    }
  });

  return vote;
}

export async function voteOption(activityId: string, userId: string, optionId: string) {
  const option = await prisma.decisionVote.findUnique({
    where: { id: optionId }
  });

  if (!option || option.activityId !== activityId) throw new HttpError(404, "Option not found");

  const activity = await prisma.activity.findUnique({
    where: { id: activityId },
    include: {
      participants: {
        where: { userId, status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] } }
      }
    }
  });
  if (!activity) throw new HttpError(404, "Activity not found");
  if (activity.participants.length === 0) throw new HttpError(403, "Must be a participant to vote");
  if (activity.status === ActivityStatus.CANCELLED || activity.status === ActivityStatus.COMPLETED || activity.status === ActivityStatus.LOCKED) {
    throw new HttpError(400, "Activity status does not allow voting");
  }
  if (activity.isTimeDecided && activity.isLocationDecided) throw new HttpError(400, "Activity already decided");

  // Check if they already voted for this exactly
  const existingVote = await prisma.decisionVote.findFirst({
    where: {
       activityId,
       userId,
       proposedTime: option.proposedTime, 
       proposedLocationName: option.proposedLocationName,
       proposedLat: option.proposedLat,
       proposedLng: option.proposedLng
    }
  });

  if (existingVote) return existingVote; // Idempotent

  await prisma.decisionVote.deleteMany({
    where: { activityId, userId }
  });

  const vote = await prisma.decisionVote.create({
    data: {
      activityId,
      userId,
      proposedTime: option.proposedTime,
      proposedLocationName: option.proposedLocationName,
      proposedLat: option.proposedLat,
      proposedLng: option.proposedLng
    }
  });

  return vote;
}

export async function finalizeDecision(activityId: string) {
  return prisma.$transaction(async (tx) => {
    // Lock activity
    await tx.$queryRaw`SELECT "id" FROM "Activity" WHERE "id" = ${activityId} FOR UPDATE`;

    const activity = await tx.activity.findUnique({
      where: { id: activityId },
      include: { participants: { where: { status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] } } } }
    });

    if (!activity) throw new HttpError(404, "Activity not found");
    if (activity.isTimeDecided && activity.isLocationDecided) return { finalized: true, activity };

    const votes = await tx.decisionVote.findMany({
      where: { activityId }
    });

    if (votes.length === 0) {
      throw new HttpError(400, "No votes to finalize");
    }

    // Tally votes by unique (time, location) combo
    const tally: Record<string, { count: number; time: Date; locationName: string; lat: number; lng: number }> = {};
    for (const v of votes) {
      const key = `${v.proposedTime.getTime()}_${v.proposedLocationName}_${v.proposedLat}_${v.proposedLng}`;
      if (!tally[key]) {
        tally[key] = { count: 0, time: v.proposedTime, locationName: v.proposedLocationName, lat: v.proposedLat, lng: v.proposedLng };
      }
      tally[key].count++;
    }

    // Find the option with the most votes
    let winner = Object.values(tally)[0];
    for (const option of Object.values(tally)) {
      if (option.count > winner.count) {
        winner = option;
      }
    }

    // Are we at majority, or past deadline?
    const participantsCount = activity.participants.length;
    const isMajority = winner.count > participantsCount / 2;
    const isPastDeadline = activity.decisionDeadline && activity.decisionDeadline.getTime() <= Date.now();

    if (isMajority || isPastDeadline) {
      const desiredStatus = evaluateActivityState({
        status: activity.status,
        isTimeDecided: true,
        isLocationDecided: true,
        minPeople: activity.minPeople,
        maxPeople: activity.maxPeople,
        joinedCount: participantsCount
      });

      const updated = await tx.activity.update({
        where: { id: activityId },
        data: {
          time: winner.time,
          locationName: winner.locationName,
          lat: winner.lat,
          lng: winner.lng,
          isTimeDecided: true,
          isLocationDecided: true,
          status: desiredStatus
        }
      });

      return { finalized: true, modified: true, winner: { time: winner.time, locationName: winner.locationName, lat: winner.lat, lng: winner.lng }, activity: updated };
    }

    return { finalized: false, reason: "No majority and deadline not reached", winner: { time: winner.time, locationName: winner.locationName, lat: winner.lat, lng: winner.lng } };
  });
}

export async function getDecisions(activityId: string) {
  return prisma.decisionVote.findMany({
    where: { activityId },
    include: {
      user: { select: { id: true, name: true, trustScore: true } }
    },
    orderBy: { createdAt: "asc" }
  });
}

export async function hostFinalizeDecision(
  activityId: string,
  userId: string,
  time: Date,
  locationName: string,
  lat: number,
  lng: number
) {
  const activity = await prisma.activity.findUnique({ where: { id: activityId } });
  if (!activity) {
    throw new HttpError(404, "Activity not found");
  }
  if (activity.createdById !== userId) {
    throw new HttpError(403, "Only host can finalize");
  }

  const updated = await prisma.activity.update({
    where: { id: activityId },
    data: {
      time,
      locationName,
      lat,
      lng,
      isTimeDecided: true,
      isLocationDecided: true,
      status: (activity.status === ActivityStatus.TEMP_GROUP || activity.status === ActivityStatus.MATCHING) 
        ? ActivityStatus.CONFIRMED 
        : activity.status
    }
  });

  return updated;
}
