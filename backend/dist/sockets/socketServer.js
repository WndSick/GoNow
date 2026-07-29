"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getSocketIO = getSocketIO;
exports.initSocketServer = initSocketServer;
const socket_io_1 = require("socket.io");
const rooms_1 = require("./rooms");
const prisma_1 = require("../config/prisma");
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const authStub_1 = require("../middleware/authStub");
const enums_1 = require("../generated/prisma/enums");
let ioInstance = null;
function getSocketIO() {
    return ioInstance;
}
function initSocketServer(httpServer) {
    const io = new socket_io_1.Server(httpServer, {
        cors: { origin: "*", methods: ["GET", "POST"] },
    });
    ioInstance = io;
    // Connection middleware for JWT verification
    io.use((socket, next) => {
        const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization;
        console.log("[socket] Handshake received. Token present:", !!token);
        if (!token) {
            console.warn("[socket] Handshake failed: No token provided");
            return next(new Error("Authentication error: Token required"));
        }
        const tokenString = token.startsWith("Bearer ") ? token.substring(7) : token;
        try {
            const decoded = jsonwebtoken_1.default.verify(tokenString, authStub_1.JWT_SECRET);
            socket.data.user = decoded;
            console.log("[socket] Handshake authenticated user:", decoded.id);
            next();
        }
        catch (err) {
            console.error("[socket] Handshake auth signature verification failed:", err.message);
            return next(new Error("Authentication error: Invalid or expired token"));
        }
    });
    io.on("connection", (socket) => {
        const user = socket.data.user;
        if (user?.id) {
            console.log(`[socket] Client connected: socketId=${socket.id}, userId=${user.id}`);
            socket.join(`user:${user.id}`);
            console.log(`[socket] Socket ${socket.id} joined private room "user:${user.id}"`);
        }
        socket.on("joinRoom", async (payload) => {
            const activityId = payload?.activityId;
            if (!activityId || !user?.id)
                return;
            try {
                // Validate participant membership before joining
                const participant = await prisma_1.prisma.participant.findUnique({
                    where: {
                        userId_activityId: {
                            userId: user.id,
                            activityId
                        }
                    }
                });
                if (!participant || participant.status === enums_1.ParticipantStatus.LEFT) {
                    // Reject unauthorized room join
                    return;
                }
                socket.join((0, rooms_1.activityRoom)(activityId));
            }
            catch (error) {
                console.error("Socket Join Room Error:", error);
            }
        });
        socket.on("sendMessage", async (payload) => {
            const activityId = payload?.activityId;
            const message = payload?.message;
            if (!activityId || typeof message !== "string" || !user?.id)
                return;
            try {
                // Validate participant membership before sending messages
                const participant = await prisma_1.prisma.participant.findUnique({
                    where: {
                        userId_activityId: {
                            userId: user.id,
                            activityId
                        }
                    }
                });
                if (!participant || participant.status === enums_1.ParticipantStatus.LEFT) {
                    // Reject unauthorized message sending
                    return;
                }
                const savedMessage = await prisma_1.prisma.message.create({
                    data: { activityId, userId: user.id, content: message },
                    include: { user: { select: { name: true } } }
                });
                io.to((0, rooms_1.activityRoom)(activityId)).emit("message", {
                    id: savedMessage.id,
                    activityId,
                    content: message,
                    userId: user.id,
                    userName: savedMessage.user.name,
                    createdAt: savedMessage.createdAt,
                    fromSocketId: socket.id,
                });
            }
            catch (error) {
                console.error("Socket Message Error:", error);
            }
        });
    });
    const activityUpdate = (activityId, data) => {
        io.to((0, rooms_1.activityRoom)(activityId)).emit("activityUpdate", {
            activityId,
            data,
        });
    };
    return { activityUpdate, io };
}
