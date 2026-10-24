export const adminMessages = {
  session_expired: "Your session has expired. Sign in again to continue.",
  session_changed: "Your signed-in account changed. Rechecking account access.",
  access_denied: "Administrator access is no longer available for this account.",
  unavailable: "Admin data could not be loaded. Refresh and try again.",
  invalid_request: "Check the filters or selection and try again.",
  unauthorized: "Administrator access is required. Recheck your account before continuing.",
  maintenance_conflict: "This PC has active or future reservations. Review and explicitly cancel the affected bookings before enabling maintenance.",
  not_found: "This record is no longer available. The latest data has been requested.",
  invalid_state: "The workstation state could not be accepted. Refresh and try again.",
  already_cancelled: "This reservation was already cancelled. The ledger has been refreshed.",
  invalid_reason: "Keep the cancellation reason to 1,000 characters or fewer.",
  mutation_uncertain: "We could not confirm the result. Refresh the workstation state or ledger before trying again; the request may have completed.",
} as const;
export type AdminErrorCode = keyof typeof adminMessages;
export class AdminError extends Error {
  constructor(public readonly code: AdminErrorCode) { super(adminMessages[code]); this.name = "AdminError"; }
}
export function isAdminAccessError(error: unknown) {
  return error instanceof AdminError && ["session_expired", "session_changed", "access_denied", "unauthorized"].includes(error.code);
}
