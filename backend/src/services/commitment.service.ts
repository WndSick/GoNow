import { prisma } from "../config/prisma";
import {
  ActivityStatus,
  CommitmentStatus,
  ParticipantStatus,
} from "../generated/prisma/enums";
import { HttpError } from "../utils/httpError";
import { checkMinMaxConstraints } from "./activity.service";

async function countActiveParticipantsTx(tx: any, activityId: string) {
  return tx.participant.count({
    where: {
      activityId,
      status: { in: [ParticipantStatus.JOINED, ParticipantStatus.ATTENDED] },
    },
  });
}

export async function lockCommitment(input: {
  activityId: string;
  userId: string;
  amount: number;
}) {
  const { activityId, userId, amount } = input;
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new HttpError(400, "amount must be a positive integer (minor units).");
  }

  return prisma.$transaction(async (tx) => {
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
    if (!activity) throw new HttpError(404, "Activity not found.");
    if (activity.status === ActivityStatus.CANCELLED || activity.status === ActivityStatus.COMPLETED) {
      throw new HttpError(409, `Cannot commit for activity in status ${activity.status}.`);
    }

    const existingParticipant = await tx.participant.findUnique({
      where: { userId_activityId: { userId, activityId } },
      select: { id: true, status: true },
    });

    const alreadyActive =
      !!existingParticipant && existingParticipant.status !== ParticipantStatus.LEFT;

    // Enforce lock window: prevent creating a new participant within 1 hour of start.
    const shouldLockNow = activity.time.getTime() - 60 * 60 * 1000 <= now.getTime();
    const locked = activity.status === ActivityStatus.LOCKED || shouldLockNow;

    if (locked && !alreadyActive) {
      throw new HttpError(409, "Activity is locked; cannot commit now.");
    }

    // Enforce maxPeople only when this commitment would increase active participants.
    if (!alreadyActive) {
      const current = await countActiveParticipantsTx(tx, activityId);
      if (current >= activity.maxPeople) {
        throw new HttpError(409, "Activity is full.");
      }
    }

    // Ensure participant exists and mark committed=true.
    // Preserve `ATTENDED` if the participant already reached attendance.
    if (existingParticipant) {
      const nextParticipantStatus =
        existingParticipant.status === ParticipantStatus.ATTENDED
          ? ParticipantStatus.ATTENDED
          : ParticipantStatus.JOINED;
      await tx.participant.update({
        where: { id: existingParticipant.id },
        data: { status: nextParticipantStatus, committed: true },
      });
    } else {
      await tx.participant.create({
        data: {
          userId,
          activityId,
          status: ParticipantStatus.JOINED,
          committed: true,
        },
      });
    }

    // Upsert commitment (Held). MVP doesn't handle real payments.
    await tx.commitment.upsert({
      where: { userId_activityId: { userId, activityId } },
      update: { amount, status: CommitmentStatus.HELD },
      create: { userId, activityId, amount, status: CommitmentStatus.HELD },
    });

    // Promote activity status after commitment, since participation has increased/strengthened.
    await checkMinMaxConstraints(tx, activityId);

    return { activityId, userId, committed: true, amount, status: CommitmentStatus.HELD };
  });
}

export async function releaseCommitment(input: { activityId: string; userId: string }) {
  // MVP: simply mark as refunded if present.
  return prisma.$transaction(async (tx) => {
    await tx.commitment.updateMany({
      where: { userId: input.userId, activityId: input.activityId, status: CommitmentStatus.HELD },
      data: { status: CommitmentStatus.REFUNDED },
    });
    await tx.participant.updateMany({
      where: { userId: input.userId, activityId: input.activityId },
      data: { committed: false },
    });
  });
}

export async function penalizeNoShow(_input: { activityId: string; userId: string }) {
  // Step 7/Job will determine no-show and call this.
  // MVP stub: forfeit if still held.
  const { activityId, userId } = _input;
  return prisma.$transaction(async (tx) => {
    await tx.commitment.updateMany({
      where: { userId, activityId, status: CommitmentStatus.HELD },
      data: { status: CommitmentStatus.FORFEITED },
    });
    await tx.participant.updateMany({
      where: { userId, activityId },
      data: { committed: false },
    });
  });
}

