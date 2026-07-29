"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertNonNegativeInt = assertNonNegativeInt;
exports.assertLatLng = assertLatLng;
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
function isTimeLocationDecided(activityType) {
    // MVP convention:
    // - DEPENDENT activities start with time+location decided (can become PUBLIC).
    // - FLEXIBLE activities will remain non-public until time/location are finalized (not modeled yet).
    return activityType === enums_1.ActivityType.DEPENDENT;
}
async function refreshLockStatus(tx, activityId, now) {
    const activity = await tx.activity.findUnique({
        where: { id: activityId },
        select: { id: true, status: true, time: true },
    });
    if (!activity)
        throw new httpError_1.HttpError(404, "Activity not found.");
    if (activity.status === enums_1.ActivityStatus.CANCELLED || activity.status === enums_1.ActivityStatus.COMPLETED) {
        return activity.status;
    }
    if (activity.status === enums_1.ActivityStatus.LOCKED)
        return activity.status;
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
    const initialStatus = isTimeLocationDecided(input.type)
        ? enums_1.ActivityStatus.PUBLIC
        : enums_1.ActivityStatus.MATCHING;
    return prisma_1.prisma.activity.create({
        data: {
            title: input.title,
            type: input.type,
            lat: input.lat,
            lng: input.lng,
            time: input.time,
            minPeople: input.minPeople,
            maxPeople: input.maxPeople,
            status: initialStatus,
            createdById: input.createdById,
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
        },
    });
    if (!activity)
        throw new httpError_1.HttpError(404, "Activity not found.");
    if (activity.status === enums_1.ActivityStatus.CANCELLED || activity.status === enums_1.ActivityStatus.COMPLETED) {
        return activity.status;
    }
    // Lock 1 hour before the activity starts.
    const lockedOrCurrent = await refreshLockStatus(tx, activityId, new Date());
    if (lockedOrCurrent === enums_1.ActivityStatus.LOCKED)
        return enums_1.ActivityStatus.LOCKED;
    const current = await countActiveParticipants(tx, activityId);
    const baseStatus = isTimeLocationDecided(activity.type)
        ? enums_1.ActivityStatus.PUBLIC
        : enums_1.ActivityStatus.MATCHING;
    let desired;
    if (current < activity.minPeople)
        desired = baseStatus;
    else if (current < activity.maxPeople)
        desired = enums_1.ActivityStatus.TEMP_GROUP;
    else
        desired = enums_1.ActivityStatus.CONFIRMED;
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
            activity.status === enums_1.ActivityStatus.COMPLETED) {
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
    });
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
    });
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
    const { lat, lng, radiusKm } = params;
    assertLatLng(lat, lng);
    if (radiusKm <= 0 || radiusKm > 50) {
        throw new httpError_1.HttpError(400, "radiusKm must be > 0 and <= 50 for MVP.");
    }
    const { minLat, maxLat, minLng, maxLng } = (0, geo_1.boundingBoxKm)(lat, lng, radiusKm);
    const statuses = params.statuses?.length
        ? params.statuses
        : [
            enums_1.ActivityStatus.MATCHING,
            enums_1.ActivityStatus.TEMP_GROUP,
            enums_1.ActivityStatus.CONFIRMED,
            enums_1.ActivityStatus.PUBLIC,
        ];
    const raw = await prisma_1.prisma.activity.findMany({
        where: {
            status: { in: statuses },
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
    const activities = raw
        .map((a) => {
        const d = (0, geo_1.distanceKm)(lat, lng, a.lat, a.lng);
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
            joinedCount: a.participants.length,
        };
    })
        .filter((a) => a.distanceKm <= radiusKm)
        .sort((x, y) => x.distanceKm - y.distanceKm);
    return activities;
}
