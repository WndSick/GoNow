import { apiClient } from "../lib/apiClient";

export interface CheckInRequest {
  activityId: string;
  lat: number;
  lng: number;
}

export interface PeerValidateRequest {
  activityId: string;
  targetUserId: string;
}

export const checkinService = {
  /**
   * User registers their location check-in at the activity.
   */
  checkIn: (data: CheckInRequest) => {
    return apiClient.post<any>("/checkin", data);
  },

  /**
   * A checked-in user verifies that another user is present.
   */
  peerValidate: (data: PeerValidateRequest) => {
    return apiClient.post<any>("/checkin/validate", data);
  }
};
