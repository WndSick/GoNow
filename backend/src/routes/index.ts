import type { Express } from "express";
import { healthRouter } from "./health.routes";
import { activityRouter } from "./activity.routes";
import { matchRouter } from "./match.routes";
import { commitRouter } from "./commit.routes";
import { checkinRouter } from "./checkin.routes";
import { authRouter } from "./auth.routes";

export function registerRoutes(app: Express) {
  app.use("/health", healthRouter);

  // Authentication
  app.use("/auth", authRouter);

  // Activity coordination endpoints.
  app.use("/activity", activityRouter);

  // Matching-based group formation.
  app.use("/match", matchRouter);

  app.use("/commit", commitRouter);

  // Voting and decision engine native mappings are handled via /activity/:id/decisions

  // Check-ins and peer validations.
  app.use("/checkin", checkinRouter);
}

