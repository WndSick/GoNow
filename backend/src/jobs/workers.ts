import { Worker } from "bullmq";
import { redis } from "../config/redis";
import { matchingQueue, recoveryQueue, reminderQueue } from "../queues/queues";
import { autoCancelProcessor } from "./processors/autoCancel.processor";
import { reminderProcessor } from "./processors/reminder.processor";
import { mergeProcessor } from "./processors/merge.processor";

let workers: Array<Worker> = [];

async function redisReady() {
  try {
    // Hard timeout so Redis outages don't block server boot.
    const timeoutMs = 1500;
    await Promise.race([
      redis.ping(),
      new Promise((resolve, reject) =>
        setTimeout(() => reject(new Error("redis ping timeout")), timeoutMs)
      ),
    ]);
    return true;
  } catch {
    // Stop any connection attempt loops so Node can continue booting.
    try {
      // disconnect() may be sync/void depending on ioredis version.
      await Promise.resolve(redis.disconnect());
    } catch {
      // ignore
    }
    return false;
  }
}

export async function startWorkers() {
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
      new Worker(matchingQueue.name, mergeProcessor, {
        connection: redis,
        concurrency: 5,
      }),
      new Worker(reminderQueue.name, reminderProcessor, {
        connection: redis,
        concurrency: 5,
      }),
      new Worker(recoveryQueue.name, autoCancelProcessor, {
        connection: redis,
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
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[bullmq] worker startup failed:", err);
    return { stop: async () => undefined };
  }
}

