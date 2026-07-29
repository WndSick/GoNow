import { createApp } from "./server";
import { env } from "./config/env";
import { prisma } from "./config/prisma";
import http from "http";
import { initSocketServer } from "./sockets/socketServer";
import { startWorkers } from "./jobs/workers";
import { redis } from "./config/redis";

async function main() {
  const app = createApp();
  const httpServer = http.createServer(app);

  initSocketServer(httpServer);
  const workers = await startWorkers().catch((err) => {
    // eslint-disable-next-line no-console
    console.error("[bullmq] startWorkers failed:", err);
    return { stop: async () => undefined };
  });

  httpServer.listen(env.PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`[server] listening on port ${env.PORT}`);
  });

  // Graceful shutdown (basic).
  const shutdown = async () => {
    httpServer.close(() => {
      // eslint-disable-next-line no-console
      console.log("[server] closed");
    });
    await workers.stop().catch(() => undefined);
    await prisma.$disconnect().catch(() => undefined);
    await redis.quit().catch(() => undefined);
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