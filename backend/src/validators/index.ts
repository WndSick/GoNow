import { z } from "zod";
import { ActivityType } from "../generated/prisma/enums";

export const createActivitySchema = z.object({
  body: z.object({
    title: z.string().min(1, "Title is required"),
    type: z.nativeEnum(ActivityType),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    time: z.string().refine(t => !isNaN(Date.parse(t)), "Invalid date format").refine(t => new Date(t) > new Date(), "Time must be in the future"),
    minPeople: z.number().int().nonnegative(),
    maxPeople: z.number().int().nonnegative(),
  }).refine(data => data.minPeople <= data.maxPeople, {
    message: "minPeople cannot be greater than maxPeople",
    path: ["minPeople"]
  })
});

export const joinActivitySchema = z.object({
  body: z.object({
    activityId: z.string().uuid("Invalid activityId format")
  })
});

export const leaveActivitySchema = joinActivitySchema;

export const matchStartSchema = z.object({
  body: z.object({
    activityType: z.enum(["SPORTS", "HANGOUT", "INSTANT", "FLEXIBLE", "DEPENDENT"]),
    geohash: z.string().min(1),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    startTime: z.string().refine(t => !isNaN(Date.parse(t)), "Invalid date"),
    endTime: z.string().refine(t => !isNaN(Date.parse(t)), "Invalid date"),
    minPeople: z.number().int().positive(),
    maxPeople: z.number().int().positive(),
  }).refine(data => data.minPeople <= data.maxPeople, {
    message: "minPeople cannot be greater than maxPeople",
    path: ["minPeople"]
  }).refine(data => new Date(data.startTime) <= new Date(data.endTime), {
    message: "startTime must be before or equal to endTime",
    path: ["startTime"]
  })
});

export const decisionProposeSchema = z.object({
  body: z.object({
    activityId: z.string().uuid(),
    time: z.string().refine(t => !isNaN(Date.parse(t)), "Invalid date").refine(t => new Date(t) > new Date(), "Time must be in the future"),
    location: z.string().min(1)
  })
});

export const decisionVoteSchema = z.object({
  body: z.object({
    activityId: z.string().uuid(),
    optionId: z.string().uuid()
  })
});

export const checkInSchema = z.object({
  body: z.object({
    activityId: z.string().uuid(),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  })
});

export const checkInValidateSchema = z.object({
  body: z.object({
    activityId: z.string().uuid(),
    targetUserId: z.string().uuid()
  })
});

export const nearbySchema = z.object({
  query: z.object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    radiusKm: z.coerce.number().min(0.1).max(500).optional().default(50),
    statuses: z.string().optional(),
    limit: z.coerce.number().min(1).max(50).optional().default(20),
    cursor: z.string().optional()
  })
});
