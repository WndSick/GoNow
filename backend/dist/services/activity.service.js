"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertNonNegativeInt = assertNonNegativeInt;
exports.assertLatLng = assertLatLng;
exports.evaluateActivityState = evaluateActivityState;
exports.createActivity = createActivity;
exports.checkMinMaxConstraints = checkMinMaxConstraints;
exports.joinActivity = joinActivity;
exports.leaveActivity = leaveActivity;
exports.updateStatus = updateStatus;
exports.findNearbyActivities = findNearbyActivities;
const prisma_1 = require("../config/prisma");
const enums_1 = require("../generated/prisma/enums");
const httpError_1 = require("../utils/httpError");
const geo_1 = require("../utils/geo");
const redis_1 = require("../config/redis");
function assertNonNegativeInt(value, name) {
    if (!Number.isInteger(value) || value < 0) {
        throw new httpError_1.HttpError(400, `${name} must be a non-negative integer.`);
    }
}
function assertLatLng(lat, lng) {
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        throw new httpError_1.HttpError(400, "Invalid lat/lng bounds.");
    }
}
function evaluateActivityState(activity) {
    if (activity.status === enums_1.ActivityStatus.CANCELLED ||
        activity.status === enums_1.ActivityStatus.COMPLETED ||
        activity.status === enums_1.ActivityStatus.PENDING_COMPLETION ||
        activity.status === enums_1.ActivityStatus.LOCKED) {
        return activity.status;
    }
    if (activity.joinedCount < activity.minPeople) {
        return enums_1.ActivityStatus.MATCHING;
    }
    if (activity.isTimeDecided && activity.isLocationDecided) {
        if (activity.joinedCount >= activity.maxPeople) {
            return enums_1.ActivityStatus.CONFIRMED;
        }
        return enums_1.ActivityStatus.PUBLIC;
    }
    return enums_1.ActivityStatus.TEMP_GROUP;
}
async function refreshLockStatus(tx, activityId, now) {
    const activity = await tx.activity.findUnique({
        where: { id: activityId },
        select: { id: true, status: true, time: true, isTimeDecided: true, isLocationDecided: true, decisionDeadline: true },
    });
    if (!activity)
        throw new httpError_1.HttpError(404, "Activity not found.");
    if (activity.status === enums_1.ActivityStatus.CANCELLED ||
        activity.status === enums_1.ActivityStatus.COMPLETED ||
        activity.status === enums_1.ActivityStatus.PENDING_COMPLETION) {
        return activity.status;
    }
    if (activity.status === enums_1.ActivityStatus.LOCKED)
        return activity.status;
    // Enforce decisionDeadline: auto cancel if exceeded and not decided
    if (!activity.isTimeDecided || !activity.isLocationDecided) {
        if (activity.decisionDeadline && activity.decisionDeadline.getTime() <= now.getTime()) {
            await tx.activity.update({
                where: { id: activityId },
                data: { status: enums_1.ActivityStatus.CANCELLED },
            });
            return enums_1.ActivityStatus.CANCELLED;
        }
    }
    // Lock 1 hour before the activity starts.
    const shouldLock = activity.time.getTime() - 60 * 60 * 1000 <= now.getTime();
    if (!shouldLock)
        return activity.status;
    await tx.activity.update({
        where: { id: activityId },
        data: { status: enums_1.ActivityStatus.LOCKED },
        select: { id: true, status: true },
    });
    return enums_1.ActivityStatus.LOCKED;
}
async function createActivity(input) {
    if (!input.title.trim())
        throw new httpError_1.HttpError(400, "title is required.");
    assertLatLng(input.lat, input.lng);
    if (input.maxPeople < input.minPeople) {
        throw new httpError_1.HttpError(400, "maxPeople must be >= minPeople.");
    }
    assertNonNegativeInt(input.minPeople, "minPeople");
    assertNonNegativeInt(input.maxPeople, "maxPeople");
    const isDecided = input.type === enums_1.ActivityType.DEPENDENT;
    // Create as MATCHING initially, or evaluate if needed.
    // We'll just set the decided flags based on type for MVP compatibility.
    return prisma_1.prisma.activity.create({
        data: {
            title: input.title,
            type: input.type,
            locationName: input.locationName,
            lat: input.lat,
            lng: input.lng,
            time: input.time,
            minPeople: input.minPeople,
            maxPeople: input.maxPeople,
            status: enums_1.ActivityStatus.MATCHING,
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
async function countActiveParticipants(tx, activityId) {
    return tx.participant.count({
        where: {
            activityId,
            status: {
                in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED],
            },
        },
    });
}
async function checkMinMaxConstraints(tx, activityId) {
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
    if (!activity)
        throw new httpError_1.HttpError(404, "Activity not found.");
    if (activity.status === enums_1.ActivityStatus.CANCELLED ||
        activity.status === enums_1.ActivityStatus.COMPLETED ||
        activity.status === enums_1.ActivityStatus.PENDING_COMPLETION) {
        return activity.status;
    }
    // Lock 1 hour before the activity starts.
    const lockedOrCurrent = await refreshLockStatus(tx, activityId, new Date());
    if (lockedOrCurrent === enums_1.ActivityStatus.LOCKED || lockedOrCurrent === enums_1.ActivityStatus.CANCELLED)
        return lockedOrCurrent;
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
async function joinActivity(input) {
    // Join is concurrency-sensitive (must not exceed maxPeople), so we use
    // a DB transaction and lock the activity row for correctness.
    return prisma_1.prisma.$transaction(async (tx) => {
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
        if (!activity)
            throw new httpError_1.HttpError(404, "Activity not found.");
        if (activity.status === enums_1.ActivityStatus.CANCELLED ||
            activity.status === enums_1.ActivityStatus.COMPLETED ||
            activity.status === enums_1.ActivityStatus.PENDING_COMPLETION) {
            throw new httpError_1.HttpError(409, `Cannot join activity in status ${activity.status}.`);
        }
        // Lock activity row to prevent concurrent joins from overshooting maxPeople.
        await tx.$queryRaw `SELECT "id" FROM "Activity" WHERE "id" = ${activityId} FOR UPDATE`;
        const existing = await tx.participant.findUnique({
            where: { userId_activityId: { userId, activityId } },
        });
        const alreadyActive = !!existing && existing.status !== enums_1.ParticipantStatus.LEFT;
        const lockedStatus = await refreshLockStatus(tx, activityId, new Date());
        if (lockedStatus === enums_1.ActivityStatus.LOCKED && !alreadyActive) {
            throw new httpError_1.HttpError(409, "Activity is locked; cannot join anymore.");
        }
        // Only enforce maxPeople when this join increases active participants.
        if (!alreadyActive) {
            const current = await countActiveParticipants(tx, activityId);
            if (current >= activity.maxPeople)
                throw new httpError_1.HttpError(409, "Activity is full.");
            if (existing) {
                await tx.participant.update({
                    where: { id: existing.id },
                    data: { status: enums_1.ParticipantStatus.JOINED, committed: false },
                });
            }
            else {
                await tx.participant.create({
                    data: {
                        userId,
                        activityId,
                        status: enums_1.ParticipantStatus.JOINED,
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
async function leaveActivity(input) {
    return prisma_1.prisma.$transaction(async (tx) => {
        const { activityId, userId } = input;
        await tx.$queryRaw `SELECT "id" FROM "Activity" WHERE "id" = ${activityId} FOR UPDATE`;
        const participant = await tx.participant.findUnique({
            where: { userId_activityId: { userId, activityId } },
        });
        if (!participant)
            throw new httpError_1.HttpError(404, "Not a participant of this activity.");
        if (participant.status === enums_1.ParticipantStatus.LEFT) {
            return { activityId, userId, left: true };
        }
        const lockedStatus = await refreshLockStatus(tx, activityId, new Date());
        if (lockedStatus === enums_1.ActivityStatus.LOCKED) {
            throw new httpError_1.HttpError(409, "Activity is locked; cannot leave now.");
        }
        // Mark as left. (Commitment/payment release handled later; MVP keeps it simple.)
        await tx.participant.update({
            where: { id: participant.id },
            data: { status: enums_1.ParticipantStatus.LEFT, committed: false },
        });
        await checkMinMaxConstraints(tx, activityId);
        return { activityId, userId, left: true };
    }, { timeout: 15000 });
}
async function updateStatus(activityId, status) {
    // Minimal endpoint-level helper; service-layer callers should validate status.
    return prisma_1.prisma.activity.update({
        where: { id: activityId },
        data: { status: status },
        select: { id: true, status: true },
    });
}
async function findNearbyActivities(params) {
    const { lat, lng, radiusKm, statuses, limit = 20, cursor } = params;
    assertLatLng(lat, lng);
    if (radiusKm <= 0 || radiusKm > 500) {
        throw new httpError_1.HttpError(400, "radiusKm must be > 0 and <= 500.");
    }
    const statusStr = params.statuses?.join(",") || "default";
    // We use lat/lng rounded to 2 decimal places to simulate a ~1.1km geohash block key
    const geohashApprox = `${lat.toFixed(2)}_${lng.toFixed(2)}`;
    const cacheKey = `nearby:${geohashApprox}:${radiusKm}:${statusStr}`;
    let cached = null;
    if (redis_1.redis.status === "ready") {
        try {
            cached = await redis_1.redis.get(cacheKey);
        }
        catch (e) {
            console.warn("Redis GET failed:", e);
        }
    }
    if (cached) {
        const parsed = JSON.parse(cached);
        return parsed.map((a) => ({ ...a, time: new Date(a.time) }));
    }
    const { minLat, maxLat, minLng, maxLng } = (0, geo_1.boundingBoxKm)(lat, lng, radiusKm);
    const statusesFilter = params.statuses?.length
        ? params.statuses
        : [
            enums_1.ActivityStatus.MATCHING,
            enums_1.ActivityStatus.TEMP_GROUP,
            enums_1.ActivityStatus.CONFIRMED,
            enums_1.ActivityStatus.PUBLIC,
        ];
    const raw = await prisma_1.prisma.activity.findMany({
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
                where: { status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] } },
                select: { id: true },
            },
        },
    });
    let boostedList = [];
    if (redis_1.redis.status === "ready") {
        try {
            boostedList = await redis_1.redis.smembers("boosted_activities");
        }
        catch (e) {
            console.warn("Redis SMEMBERS failed:", e);
        }
    }
    const boostedSet = new Set(boostedList);
    const nowTime = Date.now();
    const activities = raw
        .map((a) => {
        const d = (0, geo_1.distanceKm)(lat, lng, a.lat, a.lng);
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
        };
    })
        .filter((a) => a.distanceKm <= radiusKm)
        .sort((x, y) => {
        if (y.score !== x.score)
            return y.score - x.score;
        return x.distanceKm - y.distanceKm;
    });
    if (redis_1.redis.status === "ready") {
        try {
            await redis_1.redis.setex(cacheKey, 10, JSON.stringify(activities));
        }
        catch (e) {
            console.warn("Redis SETEX failed:", e);
        }
    }
    const startIndex = cursor ? activities.findIndex(a => a.id === cursor) + 1 : 0;
    const safeStart = startIndex > 0 || !cursor ? startIndex : 0;
    return activities.slice(safeStart, safeStart + limit);
}
