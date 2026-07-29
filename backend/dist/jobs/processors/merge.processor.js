"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mergeProcessor = mergeProcessor;
const execution_service_1 = require("../../services/execution.service");
const matching_service_1 = require("../../services/matching.service");
async function mergeProcessor(job) {
    if (job.name === "findMatches" && job.data.payload) {
        const { payload } = job.data;
        await (0, matching_service_1.findMatches)(payload);
    }
    else if (job.data.activityId) {
        const { activityId } = job.data;
        await (0, execution_service_1.mergeGroups)(activityId);
    }
    return { ok: true };
}
