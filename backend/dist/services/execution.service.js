"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mergeGroups = mergeGroups;
exports.autoCancel = autoCancel;
exports.boostActivities = boostActivities;
exports.recoverActivity = recoverActivity;
const httpError_1 = require("../utils/httpError");
const prisma_1 = require("../config/prisma");
const enums_1 = require("../generated/prisma/enums");
const redis_1 = require("../config/redis");
const logger_1 = require("../utils/logger");
async function mergeGroups(activityId) {
    return prisma_1.prisma.$transaction(async (tx) => {
        const activity = await tx.activity.findUnique({
            where: { id: activityId },
            include: {
                participants: { where: { status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] } } }
            }
        });
        if (!activity)
            throw new httpError_1.HttpError(404, "Activity not found.");
        if (activity.participants.length >= activity.minPeople)
            return { merged: false };
        if (!activity.geohash)
            return { merged: false };
        // Safety check: must not be completely finalized
        if (activity.status !== enums_1.ActivityStatus.MATCHING && activity.status !== enums_1.ActivityStatus.TEMP_GROUP) {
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
                status: { in: [enums_1.ActivityStatus.MATCHING, enums_1.ActivityStatus.TEMP_GROUP] }
            },
            include: {
                participants: { where: { status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] } } }
            }
        });
        if (!similar)
            return { merged: false };
        // Prevent combined size exceeding maxPeople
        const newParticipants = similar.participants.filter(sp => !activity.participants.some(ap => ap.userId === sp.userId));
        const newCount = activity.participants.length + newParticipants.length;
        if (newCount > activity.maxPeople) {
            return { merged: false, reason: "Combined maxPeople exceeded" };
        }
        if (newParticipants.length > 0) {
            await tx.participant.createMany({
                data: newParticipants.map(p => ({
                    userId: p.userId,
                    activityId: activity.id,
                    status: enums_1.ParticipantStatus.JOINED,
                    committed: false,
                    checkedIn: false
                }))
            });
        }
        await tx.activity.update({
            where: { id: similar.id },
            data: { status: enums_1.ActivityStatus.CANCELLED }
        });
        let newStatus = activity.status;
        if (newCount >= activity.minPeople) {
            newStatus = (activity.isTimeDecided && activity.isLocationDecided) ? enums_1.ActivityStatus.PUBLIC : enums_1.ActivityStatus.TEMP_GROUP;
        }
        if (newStatus !== activity.status) {
            await tx.activity.update({
                where: { id: activity.id },
                data: { status: newStatus }
            });
        }
        logger_1.logger.info("GROUP_MERGED", {
            targetActivityId: activity.id,
            mergedActivityId: similar.id,
            newParticipantCount: newCount
        });
        return { merged: true, mergedWith: similar.id, newCount };
    });
}
async function autoCancel(activityId) {
    const activity = await prisma_1.prisma.activity.findUnique({
        where: { id: activityId },
        select: { id: true, status: true, time: true, minPeople: true, maxPeople: true },
    });
    if (!activity)
        throw new httpError_1.HttpError(404, "Activity not found.");
    if (activity.status === enums_1.ActivityStatus.CANCELLED ||
        activity.status === enums_1.ActivityStatus.COMPLETED ||
        activity.status === enums_1.ActivityStatus.PENDING_COMPLETION) {
        return { cancelled: false };
    }
    const joined = await prisma_1.prisma.participant.count({
        where: {
            activityId,
            status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] },
        },
    });
    if (activity.time <= new Date()) {
        if (joined < activity.minPeople) {
            await prisma_1.prisma.activity.update({
                where: { id: activityId },
                data: { status: enums_1.ActivityStatus.CANCELLED },
            });
            logger_1.logger.info("ACTIVITY_CANCELLED", { activityId, reason: "Auto-cancel criteria met (time passed, insufficient participants)" });
            return { cancelled: true };
        }
        else {
            await prisma_1.prisma.activity.update({
                where: { id: activityId },
                data: { status: enums_1.ActivityStatus.PENDING_COMPLETION },
            });
            logger_1.logger.info("ACTIVITY_PENDING_COMPLETION", { activityId, reason: "Time passed, sufficient participants, waiting for attendance votes" });
            return { cancelled: false, transitioned: true, status: enums_1.ActivityStatus.PENDING_COMPLETION };
        }
    }
    return { cancelled: false };
}
async function boostActivities() {
    const activities = await prisma_1.prisma.activity.findMany({
        where: {
            status: { in: [enums_1.ActivityStatus.MATCHING, enums_1.ActivityStatus.TEMP_GROUP] }
        },
        include: {
            _count: {
                select: {
                    participants: { where: { status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] } } }
                }
            }
        }
    });
    const boostedList = [];
    for (const act of activities) {
        // Boost if only 1 person away from minPeople
        if (act._count.participants === act.minPeople - 1) {
            boostedList.push(act.id);
        }
    }
    if (boostedList.length > 0) {
        await redis_1.redis.sadd("boosted_activities", ...boostedList);
        await redis_1.redis.expire("boosted_activities", 600); // 10 minutes TTL
    }
    else {
        // Careful: del throws if key not found but generally safe in ioredis
        await redis_1.redis.del("boosted_activities");
    }
    return { boosted: boostedList.length, activities: boostedList };
}
async function recoverActivity(activityId) {
    return prisma_1.prisma.$transaction(async (tx) => {
        const activity = await tx.activity.findUnique({
            where: { id: activityId },
            include: {
                _count: {
                    select: { participants: { where: { status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] } } } }
                }
            }
        });
        if (!activity)
            throw new httpError_1.HttpError(404, "Activity not found");
        if (activity._count.participants < activity.minPeople && activity.status === enums_1.ActivityStatus.PUBLIC) {
            await tx.activity.update({
                where: { id: activity.id },
                data: { status: enums_1.ActivityStatus.TEMP_GROUP }
            });
            await redis_1.redis.sadd("boosted_activities", activity.id);
            return { recovered: true, status: enums_1.ActivityStatus.TEMP_GROUP };
        }
        return { recovered: false, status: activity.status };
    });
}
