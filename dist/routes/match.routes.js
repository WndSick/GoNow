"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.matchRouter = void 0;
const express_1 = require("express");
const matching_controller_1 = require("../controllers/matching.controller");
const authStub_1 = require("../middleware/authStub");
exports.matchRouter = (0, express_1.Router)();
exports.matchRouter.post("/start", authStub_1.authStub, matching_controller_1.startMatchHandler);
