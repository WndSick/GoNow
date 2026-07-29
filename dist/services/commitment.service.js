"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lockCommitment = lockCommitment;
exports.releaseCommitment = releaseCommitment;
exports.penalizeNoShow = penalizeNoShow;
const prisma_1 = require("../config/prisma");
const enums_1 = require("../generated/prisma/enums");
const httpError_1 = require("../utils/httpError");
const activity_service_1 = require("./activity.service");
async function countActiveParticipantsTx(tx, activityId) {
    return tx.participant.count({
        where: {
            activityId,
            status: { in: [enums_1.ParticipantStatus.JOINED, enums_1.ParticipantStatus.ATTENDED] },
        },
    });
}
async function lockCommitment(input) {
    const { activityId, userId, amount } = input;
    if (!Number.isInteger(amount) || amount <= 0) {
        throw new httpError_1.HttpError(400, "amount must be a positive integer (minor units).");
    }
    return prisma_1.prisma.$transaction(async (tx) => {
        const now = new Date();
        const activity = await tx.activity.findUnique({
            where: { id: activityId },
            select: {
                id: true,
                status: true,
                time: true,
                minPeople: true,
                maxPeople: true,
                type: true,
            },
        });
        if (!activity)
            throw new httpError_1.HttpError(404, "Activity not found.");
        if (activity.status === enums_1.ActivityStatus.CANCELLED || activity.status === enums_1.ActivityStatus.COMPLETED) {
            throw new httpError_1.HttpError(409, `Cannot commit for activity in status ${activity.status}.`);
        }
        const existingParticipant = await tx.participant.findUnique({
            where: { userId_activityId: { userId, activityId } },
            select: { id: true, status: true },
        });
        const alreadyActive = !!existingParticipant && existingParticipant.status !== enums_1.ParticipantStatus.LEFT;
        // Enforce lock window: prevent creating a new participant within 1 hour of start.
        const shouldLockNow = activity.time.getTime() - 60 * 60 * 1000 <= now.getTime();
        const locked = activity.status === enums_1.ActivityStatus.LOCKED || shouldLockNow;
        if (locked && !alreadyActive) {
            throw new httpError_1.HttpError(409, "Activity is locked; cannot commit now.");
        }
        // Enforce maxPeople only when this commitment would increase active participants.
        if (!alreadyActive) {
            const current = await countActiveParticipantsTx(tx, activityId);
            if (current >= activity.maxPeople) {
                throw new httpError_1.HttpError(409, "Activity is full.");
            }
        }
        // Ensure participant exists and mark committed=true.
        // Preserve `ATTENDED` if the participant already reached attendance.
        if (existingParticipant) {
            const nextParticipantStatus = existingParticipant.status === enums_1.ParticipantStatus.ATTENDED
                ? enums_1.ParticipantStatus.ATTENDED
                : enums_1.ParticipantStatus.JOINED;
            await tx.participant.update({
                where: { id: existingParticipant.id },
                data: { status: nextParticipantStatus, committed: true },
            });
        }
        else {
            await tx.participant.create({
                data: {
                    userId,
                    activityId,
                    status: enums_1.ParticipantStatus.JOINED,
                    committed: true,
                },
            });
        }
        // Upsert commitment (Held). MVP doesn't handle real payments.
        await tx.commitment.upsert({
            where: { userId_activityId: { userId, activityId } },
            update: { amount, status: enums_1.CommitmentStatus.HELD },
            create: { userId, activityId, amount, status: enums_1.CommitmentStatus.HELD },
        });
        // Promote activity status after commitment, since participation has increased/strengthened.
        await (0, activity_service_1.checkMinMaxConstraints)(tx, activityId);
        return { activityId, userId, committed: true, amount, status: enums_1.CommitmentStatus.HELD };
    });
}
async function releaseCommitment(input) {
    // MVP: simply mark as refunded if present.
    return prisma_1.prisma.$transaction(async (tx) => {
        await tx.commitment.updateMany({
            where: { userId: input.userId, activityId: input.activityId, status: enums_1.CommitmentStatus.HELD },
            data: { status: enums_1.CommitmentStatus.REFUNDED },
        });
        await tx.participant.updateMany({
            where: { userId: input.userId, activityId: input.activityId },
            data: { committed: false },
        });
    });
}
async function penalizeNoShow(_input) {
    // Step 7/Job will determine no-show and call this.
    // MVP stub: forfeit if still held.
    const { activityId, userId } = _input;
    return prisma_1.prisma.$transaction(async (tx) => {
        await tx.commitment.updateMany({
            where: { userId, activityId, status: enums_1.CommitmentStatus.HELD },
            data: { status: enums_1.CommitmentStatus.FORFEITED },
        });
        await tx.participant.updateMany({
            where: { userId, activityId },
            data: { committed: false },
        });
    });
}
