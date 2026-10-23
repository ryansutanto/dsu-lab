export const SYSTEM_TIME_ZONE = "Asia/Seoul";
export const PUBLIC_STATUS_POLL_INTERVAL_MS = 30_000;
export const BOOKING_WINDOW_CALENDAR_DAYS = 7;
export const BOOKING_DURATIONS_HOURS = [1, 2] as const;

// Mirrors the fixed MVP rules. Campus email domains, schedules and optional
// quotas are configured in the database; never infer them from these constants.
