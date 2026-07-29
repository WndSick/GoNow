"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nearbySchema = exports.checkInValidateSchema = exports.checkInSchema = exports.decisionVoteSchema = exports.decisionProposeSchema = exports.matchStartSchema = exports.leaveActivitySchema = exports.joinActivitySchema = exports.createActivitySchema = void 0;
const zod_1 = require("zod");
const enums_1 = require("../generated/prisma/enums");
exports.createActivitySchema = zod_1.z.object({
    body: zod_1.z.object({
        title: zod_1.z.string().min(1, "Title is required"),
        type: zod_1.z.nativeEnum(enums_1.ActivityType),
        lat: zod_1.z.number().min(-90).max(90),
        lng: zod_1.z.number().min(-180).max(180),
        time: zod_1.z.string().refine(t => !isNaN(Date.parse(t)), "Invalid date format").refine(t => new Date(t) > new Date(), "Time must be in the future"),
        minPeople: zod_1.z.number().int().nonnegative(),
        maxPeople: zod_1.z.number().int().nonnegative(),
    }).refine(data => data.minPeople <= data.maxPeople, {
        message: "minPeople cannot be greater than maxPeople",
        path: ["minPeople"]
    })
});
exports.joinActivitySchema = zod_1.z.object({
    body: zod_1.z.object({
        activityId: zod_1.z.string().uuid("Invalid activityId format")
    })
});
exports.leaveActivitySchema = exports.joinActivitySchema;
exports.matchStartSchema = zod_1.z.object({
    body: zod_1.z.object({
        activityType: zod_1.z.enum(["SPORTS", "HANGOUT", "INSTANT", "FLEXIBLE", "DEPENDENT"]),
        geohash: zod_1.z.string().min(1),
        lat: zod_1.z.number().min(-90).max(90),
        lng: zod_1.z.number().min(-180).max(180),
        startTime: zod_1.z.string().refine(t => !isNaN(Date.parse(t)), "Invalid date"),
        endTime: zod_1.z.string().refine(t => !isNaN(Date.parse(t)), "Invalid date"),
        minPeople: zod_1.z.number().int().positive(),
        maxPeople: zod_1.z.number().int().positive(),
    }).refine(data => data.minPeople <= data.maxPeople, {
        message: "minPeople cannot be greater than maxPeople",
        path: ["minPeople"]
    }).refine(data => new Date(data.startTime) <= new Date(data.endTime), {
        message: "startTime must be before or equal to endTime",
        path: ["startTime"]
    })
});
exports.decisionProposeSchema = zod_1.z.object({
    body: zod_1.z.object({
        activityId: zod_1.z.string().uuid(),
        time: zod_1.z.string().refine(t => !isNaN(Date.parse(t)), "Invalid date").refine(t => new Date(t) > new Date(), "Time must be in the future"),
        location: zod_1.z.string().min(1)
    })
});
exports.decisionVoteSchema = zod_1.z.object({
    body: zod_1.z.object({
        activityId: zod_1.z.string().uuid(),
        optionId: zod_1.z.string().uuid()
    })
});
exports.checkInSchema = zod_1.z.object({
    body: zod_1.z.object({
        activityId: zod_1.z.string().uuid(),
        lat: zod_1.z.number().min(-90).max(90),
        lng: zod_1.z.number().min(-180).max(180),
    })
});
exports.checkInValidateSchema = zod_1.z.object({
    body: zod_1.z.object({
        activityId: zod_1.z.string().uuid(),
        targetUserId: zod_1.z.string().uuid()
    })
});
exports.nearbySchema = zod_1.z.object({
    query: zod_1.z.object({
        lat: zod_1.z.coerce.number().min(-90).max(90),
        lng: zod_1.z.coerce.number().min(-180).max(180),
        radiusKm: zod_1.z.coerce.number().min(0.1).max(500).optional().default(50),
        statuses: zod_1.z.string().optional(),
        limit: zod_1.z.coerce.number().min(1).max(50).optional().default(20),
        cursor: zod_1.z.string().optional()
    })
});
