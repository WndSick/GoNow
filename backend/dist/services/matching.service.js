"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.addToQueue = addToQueue;
exports.createTempGroup = createTempGroup;
exports.findMatches = findMatches;
const redis_1 = require("../config/redis");
const prisma_1 = require("../config/prisma");
const enums_1 = require("../generated/prisma/enums");
const geo_1 = require("../utils/geo");
const logger_1 = require("../utils/logger");
const socketServer_1 = require("../sockets/socketServer");
function getDistanceThreshold(type) {
    switch (type.toUpperCase()) {
        case "SPORTS": return 6.0;
        case "HANGOUT": return 3.0;
        case "INSTANT_MODE":
        case "INSTANT": return 1.5;
        case enums_1.ActivityType.DEPENDENT: return 6.0;
        case enums_1.ActivityType.FLEXIBLE: return 3.0;
        default: return 3.0;
    }
}
async function addToQueue(payload) {
    try {
        const key = `match:${payload.activityType}:${payload.geohash}`;
        // De-duplicate: Remove any existing entry for this user in the ZSET queue
        const members = await redis_1.redis.zrange(key, 0, -1);
        const existingUserMembers = members.filter(m => {
            try {
                return JSON.parse(m).userId === payload.userId;
            }
            catch {
                return false;
            }
        });
        if (existingUserMembers.length > 0) {
            await redis_1.redis.zrem(key, ...existingUserMembers);
        }
        const memberData = JSON.stringify({
            userId: payload.userId,
            lat: payload.lat,
            lng: payload.lng,
            startTime: payload.startTime.getTime(),
            endTime: payload.endTime.getTime(),
            minPeople: payload.minPeople,
            maxPeople: payload.maxPeople
        });
        await redis_1.redis.zadd(key, payload.startTime.getTime(), memberData);
        await redis_1.redis.expire(key, 3600);
        return { queued: true };
    }
    catch (error) {
        logger_1.logger.error("REDIS_DOWN", { error: error.message, payload });
        // Fallback logic
        return { queued: false, fallback: true };
    }
}
async function createTempGroup(users, activityType, geohash, minPeople, maxPeople) {
    const avgLat = users.reduce((sum, u) => sum + u.lat, 0) / users.length;
    const avgLng = users.reduce((sum, u) => sum + u.lng, 0) / users.length;
    const maxStart = Math.max(...users.map(u => u.startTime));
    // Safe cast for Prisma model if it strictly requires the enum
    const safeType = Object.values(enums_1.ActivityType).includes(activityType)
        ? activityType
        : enums_1.ActivityType.FLEXIBLE;
    return prisma_1.prisma.$transaction(async (tx) => {
        const userIds = users.map(u => u.userId).sort();
        console.log("[matching] Attempting to lock users:", userIds);
        try {
            const idsString = userIds.map(id => `'${id}'`).join(',');
            await tx.$queryRawUnsafe(`SELECT "id" FROM "User" WHERE "id" IN (${idsString}) FOR UPDATE`);
            console.log("[matching] Users locked successfully");
        }
        catch (sqlErr) {
            console.error("[matching] Error during locking users:", sqlErr);
            throw sqlErr;
        }
        // Validate that none of the users are already active in another matching/temp group
        console.log("[matching] Checking if users are already in another active group...");
        const activeParticipants = await tx.participant.findFirst({
            where: {
                userId: { in: userIds },
                status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] },
                activity: {
                    status: { in: [enums_1.ActivityStatus.MATCHING, enums_1.ActivityStatus.TEMP_GROUP] }
                }
            }
        });
        console.log("[matching] Checked active participants. Result:", activeParticipants);
        if (activeParticipants) {
            console.warn("[matching] Overlap detected: user is already active in another matching/temp group.");
            throw new Error("One or more users are already in another active group.");
        }
        console.log("[matching] Creating temp group activity in DB...");
        const activity = await tx.activity.create({
            data: {
                title: "Matched Group Activity",
                type: safeType,
                lat: avgLat,
                lng: avgLng,
                time: new Date(maxStart),
                minPeople,
                maxPeople,
                status: enums_1.ActivityStatus.TEMP_GROUP,
                isTimeDecided: false,
                isLocationDecided: false,
                geohash,
                createdById: users[0].userId,
                participants: {
                    create: users.map(u => ({
                        userId: u.userId,
                        status: enums_1.ParticipantStatus.JOINED,
                        committed: false,
                        checkedIn: false
                    }))
                }
            }
        });
        console.log("[matching] Temp group activity created successfully in DB, ID:", activity.id);
        return activity;
    });
}
async function findMatches(payload) {
    const start = new Date(payload.startTime);
    const end = new Date(payload.endTime);
    const key = `match:${payload.activityType}:${payload.geohash}`;
    let queueUsers = [];
    try {
        const members = await redis_1.redis.zrange(key, 0, -1);
        queueUsers = members.map(m => ({ data: JSON.parse(m), raw: m }));
        console.log(`[matching] Running findMatches for user: ${payload.userId}, geohash: ${payload.geohash}, type: ${payload.activityType}`);
        console.log(`[matching] ZSET queue for key "${key}":`, queueUsers.map(u => ({
            userId: u.data.userId,
            startTime: new Date(u.data.startTime).toISOString(),
            endTime: new Date(u.data.endTime).toISOString()
        })));
        // Self-cleaning: Remove expired members from the Redis Sorted Set
        const now = Date.now();
        const expiredMembers = queueUsers.filter(u => u.data.endTime < now);
        if (expiredMembers.length > 0) {
            try {
                await redis_1.redis.zrem(key, ...expiredMembers.map(m => m.raw));
            }
            catch (err) {
                console.warn("Failed to remove expired members from queue:", err?.message || err);
            }
            queueUsers = queueUsers.filter(u => u.data.endTime >= now);
        }
    }
    catch (error) {
        logger_1.logger.error("REDIS_DOWN", { error: error.message, payload });
        // Fallback logic: direct activity creation representing just this user
        const tempGroup = await createTempGroup([{
                userId: payload.userId,
                lat: payload.lat,
                lng: payload.lng,
                startTime: start.getTime(),
                endTime: end.getTime()
            }], payload.activityType, payload.geohash, payload.minPeople, payload.maxPeople);
        logger_1.logger.info("MATCH_CREATED", { activityId: tempGroup.id, matchedUsers: 1, fallback: true });
        return { matched: true, activityId: tempGroup.id, fallback: true };
    }
    const thresholdKm = getDistanceThreshold(payload.activityType);
    const matches = queueUsers.filter(u => {
        if (u.data.userId === payload.userId)
            return false;
        // Time bounding
        const timeOverlap = start.getTime() <= u.data.endTime && end.getTime() >= u.data.startTime;
        // Haversine distance
        const dist = (0, geo_1.distanceKm)(payload.lat, payload.lng, u.data.lat, u.data.lng);
        console.log(`[matching] Checking user ${u.data.userId} vs current user ${payload.userId}: dist=${dist.toFixed(2)}km (threshold=${thresholdKm}km), timeOverlap=${timeOverlap}`);
        return timeOverlap && dist <= thresholdKm;
    });
    // Deduplicate matches by userId to ensure unique participants
    const uniqueMatchesMap = new Map();
    for (const m of matches) {
        uniqueMatchesMap.set(m.data.userId, m);
    }
    const uniqueMatches = Array.from(uniqueMatchesMap.values());
    const requiredOthers = payload.minPeople - 1;
    console.log(`[matching] Unique matches found: ${uniqueMatches.length}, requiredOthers: ${requiredOthers}`);
    if (uniqueMatches.length >= requiredOthers) {
        const selectedMatches = uniqueMatches.slice(0, requiredOthers);
        const usersToGroup = [
            {
                userId: payload.userId,
                lat: payload.lat,
                lng: payload.lng,
                startTime: start.getTime(),
                endTime: end.getTime()
            },
            ...selectedMatches.map(m => m.data)
        ];
        try {
            const tempGroup = await createTempGroup(usersToGroup, payload.activityType, payload.geohash, payload.minPeople, payload.maxPeople);
            try {
                const rawMembersToRemove = selectedMatches.map(m => m.raw);
                const currentUserRaw = JSON.stringify({
                    userId: payload.userId,
                    lat: payload.lat,
                    lng: payload.lng,
                    startTime: start.getTime(),
                    endTime: end.getTime(),
                    minPeople: payload.minPeople,
                    maxPeople: payload.maxPeople
                });
                rawMembersToRemove.push(currentUserRaw);
                await redis_1.redis.zrem(key, ...rawMembersToRemove);
            }
            catch (removeError) {
                logger_1.logger.error("REDIS_DOWN", { error: "Failed to clear formed group from queue", activityId: tempGroup.id });
            }
            // Notify all matched users in real-time via Socket.IO
            try {
                const io = (0, socketServer_1.getSocketIO)();
                if (io) {
                    console.log(`[matching] Socket.IO instance found. Emitting matchFound to ${usersToGroup.length} users.`);
                    usersToGroup.forEach(u => {
                        const roomName = `user:${u.userId}`;
                        const roomSockets = io.sockets.adapter.rooms.get(roomName);
                        console.log(`[matching] Room "${roomName}" contains ${roomSockets ? roomSockets.size : 0} active socket connections.`);
                        io.to(roomName).emit("matchFound", { activityId: tempGroup.id });
                    });
                }
                else {
                    console.warn("[matching] Warning: Socket.IO instance (getSocketIO) is null inside worker process!");
                }
            }
            catch (socketError) {
                console.error("[matching] Failed to broadcast socket notifications:", socketError);
                logger_1.logger.error("INTERNAL_ERROR", { error: socketError.message, activityId: tempGroup.id });
            }
            logger_1.logger.info("MATCH_CREATED", { activityId: tempGroup.id, matchedUsers: usersToGroup.length });
            return { matched: true, activityId: tempGroup.id };
        }
        catch (error) {
            console.error("[matching] Error occurred during matchmaking process:", error);
            if (error.message === "One or more users are already in another active group.") {
                // Recovery logic for double matching and worker crash scenarios:
                // Find which users in this group are already matched in PostgreSQL,
                // and remove them from the Redis queue so they don't block future matchmaking runs.
                try {
                    const activeParticipants = await prisma_1.prisma.participant.findMany({
                        where: {
                            userId: { in: usersToGroup.map(u => u.userId) },
                            status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] },
                            activity: {
                                status: { in: [enums_1.ActivityStatus.MATCHING, enums_1.ActivityStatus.TEMP_GROUP] }
                            }
                        }
                    });
                    const matchedUserIds = new Set(activeParticipants.map(p => p.userId));
                    const rawToRemove = queueUsers
                        .filter(u => matchedUserIds.has(u.data.userId))
                        .map(u => u.raw);
                    if (matchedUserIds.has(payload.userId)) {
                        const currentUserRaw = JSON.stringify({
                            userId: payload.userId,
                            lat: payload.lat,
                            lng: payload.lng,
                            startTime: start.getTime(),
                            endTime: end.getTime(),
                            minPeople: payload.minPeople,
                            maxPeople: payload.maxPeople
                        });
                        rawToRemove.push(currentUserRaw);
                    }
                    if (rawToRemove.length > 0) {
                        await redis_1.redis.zrem(key, ...rawToRemove);
                    }
                }
                catch (cleanupError) {
                    console.error("[matching] Failed to clean duplicate queue members:", cleanupError);
                }
                return { matched: false, reason: "Duplicate matches cleaned up" };
            }
            throw error;
        }
    }
    return { matched: false, pendingMatches: matches.length };
}
