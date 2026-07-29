// Use the generated client under `src/generated/prisma` (compiled by TypeScript).
import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "./env";

// Prisma Client is intended to be reused (singleton) in a long-running Node process.
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
});

