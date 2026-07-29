import { Router } from "express";
import { addToQueueHandler, findMatchesHandler, removeFromQueueHandler } from "../controllers/matching.controller";
import { authStub } from "../middleware/authStub";
import { validateRequest } from "../middleware/validateRequest";
import { matchStartSchema } from "../validators";

export const matchRouter = Router();

matchRouter.post("/queue", authStub, validateRequest(matchStartSchema), addToQueueHandler);
matchRouter.post("/find", authStub, validateRequest(matchStartSchema), findMatchesHandler);
matchRouter.post("/leave", authStub, removeFromQueueHandler);
