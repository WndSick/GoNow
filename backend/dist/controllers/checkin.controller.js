"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.checkInHandler = checkInHandler;
exports.peerValidateHandler = peerValidateHandler;
const checkin_service_1 = require("../services/checkin.service");
async function checkInHandler(req, res, next) {
    try {
        const { activityId, lat, lng } = req.body;
        const userId = req.user?.id || req.body.userId;
        const result = await (0, checkin_service_1.checkIn)(userId, activityId, lat, lng);
        res.json({ success: true, ...result });
    }
    catch (err) {
        next(err);
    }
}
async function peerValidateHandler(req, res, next) {
    try {
        const { activityId, targetUserId } = req.body;
        const validatorUserId = req.user?.id || req.body.userId;
        const result = await (0, checkin_service_1.peerValidate)(activityId, validatorUserId, targetUserId);
        res.json({ success: true, ...result });
    }
    catch (err) {
        next(err);
    }
}
