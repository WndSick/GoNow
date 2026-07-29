"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorHandler = errorHandler;
const httpError_1 = require("../utils/httpError");
function errorHandler(err, _req, res, _next) {
    // Keep responses safe; log server-side in production.
    const status = err instanceof httpError_1.HttpError ? err.status : 500;
    const message = err instanceof Error ? err.message : "Unexpected internal server error";
    // eslint-disable-next-line no-console
    console.error(err);
    res.status(status).json({
        error: status === 500 ? "InternalServerError" : "RequestError",
        message,
    });
}
