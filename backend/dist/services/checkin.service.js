"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkIn = checkIn;
exports.peerValidate = peerValidate;
const prisma_1 = require("../config/prisma");
const httpError_1 = require("../utils/httpError");
const geo_1 = require("../utils/geo");
const enums_1 = require("../generated/prisma/enums");
const redis_1 = require("../config/redis");
const logger_1 = require("../utils/logger");
async function checkIn(userId, activityId, lat, lng) {
    const activity = await prisma_1.prisma.activity.findUnique({
        where: { id: activityId },
        include: {
            participants: { where: { userId, status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] } } }
        }
    });
    if (!activity)
        throw new httpError_1.HttpError(404, "Activity not found");
    if (activity.participants.length === 0)
        throw new httpError_1.HttpError(403, "Not a participant");
    if (!activity.isTimeDecided || !activity.isLocationDecided)
        throw new httpError_1.HttpError(400, "Activity time/location not finalized");
    const now = Date.now();
    const activityTime = activity.time.getTime();
    const thirtyMins = 30 * 60 * 1000;
    if (Math.abs(now - activityTime) > thirtyMins) {
        logger_1.logger.info("CHECKIN_FAILED", { activityId, userId, reason: "Outside time window" });
        throw new httpError_1.HttpError(400, "Check-in only allowed within ±30 minutes of activity time");
    }
    const dist = (0, geo_1.distanceKm)(lat, lng, activity.lat, activity.lng);
    const isVerified = dist <= 0.3;
    const checkin = await prisma_1.prisma.checkIn.upsert({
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
        await prisma_1.prisma.participant.update({
            where: { userId_activityId: { userId, activityId } },
            data: { checkedIn: true, status: enums_1.ParticipantStatus.ATTENDED }
        });
        logger_1.logger.info("CHECKIN_SUCCESS", { activityId, userId, method: "gps" });
        // Evaluate Completion sweep
        const activeParticipants = await prisma_1.prisma.participant.count({
            where: { activityId, status: enums_1.ParticipantStatus.JOINED }
        });
        if (activeParticipants === 0) {
            await prisma_1.prisma.activity.update({
                where: { id: activityId },
                data: { status: "COMPLETED" }
            });
        }
    }
    else {
        logger_1.logger.info("CHECKIN_FAILED", { activityId, userId, reason: "Too far from location", distanceKm: dist });
    }
    return { checkedIn: true, verified: isVerified, distanceKm: dist };
}
async function peerValidate(activityId, validatorUserId, targetUserId) {
    if (validatorUserId === targetUserId)
        throw new httpError_1.HttpError(400, "Cannot self-validate");
    const participants = await prisma_1.prisma.participant.findMany({
        where: {
            activityId,
            status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] }
        }
    });
    const validator = participants.find(p => p.userId === validatorUserId);
    const target = participants.find(p => p.userId === targetUserId);
    if (!validator || !target)
        throw new httpError_1.HttpError(403, "Both users must be active participants to peer validate");
    // Track unique votes in Redis
    const votesKey = `checkin_votes:${activityId}:${targetUserId}`;
    await redis_1.redis.sadd(votesKey, validatorUserId);
    const voteCount = await redis_1.redis.scard(votesKey);
    await redis_1.redis.expire(votesKey, 24 * 60 * 60);
    const totalParticipants = participants.length;
    let quorumMet = false;
    if (totalParticipants === 2) {
        quorumMet = (voteCount >= 1);
    }
    else {
        quorumMet = (voteCount >= 2 || voteCount >= totalParticipants / 2);
    }
    if (quorumMet) {
        const checkin = await prisma_1.prisma.checkIn.findUnique({
            where: { userId_activityId: { userId: targetUserId, activityId } }
        });
        if (!checkin) {
            await prisma_1.prisma.checkIn.create({
                data: {
                    userId: targetUserId,
                    activityId,
                    lat: 0,
                    lng: 0,
                    verified: false,
                    peerValidated: true
                }
            });
        }
        else {
            await prisma_1.prisma.checkIn.update({
                where: { id: checkin.id },
                data: { peerValidated: true }
            });
        }
        await prisma_1.prisma.participant.update({
            where: { userId_activityId: { userId: targetUserId, activityId } },
            data: { status: enums_1.ParticipantStatus.ATTENDED, checkedIn: true }
        });
        logger_1.logger.info("CHECKIN_SUCCESS", { activityId, userId: targetUserId, method: "peer_quorum", votes: voteCount });
        // Evaluate Completion sweep
        const activeParticipants = await prisma_1.prisma.participant.count({
            where: { activityId, status: enums_1.ParticipantStatus.JOINED }
        });
        if (activeParticipants === 0) {
            await prisma_1.prisma.activity.update({
                where: { id: activityId },
                data: { status: "COMPLETED" }
            });
        }
        return { peerValidated: true, quorumMet: true, targetUserId };
    }
    logger_1.logger.info("CHECKIN_FAILED", { activityId, userId: targetUserId, reason: "Quorum not yet met", currentVotes: voteCount });
    return { peerValidated: false, quorumMet: false, targetUserId, currentVotes: voteCount };
}
