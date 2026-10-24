import { z } from "zod";
import { publicStatusSchema } from "@/lib/validation/public-status";
import { seoulDate } from "./time";

const timestamp = z.iso.datetime({ offset: true });
export const slotStateSchema = z.enum(["available", "past", "closed", "no_schedule", "maintenance", "reserved", "user_overlap"]);
export const contextSchema = z.strictObject({
  outcome: z.literal("success"), account_id: z.uuid(), server_now: timestamp,
  window_start: z.iso.date(), window_end: z.iso.date(), date: z.iso.date(),
  duration_hours: z.union([z.literal(1), z.literal(2)]), can_book: z.boolean(),
  workstations: publicStatusSchema,
  slots: z.array(z.strictObject({ computer_id: z.uuid(), start_time: timestamp, end_time: timestamp, availability: slotStateSchema })).max(384),
}).superRefine((value, ctx) => {
  const ids = new Set(value.workstations.map((pc) => pc.computer_id));
  const seen = new Set<string>();
  for (const slot of value.slots) {
    const key = `${slot.computer_id}:${Date.parse(slot.start_time)}`;
    const start = new Date(slot.start_time);
    if (!ids.has(slot.computer_id) || seen.has(key) || seoulDate(slot.start_time) !== value.date ||
        start.getUTCMinutes() || start.getUTCSeconds() || start.getUTCMilliseconds() ||
        Date.parse(slot.end_time) - start.getTime() !== value.duration_hours * 3_600_000) {
      ctx.addIssue({ code: "custom", message: "Invalid slot inventory" });
    }
    seen.add(key);
  }
  if (value.slots.length !== ids.size * 24 || value.date < value.window_start || value.date > value.window_end ||
      value.window_start !== seoulDate(value.server_now) ||
      Date.parse(value.window_end) - Date.parse(value.window_start) !== 7 * 86_400_000) {
    ctx.addIssue({ code: "custom", message: "Invalid booking window" });
  }
});
export const reservationSchema = z.strictObject({
  id: z.uuid(), computer_id: z.uuid(), lab_name: z.string().min(1), pc_number: z.number().int().min(1).max(4),
  start_time: timestamp, end_time: timestamp, status: z.enum(["confirmed", "cancelled"]),
  cancelled_at: timestamp.nullable(), cancellation_reason: z.string().max(1000).nullable(),
}).superRefine((value, ctx) => {
  if (Date.parse(value.end_time) <= Date.parse(value.start_time) ||
      (value.status === "cancelled") !== (value.cancelled_at !== null)) ctx.addIssue({ code: "custom", message: "Invalid reservation" });
});
export const reservationsSchema = z.strictObject({
  outcome: z.literal("success"), account_id: z.uuid(), server_now: timestamp,
  view: z.enum(["upcoming", "history"]), page: z.number().int().min(1).max(10000), page_size: z.literal(10),
  total: z.number().int().min(0), reservations: z.array(reservationSchema).max(10),
}).superRefine((value, ctx) => {
  const expected = Math.max(0, Math.min(10, value.total - (value.page - 1) * 10));
  const wrongView = value.reservations.some((row) => value.view === "upcoming"
    ? row.status !== "confirmed" || Date.parse(row.end_time) <= Date.parse(value.server_now)
    : row.status !== "cancelled" && Date.parse(row.end_time) > Date.parse(value.server_now));
  if (new Set(value.reservations.map((row) => row.id)).size !== value.reservations.length || expected !== value.reservations.length || wrongView)
    ctx.addIssue({ code: "custom", message: "Invalid personal feed" });
});
export const reserveInputSchema = z.strictObject({ computer_id: z.uuid(), start_time: timestamp,
  duration_hours: z.union([z.literal(1), z.literal(2)]) });
export const cancelInputSchema = z.strictObject({ booking_id: z.uuid(), reason: z.string().max(1000).optional() });
export const bookingOutcomeSchema = z.enum(["unauthorized", "invalid_time", "outside_booking_window", "invalid_duration", "outside_operating_hours",
  "no_operating_hours", "unavailable", "maintenance", "booking_conflict", "user_overlap", "usage_limit"]);
export const cancellationOutcomeSchema = z.enum(["unauthorized", "not_found", "already_cancelled", "reservation_ended", "invalid_reason"]);
const success = z.strictObject({ outcome: z.literal("success"), booking_id: z.uuid() });
export const bookingResultSchema = z.union([success, z.strictObject({ outcome: bookingOutcomeSchema })]);
export const cancellationResultSchema = z.union([success, z.strictObject({ outcome: cancellationOutcomeSchema })]);
export type BookingContext = z.infer<typeof contextSchema>;
export type PersonalFeed = z.infer<typeof reservationsSchema>;
export type PersonalReservation = z.infer<typeof reservationSchema>;
export type ReserveInput = z.infer<typeof reserveInputSchema>;
export type CancelInput = z.infer<typeof cancelInputSchema>;
