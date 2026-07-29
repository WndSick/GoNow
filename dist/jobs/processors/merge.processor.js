"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mergeProcessor = mergeProcessor;
const execution_service_1 = require("../../services/execution.service");
async function mergeProcessor(job) {
    const { activityId } = job.data;
    await (0, execution_service_1.mergeGroups)(activityId);
    return { ok: true };
}
