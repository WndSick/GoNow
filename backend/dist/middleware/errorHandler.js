"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorHandler = errorHandler;
const httpError_1 = require("../utils/httpError");
const logger_1 = require("../utils/logger");
function getErrorCode(status) {
    switch (status) {
        case 400: return "BAD_REQUEST";
        case 401: return "UNAUTHORIZED";
        case 403: return "FORBIDDEN";
        case 404: return "NOT_FOUND";
        case 409: return "CONFLICT";
        case 429: return "TOO_MANY_REQUESTS";
        default: return "INTERNAL_ERROR";
    }
}
function errorHandler(err, req, res, next) {
    let statusCode = 500;
    let errorMsg = "Internal Server Error";
    let code = "INTERNAL_ERROR";
    if (err instanceof httpError_1.HttpError) {
        statusCode = err.status;
        errorMsg = err.message;
        code = getErrorCode(statusCode);
    }
    else if (err instanceof Error) {
        // We log generic unexpected errors
        logger_1.logger.error("INTERNAL_ERROR", { message: err.message, stack: err.stack });
        if (err.name === "UnauthorizedError" || err.message.includes("jwt")) {
            statusCode = 401;
            errorMsg = "Invalid or expired token";
            code = "UNAUTHORIZED";
        }
    }
    res.status(statusCode).json({
        success: false,
        error: errorMsg,
        code
    });
}
