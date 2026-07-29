"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startWorkers = startWorkers;
const bullmq_1 = require("bullmq");
const redis_1 = require("../config/redis");
const queues_1 = require("../queues/queues");
const autoCancel_processor_1 = require("./processors/autoCancel.processor");
const reminder_processor_1 = require("./processors/reminder.processor");
const merge_processor_1 = require("./processors/merge.processor");
let workers = [];
async function redisReady() {
    try {
        // Hard timeout so Redis outages don't block server boot.
        const timeoutMs = 1500;
        await Promise.race([
            redis_1.redis.ping(),
            new Promise((resolve, reject) => setTimeout(() => reject(new Error("redis ping timeout")), timeoutMs)),
        ]);
        return true;
    }
    catch {
        // Stop any connection attempt loops so Node can continue booting.
        try {
            // disconnect() may be sync/void depending on ioredis version.
            await Promise.resolve(redis_1.redis.disconnect());
        }
        catch {
            // ignore
        }
        return false;
    }
}
async function startWorkers() {
    try {
        const ready = await redisReady();
        if (!ready) {
            // MVP: allow server to start even without Redis.
            // Queue jobs will start working once Redis is available.
            // eslint-disable-next-line no-console
            console.warn("[bullmq] Redis not reachable; workers not started yet.");
            return {
                stop: async () => undefined,
            };
        }
        workers = [
            new bullmq_1.Worker(queues_1.matchingQueue.name, merge_processor_1.mergeProcessor, {
                connection: redis_1.redis,
                concurrency: 5,
            }),
            new bullmq_1.Worker(queues_1.reminderQueue.name, reminder_processor_1.reminderProcessor, {
                connection: redis_1.redis,
                concurrency: 5,
            }),
            new bullmq_1.Worker(queues_1.recoveryQueue.name, autoCancel_processor_1.autoCancelProcessor, {
                connection: redis_1.redis,
                concurrency: 5,
            }),
        ];
        for (const worker of workers) {
            worker.on("failed", (job, err) => {
                // eslint-disable-next-line no-console
                console.error(`[bullmq] job failed on ${worker.name}`, {
                    jobId: job?.id,
                    err: err?.message,
                });
            });
        }
        // eslint-disable-next-line no-console
        console.log("[bullmq] Workers started.");
        return {
            stop: async () => {
                await Promise.all(workers.map((w) => w.close()));
                workers = [];
            },
        };
    }
    catch (err) {
        // eslint-disable-next-line no-console
        console.error("[bullmq] worker startup failed:", err);
        return { stop: async () => undefined };
    }
}
