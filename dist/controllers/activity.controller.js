"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createActivityHandler = createActivityHandler;
exports.joinActivityHandler = joinActivityHandler;
exports.leaveActivityHandler = leaveActivityHandler;
exports.nearbyActivitiesHandler = nearbyActivitiesHandler;
const enums_1 = require("../generated/prisma/enums");
const activity_service_1 = require("../services/activity.service");
const httpError_1 = require("../utils/httpError");
function isAllowedEnumValue(enumObj, value) {
    if (typeof value !== "string")
        return false;
    return Object.values(enumObj).includes(value);
}
async function createActivityHandler(req, res, next) {
    try {
        const user = req.user;
        if (!user)
            throw new httpError_1.HttpError(401, "Unauthenticated.");
        const { title, type, lat, lng, time, minPeople, maxPeople, } = req.body ?? {};
        if (typeof title !== "string")
            throw new httpError_1.HttpError(400, "title must be a string.");
        if (!isAllowedEnumValue(enums_1.ActivityType, type)) {
            throw new httpError_1.HttpError(400, `type must be one of: ${Object.values(enums_1.ActivityType).join(", ")}`);
        }
        const parsedLat = Number(lat);
        const parsedLng = Number(lng);
        const parsedMin = Number(minPeople);
        const parsedMax = Number(maxPeople);
        const parsedTime = new Date(time);
        if (Number.isNaN(parsedLat) || Number.isNaN(parsedLng))
            throw new httpError_1.HttpError(400, "lat/lng must be numbers.");
        if (Number.isNaN(parsedMin) || Number.isNaN(parsedMax))
            throw new httpError_1.HttpError(400, "minPeople/maxPeople must be numbers.");
        if (Number.isNaN(parsedTime.getTime()))
            throw new httpError_1.HttpError(400, "time must be a valid ISO date string.");
        const result = await (0, activity_service_1.createActivity)({
            title,
            type,
            lat: parsedLat,
            lng: parsedLng,
            time: parsedTime,
            minPeople: parsedMin,
            maxPeople: parsedMax,
            createdById: user.id,
        });
        return res.status(201).json(result);
    }
    catch (err) {
        next(err);
    }
}
async function joinActivityHandler(req, res, next) {
    try {
        const user = req.user;
        if (!user)
            throw new httpError_1.HttpError(401, "Unauthenticated.");
        const { activityId } = req.body ?? {};
        if (typeof activityId !== "string")
            throw new httpError_1.HttpError(400, "activityId must be a string.");
        const result = await (0, activity_service_1.joinActivity)({ activityId, userId: user.id });
        return res.json(result);
    }
    catch (err) {
        next(err);
    }
}
async function leaveActivityHandler(req, res, next) {
    try {
        const user = req.user;
        if (!user)
            throw new httpError_1.HttpError(401, "Unauthenticated.");
        const { activityId } = req.body ?? {};
        if (typeof activityId !== "string")
            throw new httpError_1.HttpError(400, "activityId must be a string.");
        const result = await (0, activity_service_1.leaveActivity)({ activityId, userId: user.id });
        return res.json(result);
    }
    catch (err) {
        next(err);
    }
}
async function nearbyActivitiesHandler(req, res, next) {
    try {
        const { lat, lng, radiusKm, status } = req.query ?? {};
        if (typeof lat !== "string" || typeof lng !== "string") {
            throw new httpError_1.HttpError(400, "lat and lng query params are required.");
        }
        const parsedLat = Number(lat);
        const parsedLng = Number(lng);
        const parsedRadius = radiusKm ? Number(radiusKm) : 5;
        if (Number.isNaN(parsedLat) || Number.isNaN(parsedLng)) {
            throw new httpError_1.HttpError(400, "lat/lng must be numbers.");
        }
        if (Number.isNaN(parsedRadius))
            throw new httpError_1.HttpError(400, "radiusKm must be a number.");
        // Optional: comma-separated status list.
        const statuses = typeof status === "string" ? status.split(",") : undefined;
        const parsedStatuses = statuses?.filter((s) => isAllowedEnumValue(enums_1.ActivityStatus, s));
        const result = await (0, activity_service_1.findNearbyActivities)({
            lat: parsedLat,
            lng: parsedLng,
            radiusKm: parsedRadius,
            statuses: parsedStatuses,
        });
        return res.json({ results: result });
    }
    catch (err) {
        next(err);
    }
}
