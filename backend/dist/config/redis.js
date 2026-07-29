"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.redis = void 0;
const ioredis_1 = __importDefault(require("ioredis"));
const env_1 = require("./env");
// Singleton Redis connection used by BullMQ queues/workers.
exports.redis = new ioredis_1.default(env_1.env.REDIS_URL, {
    // Avoid BullMQ failing immediately on transient network issues.
    maxRetriesPerRequest: null,
    connectTimeout: 5000,
    // Prevent immediate connection attempts during module import.
    // Workers will explicitly ping/connect when the app boots.
    lazyConnect: true,
});
// ioredis emits errors; handle them so Node doesn't treat them as unhandled.
exports.redis.on("error", (err) => {
    // eslint-disable-next-line no-console
    console.warn("[redis] connection error:", err?.message ?? err);
});
