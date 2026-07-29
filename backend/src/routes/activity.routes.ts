import { Router } from "express";
import {
  createActivityHandler,
  joinActivityHandler,
  leaveActivityHandler,
  nearbyActivitiesHandler,
  getBoostedActivitiesHandler,
  getActivityByIdHandler,
  getActivityHistoryHandler,
  getMessagesHandler,
} from "../controllers/activity.controller";
import { 
  proposeDecisionHandler, 
  finalizeDecisionHandler, 
  getDecisionsHandler 
} from "../controllers/decision.controller";
import { authStub } from "../middleware/authStub";
import { validateRequest } from "../middleware/validateRequest";
import { createActivitySchema, joinActivitySchema, leaveActivitySchema, nearbySchema } from "../validators";

export const activityRouter = Router();

const noCache = (req: any, res: any, next: any) => {
  res.setHeader("Cache-Control", "no-store");
  next();
};

activityRouter.post("/create", authStub, validateRequest(createActivitySchema), createActivityHandler);
activityRouter.post("/join", authStub, validateRequest(joinActivitySchema), joinActivityHandler);
activityRouter.post("/leave", authStub, validateRequest(leaveActivitySchema), leaveActivityHandler);
activityRouter.get("/nearby", authStub, noCache, validateRequest(nearbySchema), nearbyActivitiesHandler);
activityRouter.get("/history", authStub, getActivityHistoryHandler);
activityRouter.get("/boosted", authStub, getBoostedActivitiesHandler);

activityRouter.post("/:id/decision/vote", authStub, proposeDecisionHandler);
activityRouter.post("/:id/decision/finalize", authStub, finalizeDecisionHandler);
activityRouter.get("/:id/decisions", authStub, getDecisionsHandler);

activityRouter.get("/:id", authStub, noCache, getActivityByIdHandler);
activityRouter.get("/:id/messages", authStub, getMessagesHandler);
