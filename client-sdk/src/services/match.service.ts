import { apiClient } from "../lib/apiClient";
import { ActivityType } from "../types";

export interface MatchQueueRequest {
  activityType: ActivityType;
  geohash: string;
  lat: number;
  lng: number;
  startTime: string; // ISO date string
  endTime: string;   // ISO date string
  minPeople: number;
  maxPeople: number;
}

export const matchService = {
  /**
   * Adds the user to the matching queue for a specific activity type and time window.
   */
  joinQueue: (data: MatchQueueRequest) => {
    // Backend returns raw result or { success, data }
    return apiClient.post<any>("/match/queue", data);
  },

  /**
   * Immediately attempts to find matches instead of relying on the background worker.
   */
  findMatches: (data: MatchQueueRequest) => {
    return apiClient.post<any>("/match/find", data);
  },

  /**
   * Removes the user from the matching queue.
   */
  leaveQueue: (data: { activityType: string; geohash: string }) => {
    return apiClient.post<any>("/match/leave", data);
  }
};
