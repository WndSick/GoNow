"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerRoutes = registerRoutes;
const health_routes_1 = require("./health.routes");
const activity_routes_1 = require("./activity.routes");
const match_routes_1 = require("./match.routes");
const commit_routes_1 = require("./commit.routes");
const checkin_routes_1 = require("./checkin.routes");
const auth_routes_1 = require("./auth.routes");
function registerRoutes(app) {
    app.use("/health", health_routes_1.healthRouter);
    // Authentication
    app.use("/auth", auth_routes_1.authRouter);
    // Activity coordination endpoints.
    app.use("/activity", activity_routes_1.activityRouter);
    // Matching-based group formation.
    app.use("/match", match_routes_1.matchRouter);
    app.use("/commit", commit_routes_1.commitRouter);
    // Voting and decision engine native mappings are handled via /activity/:id/decisions
    // Check-ins and peer validations.
    app.use("/checkin", checkin_routes_1.checkinRouter);
}
