import { autoCancel } from "../../services/execution.service";

// BullMQ processor signature: receives { data }.
export async function autoCancelProcessor(job: { data: { activityId: string } }) {
  const { activityId } = job.data;
  await autoCancel(activityId);
  return { ok: true };
}

