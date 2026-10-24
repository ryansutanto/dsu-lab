export const bookingMessages = {
  unauthorized: "Your account cannot make this reservation. Check your verified campus email or contact the lab administrator.",
  session_expired: "Your session has expired. Sign in again to continue.",
  session_changed: "Your signed-in account changed. Reload the dashboard before continuing.",
  access_denied: "This account cannot access the booking dashboard.",
  invalid_request: "Check your selection and try again.",
  invalid_time: "That start time has passed or is not on an hour boundary. Choose a later slot.",
  outside_booking_window: "The booking date is outside today through seven calendar days ahead in Korea. Choose a date in the current window.",
  invalid_duration: "Choose a one-hour or two-hour reservation.",
  outside_operating_hours: "This reservation does not fit the lab’s operating hours. Choose another slot.",
  no_operating_hours: "Operating hours are unavailable for this lab and day. Choose another lab or date.",
  unavailable: "We could not load the latest booking data. Refresh and try again.",
  maintenance: "This PC is under maintenance. Choose another workstation.",
  booking_conflict: "This PC was just reserved by another student. Availability has been refreshed; choose another slot.",
  user_overlap: "You already have a reservation during this time. Choose a different time or cancel the existing reservation.",
  usage_limit: "This would exceed the two-hour continuous-use rule or your campus booking limit. Choose another time or review your reservations.",
  not_found: "This reservation is unavailable or cannot be cancelled by your account. Your list has been refreshed.",
  already_cancelled: "This reservation was already cancelled. Your list has been refreshed.",
  reservation_ended: "This reservation has ended and can no longer be cancelled.",
  invalid_reason: "Keep the cancellation reason to 1,000 characters or fewer.",
  mutation_uncertain: "We could not confirm the result. Check My Reservations before trying again; the request may have completed.",
} as const;
export type StudentErrorCode = keyof typeof bookingMessages;
export class StudentError extends Error {
  constructor(public readonly code: StudentErrorCode) { super(bookingMessages[code]); this.name = "StudentError"; }
}
export function isAccountError(error: unknown) {
  return error instanceof StudentError && ["session_expired", "session_changed", "access_denied"].includes(error.code);
}
