import { Router } from "express";
import { commitHandler } from "../controllers/commitment.controller";
import { authStub } from "../middleware/authStub";

export const commitRouter = Router();

commitRouter.post("/", authStub, commitHandler);

