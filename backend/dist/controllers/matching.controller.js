"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.addToQueueHandler = addToQueueHandler;
exports.findMatchesHandler = findMatchesHandler;
const httpError_1 = require("../utils/httpError");
const matching_service_1 = require("../services/matching.service");
const queues_1 = require("../queues/queues");
function parsePayload(req) {
    const userId = req.user?.id || req.body.userId;
    if (!userId)
        throw new httpError_1.HttpError(401, "Unauthenticated");
    const { activityType, geohash, lat, lng, startTime, endTime, minPeople, maxPeople } = req.body;
    if (!activityType || !geohash || lat === undefined || lng === undefined || !startTime || !endTime || minPeople === undefined || maxPeople === undefined) {
        throw new httpError_1.HttpError(400, "Missing required matching parameters in body.");
    }
    return {
        userId,
        activityType: activityType,
        geohash,
        lat: Number(lat),
        lng: Number(lng),
        startTime: new Date(startTime),
        endTime: new Date(endTime),
        minPeople: Number(minPeople),
        maxPeople: Number(maxPeople)
    };
}
async function addToQueueHandler(req, res, next) {
    try {
        const payload = parsePayload(req);
        const result = await (0, matching_service_1.addToQueue)(payload);
        if (result.queued) {
            // Add a job to matchingQueue to trigger matching search in the background.
            // Use a unique jobId to de-duplicate triggers for the same geohash + activity type.
            await queues_1.matchingQueue.add("findMatches", {
                activityType: payload.activityType,
                geohash: payload.geohash,
                payload
            }, {
                removeOnComplete: true,
                removeOnFail: true,
                attempts: 3,
                backoff: 1000
            }).catch((err) => {
                console.error("[bullmq] Queue add failed:", err?.message || err);
            });
        }
        res.json(result);
    }
    catch (err) {
        next(err);
    }
}
async function findMatchesHandler(req, res, next) {
    try {
        const payload = parsePayload(req);
        const result = await (0, matching_service_1.findMatches)(payload);
        res.json(result);
    }
    catch (err) {
        next(err);
    }
}
