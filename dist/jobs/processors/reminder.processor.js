"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.reminderProcessor = reminderProcessor;
const httpError_1 = require("../../utils/httpError");
async function reminderProcessor(job) {
    // MVP stub: later we will schedule reminders via Socket.io + push.
    const { activityId } = job.data;
    if (!activityId)
        throw new httpError_1.HttpError(400, "activityId required");
    return { ok: true };
}
