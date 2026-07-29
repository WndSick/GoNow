type LogEvent = 
  | "MATCH_CREATED"
  | "GROUP_MERGED"
  | "ACTIVITY_CANCELLED"
  | "CHECKIN_SUCCESS"
  | "CHECKIN_FAILED"
  | "REDIS_DOWN"
  | "ACTIVITY_PENDING_COMPLETION"
  | "ACTIVITY_COMPLETED"
  | "INTERNAL_ERROR";

export const logger = {
  info: (event: LogEvent, payload: Record<string, any> = {}) => {
    // Structured JSON logging for MVP
    console.log(JSON.stringify({
      level: "INFO",
      timestamp: new Date().toISOString(),
      event,
      ...payload
    }));
  },
  warn: (event: LogEvent, payload: Record<string, any> = {}) => {
    console.warn(JSON.stringify({
      level: "WARN",
      timestamp: new Date().toISOString(),
      event,
      ...payload
    }));
  },
  error: (event: LogEvent, payload: Record<string, any> = {}) => {
    console.error(JSON.stringify({
      level: "ERROR",
      timestamp: new Date().toISOString(),
      event,
      ...payload
    }));
  }
};
