import { Router } from "express";
import { env } from "../config/env";

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  res.json({
    name: "GoNow API",
    status: "ok",
    env: env.NODE_ENV,
  });
});

