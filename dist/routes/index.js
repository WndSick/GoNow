"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerRoutes = registerRoutes;
const health_routes_1 = require("./health.routes");
const activity_routes_1 = require("./activity.routes");
const match_routes_1 = require("./match.routes");
const commit_routes_1 = require("./commit.routes");
function registerRoutes(app) {
    app.use("/health", health_routes_1.healthRouter);
    // Activity coordination endpoints.
    app.use("/activity", activity_routes_1.activityRouter);
    // Matching-based group formation.
    app.use("/match", match_routes_1.matchRouter);
    // Commitment (anti no-show) endpoints.
    app.use("/commit", commit_routes_1.commitRouter);
}
