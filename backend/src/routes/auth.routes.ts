import { Router } from "express";
import { loginHandler, signupHandler, meHandler } from "../controllers/auth.controller";
import { authStub } from "../middleware/authStub";

export const authRouter = Router();

authRouter.get("/me", authStub, meHandler);
authRouter.post("/login", loginHandler);
authRouter.post("/signup", signupHandler);
