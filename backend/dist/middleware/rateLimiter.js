"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rateLimiter = rateLimiter;
const redis_1 = require("../config/redis");
const httpError_1 = require("../utils/httpError");
function rateLimiter(limit, windowSeconds) {
    return async (req, res, next) => {
        try {
            const userId = req.user?.id || req.ip;
            // Basic rate limiting using Redis INCR and EXPIRE
            const key = `ratelimit:${req.originalUrl}:${userId}`;
            const current = await redis_1.redis.incr(key);
            if (current === 1) {
                await redis_1.redis.expire(key, windowSeconds);
            }
            const requestsLeft = Math.max(0, limit - current);
            res.setHeader("X-RateLimit-Limit", limit);
            res.setHeader("X-RateLimit-Remaining", requestsLeft);
            if (current > limit) {
                return next(new httpError_1.HttpError(429, "Too many requests, please try again later."));
            }
            next();
        }
        catch (err) {
            // In case Redis is down, we might want to let the request through or fail it.
            // For MVP safely pass it through or log.
            next();
        }
    };
}
