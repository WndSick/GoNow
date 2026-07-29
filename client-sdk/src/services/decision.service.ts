import { apiClient } from "../lib/apiClient";
import { DecisionVote } from "../types";

export interface ProposeOptionRequest {
  activityId: string;
  time: string; // ISO String
  location: string;
}

export interface VoteOptionRequest {
  activityId: string;
  optionId: string; // The ID of the DecisionVote being voted for
}

export interface FinalizeDecisionRequest {
  activityId: string;
}

export const decisionService = {
  proposeOption: (data: ProposeOptionRequest) => {
    return apiClient.post<{ vote: DecisionVote }>("/decision/propose", data);
  },

  voteOption: (data: VoteOptionRequest) => {
    return apiClient.post<{ vote: DecisionVote }>("/decision/vote", data);
  },

  finalizeDecision: (data: FinalizeDecisionRequest) => {
    return apiClient.post<{ result: any }>("/decision/finalize", data);
  }
};
