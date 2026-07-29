"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authStub = authStub;
const prisma_1 = require("../config/prisma");
const httpError_1 = require("../utils/httpError");
/**
 * Auth stub for MVP:
 * - `x-user-email` required
 * - optional: `x-user-name`, `x-user-lat`, `x-user-lng`
 *
 * Creates the user if it doesn't exist yet.
 */
async function authStub(req, res, next) {
    try {
        const email = req.header("x-user-email");
        if (!email) {
            throw new httpError_1.HttpError(401, "Missing x-user-email header (auth stub).");
        }
        const name = req.header("x-user-name") ?? "Anonymous";
        const lat = Number(req.header("x-user-lat") ?? 0);
        const lng = Number(req.header("x-user-lng") ?? 0);
        if (Number.isNaN(lat) || Number.isNaN(lng)) {
            throw new httpError_1.HttpError(400, "Invalid x-user-lat/x-user-lng headers.");
        }
        const user = await prisma_1.prisma.user.upsert({
            where: { email },
            update: {
                name,
                lat,
                lng,
            },
            create: {
                email,
                name,
                lat,
                lng,
                trustScore: 0,
            },
            select: {
                id: true,
                email: true,
                name: true,
                lat: true,
                lng: true,
            },
        });
        req.user = user;
        return next();
    }
    catch (err) {
        return next(err);
    }
}
