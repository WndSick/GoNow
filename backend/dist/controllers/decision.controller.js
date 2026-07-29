"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.proposeDecisionHandler = proposeDecisionHandler;
exports.finalizeDecisionHandler = finalizeDecisionHandler;
exports.getDecisionsHandler = getDecisionsHandler;
const decision_service_1 = require("../services/decision.service");
async function proposeDecisionHandler(req, res, next) {
    try {
        const activityId = req.params.id;
        const user = req.user;
        const userId = user.id || user.userId;
        const { proposedTime, proposedLocationName, proposedLat, proposedLng } = req.body;
        const vote = await (0, decision_service_1.proposeOption)(activityId, userId, new Date(proposedTime), proposedLocationName, Number(proposedLat), Number(proposedLng));
        res.json({ success: true, vote });
    }
    catch (err) {
        next(err);
    }
}
async function finalizeDecisionHandler(req, res, next) {
    try {
        const activityId = req.params.id;
        const user = req.user;
        const userId = user.id || user.userId;
        const { time, locationName, lat, lng } = req.body;
        const activity = await (0, decision_service_1.hostFinalizeDecision)(activityId, userId, new Date(time), locationName, Number(lat), Number(lng));
        res.json({ success: true, activity });
    }
    catch (err) {
        next(err);
    }
}
async function getDecisionsHandler(req, res, next) {
    try {
        const activityId = req.params.id;
        const votes = await (0, decision_service_1.getDecisions)(activityId);
        res.json({ success: true, votes });
    }
    catch (err) {
        next(err);
    }
}
