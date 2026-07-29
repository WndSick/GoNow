"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.commitRouter = void 0;
const express_1 = require("express");
const commitment_controller_1 = require("../controllers/commitment.controller");
const authStub_1 = require("../middleware/authStub");
exports.commitRouter = (0, express_1.Router)();
exports.commitRouter.post("/", authStub_1.authStub, commitment_controller_1.commitHandler);
