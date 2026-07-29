"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mergeGroups = mergeGroups;
exports.autoCancel = autoCancel;
exports.boostActivities = boostActivities;
const httpError_1 = require("../utils/httpError");
const prisma_1 = require("../config/prisma");
const enums_1 = require("../generated/prisma/enums");
async function mergeGroups(_activityId) {
    // Step 7/9 will implement real group merging and recovery.
    return { merged: false };
}
async function autoCancel(activityId) {
    const activity = await prisma_1.prisma.activity.findUnique({
        where: { id: activityId },
        select: { id: true, status: true, time: true, minPeople: true, maxPeople: true },
    });
    if (!activity)
        throw new httpError_1.HttpError(404, "Activity not found.");
    if (activity.status === enums_1.ActivityStatus.CANCELLED ||
        activity.status === enums_1.ActivityStatus.COMPLETED) {
        return { cancelled: false };
    }
    const joined = await prisma_1.prisma.participant.count({
        where: {
            activityId,
            status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] },
        },
    });
    // If min not met by start time, cancel (MVP behavior).
    const shouldCancel = joined < activity.minPeople && activity.time <= new Date();
    if (!shouldCancel)
        return { cancelled: false };
    await prisma_1.prisma.activity.update({
        where: { id: activityId },
        data: { status: enums_1.ActivityStatus.CANCELLED },
    });
    return { cancelled: true };
}
async function boostActivities(_timeWindowMinutes) {
    // MVP stub.
    return { boosted: 0 };
}
