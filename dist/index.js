"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const server_1 = require("./server");
const env_1 = require("./config/env");
const prisma_1 = require("./config/prisma");
const http_1 = __importDefault(require("http"));
const socketServer_1 = require("./sockets/socketServer");
const workers_1 = require("./jobs/workers");
const redis_1 = require("./config/redis");
async function main() {
    const app = (0, server_1.createApp)();
    const httpServer = http_1.default.createServer(app);
    (0, socketServer_1.initSocketServer)(httpServer);
    const workers = await (0, workers_1.startWorkers)().catch((err) => {
        // eslint-disable-next-line no-console
        console.error("[bullmq] startWorkers failed:", err);
        return { stop: async () => undefined };
    });
    httpServer.listen(env_1.env.PORT, () => {
        // eslint-disable-next-line no-console
        console.log(`[server] listening on port ${env_1.env.PORT}`);
    });
    // Graceful shutdown (basic).
    const shutdown = async () => {
        httpServer.close(() => {
            // eslint-disable-next-line no-console
            console.log("[server] closed");
        });
        await workers.stop().catch(() => undefined);
        await prisma_1.prisma.$disconnect().catch(() => undefined);
        await redis_1.redis.quit().catch(() => undefined);
        process.exit(0);
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
}
main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error("[server] failed to start", err);
    process.exit(1);
});
