"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recoveryQueue = exports.reminderQueue = exports.matchingQueue = void 0;
const bullmq_1 = require("bullmq");
const redis_1 = require("../config/redis");
exports.matchingQueue = new bullmq_1.Queue("matchingQueue", {
    connection: redis_1.redis,
});
exports.reminderQueue = new bullmq_1.Queue("reminderQueue", {
    connection: redis_1.redis,
});
exports.recoveryQueue = new bullmq_1.Queue("recoveryQueue", {
    connection: redis_1.redis,
});
