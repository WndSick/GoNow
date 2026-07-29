import { Request, Response, NextFunction } from "express";
import {
  createActivity,
  joinActivity,
  leaveActivity,
  findNearbyActivities,
} from "../services/activity.service";
import { ActivityStatus } from "../generated/prisma/enums";
import { prisma } from "../config/prisma";

export async function createActivityHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user;
    const { title, type, lat, lng, locationName, time, minPeople, maxPeople } = req.body;

    const activity = await createActivity({
      title,
      type,
      lat,
      lng,
      locationName,
      time: new Date(time),
      minPeople,
      maxPeople,
      createdById: user.id || user.userId,
    });

    res.json({ success: true, activity });
  } catch (err) {
    next(err);
  }
}

export async function joinActivityHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user;
    const { activityId } = req.body;
    const result = await joinActivity({ userId: user.id || user.userId, activityId });
    res.json({ success: true, join: result });
  } catch (err) {
    next(err);
  }
}

export async function leaveActivityHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user;
    const { activityId } = req.body;
    const result = await leaveActivity({ userId: user.id || user.userId, activityId });
    res.json({ success: true, leave: result });
  } catch (err) {
    next(err);
  }
}

export async function nearbyActivitiesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const query = req.query as any;
    const lat = Number(query.lat);
    const lng = Number(query.lng);
    const radiusKm = query.radiusKm ? Number(query.radiusKm) : 5;
    const limit = query.limit ? Number(query.limit) : 20;
    const cursor = query.cursor;

    let statusesFilter: ActivityStatus[] | undefined;
    if (query.statuses) {
      statusesFilter = (query.statuses as string).split(",") as ActivityStatus[];
    }

    const activities = await findNearbyActivities({
      lat,
      lng,
      radiusKm,
      statuses: statusesFilter,
      limit,
      cursor
    });

    res.json({ success: true, count: activities.length, activities });
  } catch (err) {
    next(err);
  }
}

export async function getBoostedActivitiesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    // For MVP, just reusing nearby search without bounding box and strictly filtering boosted.
    // In actual implementation, we'd query the redis boosted set specifically natively.
    res.json({ success: true, message: "Use nearby with sorting logic natively for boosted visibility" });
  } catch (err) {
    next(err);
  }
}

export async function getActivityByIdHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.params.id as string;
    const activity = await prisma.activity.findUnique({
      where: { id },
      include: {
        participants: {
          include: {
            user: {
              select: { id: true, name: true, trustScore: true }
            }
          }
        }
      }
    });
    
    if (!activity) {
      res.status(404).json({ success: false, error: "Activity not found" });
      return;
    }
    
    res.json({ success: true, activity });
  } catch (err) {
    next(err);
  }
}

export async function getActivityHistoryHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const user = (req as any).user;
    const history = await prisma.activity.findMany({
      where: {
        OR: [
          { createdById: user.id || user.userId },
          { participants: { some: { userId: user.id || user.userId } } }
        ]
      },
      orderBy: { time: 'desc' }
    });
    res.json({ success: true, activities: history });
  } catch (err) {
    next(err);
  }
}

export async function getMessagesHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const activityId = req.params.id as string;
    const messages = await prisma.message.findMany({
      where: { activityId },
      include: {
        user: { select: { id: true, name: true, trustScore: true } }
      },
      orderBy: { createdAt: "asc" }
    });
    res.json({ success: true, messages });
  } catch (err) {
    next(err);
  }
}

