"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.prisma = void 0;
// Use the generated client under `src/generated/prisma` (compiled by TypeScript).
const client_1 = require("../generated/prisma/client");
const adapter_pg_1 = require("@prisma/adapter-pg");
const env_1 = require("./env");
// Prisma Client is intended to be reused (singleton) in a long-running Node process.
exports.prisma = new client_1.PrismaClient({
    adapter: new adapter_pg_1.PrismaPg({ connectionString: env_1.env.DATABASE_URL }),
});
