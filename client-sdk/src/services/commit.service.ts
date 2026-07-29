import { apiClient } from "../lib/apiClient";

export interface LockCommitmentRequest {
  activityId: string;
  amount: number; // Stored in minor units (cents)
}

export const commitService = {
  /**
   * Lock a financial or generic commitment for an activity.
   */
  lockCommitment: (data: LockCommitmentRequest) => {
    return apiClient.post<any>("/commit", data);
  }
};
