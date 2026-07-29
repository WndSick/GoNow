"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createActivityHandler = createActivityHandler;
exports.joinActivityHandler = joinActivityHandler;
exports.leaveActivityHandler = leaveActivityHandler;
exports.nearbyActivitiesHandler = nearbyActivitiesHandler;
exports.getBoostedActivitiesHandler = getBoostedActivitiesHandler;
exports.getActivityByIdHandler = getActivityByIdHandler;
exports.getActivityHistoryHandler = getActivityHistoryHandler;
exports.getMessagesHandler = getMessagesHandler;
const activity_service_1 = require("../services/activity.service");
const prisma_1 = require("../config/prisma");
async function createActivityHandler(req, res, next) {
    try {
        const user = req.user;
        const { title, type, lat, lng, locationName, time, minPeople, maxPeople } = req.body;
        const activity = await (0, activity_service_1.createActivity)({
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
    }
    catch (err) {
        next(err);
    }
}
async function joinActivityHandler(req, res, next) {
    try {
        const user = req.user;
        const { activityId } = req.body;
        const result = await (0, activity_service_1.joinActivity)({ userId: user.id || user.userId, activityId });
        res.json({ success: true, join: result });
    }
    catch (err) {
        next(err);
    }
}
async function leaveActivityHandler(req, res, next) {
    try {
        const user = req.user;
        const { activityId } = req.body;
        const result = await (0, activity_service_1.leaveActivity)({ userId: user.id || user.userId, activityId });
        res.json({ success: true, leave: result });
    }
    catch (err) {
        next(err);
    }
}
async function nearbyActivitiesHandler(req, res, next) {
    try {
        const query = req.query;
        const lat = Number(query.lat);
        const lng = Number(query.lng);
        const radiusKm = query.radiusKm ? Number(query.radiusKm) : 5;
        const limit = query.limit ? Number(query.limit) : 20;
        const cursor = query.cursor;
        let statusesFilter;
        if (query.statuses) {
            statusesFilter = query.statuses.split(",");
        }
        const activities = await (0, activity_service_1.findNearbyActivities)({
            lat,
            lng,
            radiusKm,
            statuses: statusesFilter,
            limit,
            cursor
        });
        res.json({ success: true, count: activities.length, activities });
    }
    catch (err) {
        next(err);
    }
}
async function getBoostedActivitiesHandler(req, res, next) {
    try {
        // For MVP, just reusing nearby search without bounding box and strictly filtering boosted.
        // In actual implementation, we'd query the redis boosted set specifically natively.
        res.json({ success: true, message: "Use nearby with sorting logic natively for boosted visibility" });
    }
    catch (err) {
        next(err);
    }
}
async function getActivityByIdHandler(req, res, next) {
    try {
        const id = req.params.id;
        const activity = await prisma_1.prisma.activity.findUnique({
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
    }
    catch (err) {
        next(err);
    }
}
async function getActivityHistoryHandler(req, res, next) {
    try {
        const user = req.user;
        const history = await prisma_1.prisma.activity.findMany({
            where: {
                OR: [
                    { createdById: user.id || user.userId },
                    { participants: { some: { userId: user.id || user.userId } } }
                ]
            },
            orderBy: { time: 'desc' }
        });
        res.json({ success: true, activities: history });
    }
    catch (err) {
        next(err);
    }
}
async function getMessagesHandler(req, res, next) {
    try {
        const activityId = req.params.id;
        const messages = await prisma_1.prisma.message.findMany({
            where: { activityId },
            include: {
                user: { select: { id: true, name: true, trustScore: true } }
            },
            orderBy: { createdAt: "asc" }
        });
        res.json({ success: true, messages });
    }
    catch (err) {
        next(err);
    }
}
