"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.commitHandler = commitHandler;
const httpError_1 = require("../utils/httpError");
const commitment_service_1 = require("../services/commitment.service");
async function commitHandler(req, res, next) {
    try {
        const user = req.user;
        if (!user)
            throw new httpError_1.HttpError(401, "Unauthenticated.");
        const { activityId, amount } = req.body ?? {};
        if (typeof activityId !== "string") {
            throw new httpError_1.HttpError(400, "activityId must be a string.");
        }
        const parsedAmount = Number(amount);
        if (!Number.isInteger(parsedAmount)) {
            throw new httpError_1.HttpError(400, "amount must be an integer (minor units).");
        }
        const result = await (0, commitment_service_1.lockCommitment)({
            activityId,
            userId: user.id,
            amount: parsedAmount,
        });
        return res.json(result);
    }
    catch (err) {
        next(err);
    }
}
