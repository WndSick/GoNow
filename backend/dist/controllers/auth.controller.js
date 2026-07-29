"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.signupHandler = signupHandler;
exports.loginHandler = loginHandler;
exports.meHandler = meHandler;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma_1 = require("../config/prisma");
const authStub_1 = require("../middleware/authStub");
async function signupHandler(req, res, next) {
    try {
        const { name, email, password } = req.body;
        if (!name || !email || !password) {
            res.status(400).json({ success: false, error: "Name, email, and password required" });
            return;
        }
        if (password.length < 6) {
            res.status(400).json({ success: false, error: "Password must be at least 6 characters" });
            return;
        }
        const existingUser = await prisma_1.prisma.user.findUnique({ where: { email } });
        if (existingUser) {
            res.status(400).json({ success: false, error: "Email already exists" });
            return;
        }
        const hashedPassword = await bcryptjs_1.default.hash(password, 10);
        const user = await prisma_1.prisma.user.create({
            data: {
                name,
                email,
                password: hashedPassword,
                lat: 0,
                lng: 0,
            }
        });
        const token = jsonwebtoken_1.default.sign({ id: user.id, email: user.email }, authStub_1.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || "1h" });
        res.json({ success: true, token, user: { id: user.id, name: user.name, email: user.email, trustScore: user.trustScore } });
    }
    catch (err) {
        next(err);
    }
}
async function loginHandler(req, res, next) {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            res.status(400).json({ success: false, error: "Email and password required" });
            return;
        }
        const user = await prisma_1.prisma.user.findUnique({ where: { email } });
        if (!user) {
            res.status(401).json({ success: false, error: "Invalid credentials" });
            return;
        }
        const isValid = await bcryptjs_1.default.compare(password, user.password);
        if (!isValid) {
            res.status(401).json({ success: false, error: "Invalid credentials" });
            return;
        }
        const token = jsonwebtoken_1.default.sign({ id: user.id, email: user.email }, authStub_1.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || "1h" });
        res.json({ success: true, token, user: { id: user.id, name: user.name, email: user.email, trustScore: user.trustScore } });
    }
    catch (err) {
        next(err);
    }
}
async function meHandler(req, res, next) {
    try {
        const userId = req.user.id || req.user.userId;
        const user = await prisma_1.prisma.user.findUnique({
            where: { id: userId },
            select: { id: true, name: true, email: true, trustScore: true }
        });
        if (!user) {
            res.status(404).json({ success: false, error: "User not found" });
            return;
        }
        res.json({ success: true, user });
    }
    catch (err) {
        next(err);
    }
}
