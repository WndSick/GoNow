"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JWT_SECRET = void 0;
exports.authStub = authStub;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const httpError_1 = require("../utils/httpError");
exports.JWT_SECRET = process.env.JWT_SECRET || "super-secret-jwt-key";
function authStub(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return next(new httpError_1.HttpError(401, "Missing or invalid Authorization header"));
    }
    const token = authHeader.split(" ")[1];
    try {
        const payload = jsonwebtoken_1.default.verify(token, exports.JWT_SECRET);
        req.user = payload;
        next();
    }
    catch (err) {
        return next(new httpError_1.HttpError(401, "Invalid or expired token"));
    }
}
