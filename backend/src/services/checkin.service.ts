import { prisma } from "../config/prisma";
import { HttpError } from "../utils/httpError";
import { distanceKm } from "../utils/geo";
import { ParticipantStatus } from "../generated/prisma/enums";
import { redis } from "../config/redis";
import { logger } from "../utils/logger";

export async function checkIn(userId: string, activityId: string, lat: number, lng: number) {
  const activity = await prisma.activity.findUnique({
    where: { id: activityId },
    include: {
      participants: { where: { userId, status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] } } }
    }
  });

  if (!activity) throw new HttpError(404, "Activity not found");
  if (activity.participants.length === 0) throw new HttpError(403, "Not a participant");
  if (!activity.isTimeDecided || !activity.isLocationDecided) throw new HttpError(400, "Activity time/location not finalized");

  const now = Date.now();
  const activityTime = activity.time.getTime();
  const thirtyMins = 30 * 60 * 1000;
  
  if (Math.abs(now - activityTime) > thirtyMins) {
    logger.info("CHECKIN_FAILED", { activityId, userId, reason: "Outside time window" });
    throw new HttpError(400, "Check-in only allowed within ±30 minutes of activity time");
  }

  const dist = distanceKm(lat, lng, activity.lat, activity.lng);
  const isVerified = dist <= 0.3;

  const checkin = await prisma.checkIn.upsert({
    where: {
      userId_activityId: { userId, activityId }
    },
    update: {
      lat,
      lng,
      verified: isVerified
    },
    create: {
      userId,
      activityId,
      lat,
      lng,
      verified: isVerified
    }
  });

  if (isVerified) {
    await prisma.participant.update({
      where: { userId_activityId: { userId, activityId } },
      data: { checkedIn: true, status: ParticipantStatus.ATTENDED }
    });
    logger.info("CHECKIN_SUCCESS", { activityId, userId, method: "gps" });
    
    // Evaluate Completion sweep
    const activeParticipants = await prisma.participant.count({
      where: { activityId, status: ParticipantStatus.JOINED }
    });
    if (activeParticipants === 0) {
      await prisma.activity.update({
        where: { id: activityId },
        data: { status: "COMPLETED" }
      });
    }
  } else {
    logger.info("CHECKIN_FAILED", { activityId, userId, reason: "Too far from location", distanceKm: dist });
  }

  return { checkedIn: true, verified: isVerified, distanceKm: dist };
}

export async function peerValidate(activityId: string, validatorUserId: string, targetUserId: string) {
  if (validatorUserId === targetUserId) throw new HttpError(400, "Cannot self-validate");

  const participants = await prisma.participant.findMany({
    where: {
      activityId,
      status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] }
    }
  });

  const validator = participants.find(p => p.userId === validatorUserId);
  const target = participants.find(p => p.userId === targetUserId);

  if (!validator || !target) throw new HttpError(403, "Both users must be active participants to peer validate");

  // Track unique votes in Redis
  const votesKey = `checkin_votes:${activityId}:${targetUserId}`;
  await redis.sadd(votesKey, validatorUserId);
  const voteCount = await redis.scard(votesKey);
  await redis.expire(votesKey, 24 * 60 * 60);

  const totalParticipants = participants.length;
  let quorumMet = false;

  if (totalParticipants === 2) {
    quorumMet = (voteCount >= 1);
  } else {
    quorumMet = (voteCount >= 2 || voteCount >= totalParticipants / 2);
  }

  if (quorumMet) {
    const checkin = await prisma.checkIn.findUnique({
      where: { userId_activityId: { userId: targetUserId, activityId } }
    });

    if (!checkin) {
      await prisma.checkIn.create({
        data: {
          userId: targetUserId,
          activityId,
          lat: 0,
          lng: 0,
          verified: false,
          peerValidated: true
        }
      });
    } else {
      await prisma.checkIn.update({
        where: { id: checkin.id },
        data: { peerValidated: true }
      });
    }

    await prisma.participant.update({
      where: { userId_activityId: { userId: targetUserId, activityId } },
      data: { status: ParticipantStatus.ATTENDED, checkedIn: true }
    });

    logger.info("CHECKIN_SUCCESS", { activityId, userId: targetUserId, method: "peer_quorum", votes: voteCount });
    
    // Evaluate Completion sweep
    const activeParticipants = await prisma.participant.count({
      where: { activityId, status: ParticipantStatus.JOINED }
    });
    if (activeParticipants === 0) {
      await prisma.activity.update({
        where: { id: activityId },
        data: { status: "COMPLETED" }
      });
    }

    return { peerValidated: true, quorumMet: true, targetUserId };
  }

  logger.info("CHECKIN_FAILED", { activityId, userId: targetUserId, reason: "Quorum not yet met", currentVotes: voteCount });
  return { peerValidated: false, quorumMet: false, targetUserId, currentVotes: voteCount };
}
