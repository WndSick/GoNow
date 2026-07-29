import { mergeGroups } from "../../services/execution.service";
import { findMatches } from "../../services/matching.service";

export async function mergeProcessor(job: {
  name: string;
  data: {
    activityId?: string;
    activityType?: string;
    geohash?: string;
    payload?: any;
  };
}) {
  if (job.name === "findMatches" && job.data.payload) {
    const { payload } = job.data;
    await findMatches(payload);
  } else if (job.data.activityId) {
    const { activityId } = job.data;
    await mergeGroups(activityId);
  }
  return { ok: true };
}

