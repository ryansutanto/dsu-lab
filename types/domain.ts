import type { Database, PublicPCStatus } from "./database";
import type { BOOKING_DURATIONS_HOURS } from "@/lib/constants/reservations";

export type { UserRole, OperationalStatus, BookingStatus, PublicPCStatus } from "./database";
export type UserProfile = Database["public"]["Tables"]["users"]["Row"];
export type Lab = Database["public"]["Tables"]["labs"]["Row"];
export type Computer = Database["public"]["Tables"]["computers"]["Row"];
export type LabSchedule = Database["public"]["Tables"]["lab_schedules"]["Row"];
export type Booking = Database["public"]["Tables"]["bookings"]["Row"];
export type PublicWorkstation = Database["public"]["Functions"]["get_public_pc_status"]["Returns"][number];
export type MaintenanceConflict = Database["public"]["Functions"]["get_maintenance_conflicts"]["Returns"][number];
export type PCDisplayStatus = PublicPCStatus | "your_reservation";
export type BookingDurationHours = (typeof BOOKING_DURATIONS_HOURS)[number];

export type BookingFailure =
  | "unauthorized" | "invalid_time" | "outside_booking_window"
  | "invalid_duration" | "outside_operating_hours" | "no_operating_hours"
  | "unavailable" | "maintenance" | "booking_conflict" | "user_overlap" | "usage_limit";
export type BookingResult =
  | { outcome: "success"; booking_id: string }
  | { outcome: BookingFailure };
export type CancellationResult =
  | { outcome: "success"; booking_id: string }
  | { outcome: "unauthorized" | "not_found" | "already_cancelled" | "reservation_ended" | "invalid_reason" };
export type MaintenanceResult =
  | { outcome: "success" | "unauthorized" | "not_found" | "invalid_state" }
  | { outcome: "maintenance_conflict"; affected_reservations: number };
