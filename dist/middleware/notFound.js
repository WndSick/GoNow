"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.notFoundHandler = notFoundHandler;
function notFoundHandler(req, res, _next) {
    res.status(404).json({
        error: "NotFound",
        message: `No route for ${req.method} ${req.path}`,
    });
}
