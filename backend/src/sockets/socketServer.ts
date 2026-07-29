import type http from "http";
import { Server as IOServer } from "socket.io";
import { activityRoom } from "./rooms";
import { prisma } from "../config/prisma";
import jwt from "jsonwebtoken";
import { JWT_SECRET } from "../middleware/authStub";
import { ParticipantStatus } from "../generated/prisma/enums";

export type InitSocketServerResult = {
  activityUpdate: (activityId: string, data: unknown) => void;
  io: IOServer;
};

let ioInstance: IOServer | null = null;

export function getSocketIO(): IOServer | null {
  return ioInstance;
}

export function initSocketServer(httpServer: http.Server): InitSocketServerResult {
  const io = new IOServer(httpServer, {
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
      const decoded = jwt.verify(tokenString, JWT_SECRET) as { id: string; email: string };
      socket.data.user = decoded;
      console.log("[socket] Handshake authenticated user:", decoded.id);
      next();
    } catch (err) {
      console.error("[socket] Handshake auth signature verification failed:", (err as any).message);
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

    socket.on(
      "joinRoom",
      async (payload: { activityId?: string } | undefined) => {
        const activityId = payload?.activityId;
        if (!activityId || !user?.id) return;

        try {
          // Validate participant membership before joining
          const participant = await prisma.participant.findUnique({
            where: {
              userId_activityId: {
                userId: user.id,
                activityId
              }
            }
          });

          if (!participant || participant.status === ParticipantStatus.LEFT) {
            // Reject unauthorized room join
            return;
          }

          socket.join(activityRoom(activityId));
        } catch (error) {
          console.error("Socket Join Room Error:", error);
        }
      }
    );

    socket.on(
      "sendMessage",
      async (payload: { activityId?: string; message?: string } | undefined) => {
        const activityId = payload?.activityId;
        const message = payload?.message;
        if (!activityId || typeof message !== "string" || !user?.id) return;

        try {
          // Validate participant membership before sending messages
          const participant = await prisma.participant.findUnique({
            where: {
              userId_activityId: {
                userId: user.id,
                activityId
              }
            }
          });

          if (!participant || participant.status === ParticipantStatus.LEFT) {
            // Reject unauthorized message sending
            return;
          }

          const savedMessage = await prisma.message.create({
            data: { activityId, userId: user.id, content: message },
            include: { user: { select: { name: true } } }
          });

          io.to(activityRoom(activityId)).emit("message", {
            id: savedMessage.id,
            activityId,
            content: message,
            userId: user.id,
            userName: savedMessage.user.name,
            createdAt: savedMessage.createdAt,
            fromSocketId: socket.id,
          });
        } catch (error) {
          console.error("Socket Message Error:", error);
        }
      }
    );
  });

  const activityUpdate = (activityId: string, data: unknown) => {
    io.to(activityRoom(activityId)).emit("activityUpdate", {
      activityId,
      data,
    });
  };

  return { activityUpdate, io };
}

