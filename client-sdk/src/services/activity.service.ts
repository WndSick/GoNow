import { apiClient } from "../lib/apiClient";
import { Activity, ActivityType, ApiResponse, Participant, ActivityStatus } from "../types";

export interface CreateActivityRequest {
  title: string;
  type: ActivityType;
  lat: number;
  lng: number;
  time: string; // ISO String
  minPeople: number;
  maxPeople: number;
}

export interface JoinActivityRequest {
  activityId: string;
}

export interface LeaveActivityRequest {
  activityId: string;
}

export interface VoteDecisionRequest {
  activityId: string;
  proposedTime: string; 
  proposedLocation: string;
}

export interface FinalizeDecisionRequest {
  activityId: string;
  time: string; 
  location: string;
}

export interface NearbyActivitiesRequest {
  lat: number;
  lng: number;
  radiusKm?: number;
  limit?: number;
  cursor?: string;
  statuses?: ActivityStatus[]; // Sent as comma separated string
}

export interface NearbyActivitiesResponse {
  count: number;
  activities: Activity[];
}

export const activityService = {
  createActivity: (data: CreateActivityRequest) => {
    return apiClient.post<{ activity: Activity }>("/activity/create", data);
  },

  joinActivity: (data: JoinActivityRequest) => {
    return apiClient.post<{ join: Participant }>("/activity/join", data);
  },

  leaveActivity: (data: LeaveActivityRequest) => {
    return apiClient.post<{ leave: Participant }>("/activity/leave", data);
  },

  getNearbyActivities: (params: NearbyActivitiesRequest) => {
    const query = new URLSearchParams();
    query.set("lat", params.lat.toString());
    query.set("lng", params.lng.toString());
    
    if (params.radiusKm) query.set("radiusKm", params.radiusKm.toString());
    if (params.limit) query.set("limit", params.limit.toString());
    if (params.cursor) query.set("cursor", params.cursor);
    if (params.statuses && params.statuses.length > 0) {
      query.set("statuses", params.statuses.join(","));
    }

    return apiClient.get<NearbyActivitiesResponse>(`/activity/nearby?${query.toString()}`);
  },

  getBoostedActivities: () => {
    return apiClient.get<{ message: string }>("/activity/boosted");
  },

  getActivityById: (id: string) => {
    return apiClient.get<{ activity: any }>(`/activity/${id}`);
  },

  getActivityHistory: () => {
    return apiClient.get<{ activities: Activity[] }>("/activity/history");
  },

  getActivityMessages: (id: string) => {
    return apiClient.get<{ messages: any[] }>(`/activity/${id}/messages`);
  },

  voteDecision: (data: VoteDecisionRequest) => {
    return apiClient.post<{ success: boolean; vote: any }>(`/activity/${data.activityId}/decision/vote`, data);
  },

  finalizeDecision: (data: FinalizeDecisionRequest) => {
    return apiClient.post<{ success: boolean; activity: any }>(`/activity/${data.activityId}/decision/finalize`, data);
  },

  getDecisions: (activityId: string) => {
    return apiClient.get<{ success: boolean; votes: any[] }>(`/activity/${activityId}/decisions`);
  }
};
