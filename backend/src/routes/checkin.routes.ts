import { Router } from "express";
import { checkInHandler, peerValidateHandler } from "../controllers/checkin.controller";
import { validateRequest } from "../middleware/validateRequest";
import { checkInSchema, checkInValidateSchema } from "../validators";
import { authStub } from "../middleware/authStub";

export const checkinRouter = Router();

checkinRouter.post("/", authStub, validateRequest(checkInSchema), checkInHandler);
checkinRouter.post("/validate", authStub, validateRequest(checkInValidateSchema), peerValidateHandler);
