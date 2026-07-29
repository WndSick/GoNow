import { HttpError } from "../../utils/httpError";

export async function reminderProcessor(job: {
  data: { activityId: string };
}) {
  // MVP stub: later we will schedule reminders via Socket.io + push.
  const { activityId } = job.data;
  if (!activityId) throw new HttpError(400, "activityId required");
  return { ok: true };
}

