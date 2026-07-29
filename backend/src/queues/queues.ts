import { Queue } from "bullmq";
import { redis } from "../config/redis";

export const matchingQueue = new Queue("matchingQueue", {
  connection: redis,
});

export const reminderQueue = new Queue("reminderQueue", {
  connection: redis,
});

export const recoveryQueue = new Queue("recoveryQueue", {
  connection: redis,
});

