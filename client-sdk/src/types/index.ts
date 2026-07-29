export type ActivityType = "FLEXIBLE" | "DEPENDENT";

export type ActivityStatus =
  | "MATCHING"
  | "TEMP_GROUP"
  | "CONFIRMED"
  | "PUBLIC"
  | "LOCKED"
  | "COMPLETED"
  | "CANCELLED";

export type ParticipantStatus = "JOINED" | "LEFT" | "ATTENDED";
export type CommitmentStatus = "HELD" | "REFUNDED" | "FORFEITED";

export interface User {
  id: string;
  name: string;
  email: string;
  lat: number;
  lng: number;
  trustScore: number;
  createdAt: string;
  updatedAt: string;
}

export interface Activity {
  id: string;
  title: string;
  type: ActivityType;
  lat: number;
  lng: number;
  time: string;
  minPeople: number;
  maxPeople: number;
  status: ActivityStatus;
  isTimeDecided: boolean;
  isLocationDecided: boolean;
  decisionDeadline: string | null;
  geohash: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export interface Participant {
  id: string;
  userId: string;
  activityId: string;
  status: ParticipantStatus;
  committed: boolean;
  checkedIn: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Commitment {
  id: string;
  userId: string;
  activityId: string;
  amount: number;
  status: CommitmentStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DecisionVote {
  id: string;
  activityId: string;
  userId: string;
  proposedTime: string;
  proposedLocation: string;
  createdAt: string;
}

export interface CheckIn {
  id: string;
  userId: string;
  activityId: string;
  lat: number;
  lng: number;
  verified: boolean;
  peerValidated: boolean;
  createdAt: string;
}

/**
 * Standardized API Response format according to frontend wrapper.
 */
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string;
}

/**
 * Backend standard error format:
 * { success: false, error: "MESSAGE", code: "ERROR_CODE" }
 */
export interface ApiBackendError {
  success: false;
  error: string;
  code?: string;
}
