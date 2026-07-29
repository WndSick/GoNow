import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { HttpError } from "../utils/httpError";

export function validateRequest(schema: z.ZodTypeAny) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await schema.parseAsync({
        body: req.body,
        query: req.query,
        params: req.params,
      });
      next();
    } catch (error: any) {
      if (error && (error.name === "ZodError" || error.errors || error.issues)) {
        const issues = error.issues || error.errors || [];
        const message = Array.isArray(issues)
          ? issues.map((e: any) => e.message).join(", ")
          : (error.message || "Validation Error");
        console.warn("[validation] Failed request:", { url: req.originalUrl, errors: message });
        return next(new HttpError(400, "Validation Error: " + message));
      }
      return next(error);
    }
  };
}
