"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initSocketServer = initSocketServer;
const socket_io_1 = require("socket.io");
const rooms_1 = require("./rooms");
function initSocketServer(httpServer) {
    const io = new socket_io_1.Server(httpServer, {
        cors: { origin: "*", methods: ["GET", "POST"] },
    });
    io.on("connection", (socket) => {
        socket.on("joinRoom", (payload) => {
            const activityId = payload?.activityId;
            if (!activityId)
                return;
            socket.join((0, rooms_1.activityRoom)(activityId));
        });
        socket.on("sendMessage", (payload) => {
            const activityId = payload?.activityId;
            const message = payload?.message;
            if (!activityId || typeof message !== "string")
                return;
            io.to((0, rooms_1.activityRoom)(activityId)).emit("message", {
                activityId,
                message,
                fromSocketId: socket.id,
            });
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
