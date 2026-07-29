import { Request, Response, NextFunction } from "express";
import { redis } from "../config/redis";
import { HttpError } from "../utils/httpError";

export function rateLimiter(limit: number, windowSeconds: number) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = (req as any).user?.id || req.ip; 
      // Basic rate limiting using Redis INCR and EXPIRE
      const key = `ratelimit:${req.originalUrl}:${userId}`;

      const current = await redis.incr(key);
      if (current === 1) {
        await redis.expire(key, windowSeconds);
      }

      const requestsLeft = Math.max(0, limit - current);
      res.setHeader("X-RateLimit-Limit", limit);
      res.setHeader("X-RateLimit-Remaining", requestsLeft);

      if (current > limit) {
        return next(new HttpError(429, "Too many requests, please try again later."));
      }

      next();
    } catch (err) {
      // In case Redis is down, we might want to let the request through or fail it.
      // For MVP safely pass it through or log.
      next(); 
    }
  };
}
