import { authService } from "./services/auth.service";
import { activityService } from "./services/activity.service";
import { matchService } from "./services/match.service";
import { decisionService } from "./services/decision.service";
import { checkinService } from "./services/checkin.service";
import { commitService } from "./services/commit.service";
import { apiClient } from "./lib/apiClient";

export * from "./types";

export const GoNowAPI = {
  client: apiClient,
  auth: authService,
  activity: activityService,
  match: matchService,
  decision: decisionService,
  checkin: checkinService,
  commit: commitService,
};

export default GoNowAPI;
