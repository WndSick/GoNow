import IORedis from "ioredis";
import { env } from "./env";

// Singleton Redis connection used by BullMQ queues/workers.
export const redis = new IORedis(env.REDIS_URL, {
  // Avoid BullMQ failing immediately on transient network issues.
  maxRetriesPerRequest: null,
  connectTimeout: 5000,
  // Prevent immediate connection attempts during module import.
  // Workers will explicitly ping/connect when the app boots.
  lazyConnect: true,
});

// ioredis emits errors; handle them so Node doesn't treat them as unhandled.
redis.on("error", (err) => {
  // eslint-disable-next-line no-console
  console.warn("[redis] connection error:", err?.message ?? err);
});

