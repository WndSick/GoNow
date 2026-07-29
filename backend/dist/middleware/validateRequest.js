"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.validateRequest = validateRequest;
const httpError_1 = require("../utils/httpError");
function validateRequest(schema) {
    return async (req, res, next) => {
        try {
            await schema.parseAsync({
                body: req.body,
                query: req.query,
                params: req.params,
            });
            next();
        }
        catch (error) {
            if (error && (error.name === "ZodError" || error.errors || error.issues)) {
                const issues = error.issues || error.errors || [];
                const message = Array.isArray(issues)
                    ? issues.map((e) => e.message).join(", ")
                    : (error.message || "Validation Error");
                console.warn("[validation] Failed request:", { url: req.originalUrl, errors: message });
                return next(new httpError_1.HttpError(400, "Validation Error: " + message));
            }
            return next(error);
        }
    };
}
