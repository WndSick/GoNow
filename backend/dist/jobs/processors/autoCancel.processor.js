"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.autoCancelProcessor = autoCancelProcessor;
const execution_service_1 = require("../../services/execution.service");
// BullMQ processor signature: receives { data }.
async function autoCancelProcessor(job) {
    const { activityId } = job.data;
    await (0, execution_service_1.autoCancel)(activityId);
    return { ok: true };
}
