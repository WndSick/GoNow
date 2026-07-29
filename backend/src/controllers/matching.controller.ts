import type { Request, Response, NextFunction } from "express";
import { HttpError } from "../utils/httpError";
import { addToQueue, findMatches, removeFromQueue, MatchQueuePayload } from "../services/matching.service";
import { ActivityType } from "../generated/prisma/enums";
import { matchingQueue } from "../queues/queues";

function parsePayload(req: Request): MatchQueuePayload {
  const userId = (req as any).user?.id || req.body.userId;
  if (!userId) throw new HttpError(401, "Unauthenticated");
  
  const { activityType, geohash, lat, lng, startTime, endTime, minPeople, maxPeople } = req.body;
  
  if (!activityType || !geohash || lat === undefined || lng === undefined || !startTime || !endTime || minPeople === undefined || maxPeople === undefined) {
    throw new HttpError(400, "Missing required matching parameters in body.");
  }

  return {
    userId,
    activityType: activityType as ActivityType,
    geohash,
    lat: Number(lat),
    lng: Number(lng),
    startTime: new Date(startTime),
    endTime: new Date(endTime),
    minPeople: Number(minPeople),
    maxPeople: Number(maxPeople)
  };
}

export async function addToQueueHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = parsePayload(req);
    const result = await addToQueue(payload);

    if (result.queued) {
      // Add a job to matchingQueue to trigger matching search in the background.
      // Use a unique jobId to de-duplicate triggers for the same geohash + activity type.
      await matchingQueue.add(
        "findMatches",
        {
          activityType: payload.activityType,
          geohash: payload.geohash,
          payload
        },
        {
          removeOnComplete: true,
          removeOnFail: true,
          attempts: 3,
          backoff: 1000
        }
      ).catch((err) => {
        console.error("[bullmq] Queue add failed:", err?.message || err);
      });
    }

    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function findMatchesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = parsePayload(req);
    const result = await findMatches(payload);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function removeFromQueueHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = (req as any).user?.id || req.body.userId;
    if (!userId) throw new HttpError(401, "Unauthenticated");

    const { activityType, geohash } = req.body;
    if (!activityType || !geohash) {
      throw new HttpError(400, "Missing activityType or geohash in body");
    }

    const result = await removeFromQueue(userId, activityType, geohash);
    res.json(result);
  } catch (err) {
    next(err);
  }
}
