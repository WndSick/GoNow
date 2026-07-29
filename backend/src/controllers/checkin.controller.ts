import { Request, Response, NextFunction } from "express";
import { checkIn, peerValidate } from "../services/checkin.service";

export async function checkInHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const { activityId, lat, lng } = req.body;
    const userId = (req as any).user?.id || req.body.userId;
    const result = await checkIn(userId, activityId, lat, lng);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function peerValidateHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const { activityId, targetUserId } = req.body;
    const validatorUserId = (req as any).user?.id || req.body.userId;
    const result = await peerValidate(activityId, validatorUserId, targetUserId);
    res.json({ success: true, ...result });
  } catch (err) {
    next(err);
  }
}
