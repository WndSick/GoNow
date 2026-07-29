import type { Request, Response, NextFunction } from "express";
import { HttpError } from "../utils/httpError";
import { lockCommitment } from "../services/commitment.service";

export async function commitHandler(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const user = (req as any).user as any | undefined;
    if (!user) throw new HttpError(401, "Unauthenticated.");

    const { activityId, amount } = req.body ?? {};
    if (typeof activityId !== "string") {
      throw new HttpError(400, "activityId must be a string.");
    }
    const parsedAmount = Number(amount);
    if (!Number.isInteger(parsedAmount)) {
      throw new HttpError(400, "amount must be an integer (minor units).");
    }

    const result = await lockCommitment({
      activityId,
      userId: user.id,
      amount: parsedAmount,
    });
    return res.json(result);
  } catch (err) {
    next(err);
  }
}

