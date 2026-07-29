"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.addToQueue = addToQueue;
exports.findMatches = findMatches;
exports.createTempGroup = createTempGroup;
const prisma_1 = require("../config/prisma");
const activity_service_1 = require("./activity.service");
async function addToQueue(_payload) {
    // Step 6/7 will wire BullMQ. For MVP, keep it a no-op.
    return { queued: true };
}
async function findMatches(_userId) {
    // Step 4 MVP: matching is simplified; the real algorithm comes later.
    return { matches: [] };
}
/**
 * For the MVP we treat the Activity itself as the temporary group container.
 * When enough people have joined, we promote status.
 */
async function createTempGroup(activityId) {
    // Lock row for deterministic constraint updates under concurrency.
    return prisma_1.prisma.$transaction(async (tx) => {
        await tx.$queryRaw `SELECT "id" FROM "Activity" WHERE "id" = ${activityId} FOR UPDATE`;
        const status = await (0, activity_service_1.checkMinMaxConstraints)(tx, activityId);
        return { activityId, status };
    });
}
