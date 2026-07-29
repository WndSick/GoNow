import { Request, Response, NextFunction } from "express";
import { proposeOption, hostFinalizeDecision, getDecisions } from "../services/decision.service";

export async function proposeDecisionHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const activityId = req.params.id as string;
    const user = (req as any).user;
    const userId = user.id || user.userId;
    const { proposedTime, proposedLocationName, proposedLat, proposedLng } = req.body;

    const vote = await proposeOption(
      activityId,
      userId,
      new Date(proposedTime),
      proposedLocationName,
      Number(proposedLat),
      Number(proposedLng)
    );

    res.json({ success: true, vote });
  } catch (err) {
    next(err);
  }
}

export async function finalizeDecisionHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const activityId = req.params.id as string;
    const user = (req as any).user;
    const userId = user.id || user.userId;
    const { time, locationName, lat, lng } = req.body;

    const activity = await hostFinalizeDecision(
      activityId,
      userId,
      new Date(time),
      locationName,
      Number(lat),
      Number(lng)
    );

    res.json({ success: true, activity });
  } catch (err) {
    next(err);
  }
}

export async function getDecisionsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const activityId = req.params.id as string;
    const votes = await getDecisions(activityId);
    res.json({ success: true, votes });
  } catch (err) {
    next(err);
  }
}
