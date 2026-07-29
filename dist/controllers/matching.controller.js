"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startMatchHandler = startMatchHandler;
const httpError_1 = require("../utils/httpError");
const matching_service_1 = require("../services/matching.service");
async function startMatchHandler(req, res, next) {
    try {
        const { activityId } = req.body ?? {};
        if (typeof activityId !== "string") {
            throw new httpError_1.HttpError(400, "activityId must be provided in body.");
        }
        const result = await (0, matching_service_1.createTempGroup)(activityId);
        return res.json(result);
    }
    catch (err) {
        next(err);
    }
}
