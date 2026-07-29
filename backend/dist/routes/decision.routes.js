"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.decisionRouter = void 0;
const express_1 = require("express");
const decision_controller_1 = require("../controllers/decision.controller");
const validateRequest_1 = require("../middleware/validateRequest");
const validators_1 = require("../validators");
exports.decisionRouter = (0, express_1.Router)();
// authStub missing?? It's usually grouped, but I will add authStub if needed? The instruction says protect all routes. Let's add authStub for now until Task 2 replaces it
const authStub_1 = require("../middleware/authStub");
exports.decisionRouter.post("/propose", authStub_1.authStub, (0, validateRequest_1.validateRequest)(validators_1.decisionProposeSchema), decision_controller_1.proposeOptionHandler);
exports.decisionRouter.post("/vote", authStub_1.authStub, (0, validateRequest_1.validateRequest)(validators_1.decisionVoteSchema), decision_controller_1.voteOptionHandler);
exports.decisionRouter.post("/finalize", authStub_1.authStub, (0, validateRequest_1.validateRequest)(validators_1.joinActivitySchema), decision_controller_1.finalizeDecisionHandler);
