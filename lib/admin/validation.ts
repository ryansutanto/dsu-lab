import { z } from "zod";
const timestamp = z.iso.datetime({ offset: true });
export const ledgerFiltersSchema = z.strictObject({
  email: z.string().trim().toLowerCase().max(254), lab_id: z.uuid().nullable(), computer_id: z.uuid().nullable(),
  date_from: z.iso.date().nullable(), date_to: z.iso.date().nullable(), status: z.enum(["all", "confirmed", "cancelled"]),
}).refine((value) => !value.date_from || !value.date_to || value.date_from <= value.date_to, {
  message: "Choose a through date on or after the from date.", path: ["date_to"],
});
export type LedgerFilters = z.infer<typeof ledgerFiltersSchema>;
export function sameLedgerFilters(left: LedgerFilters, right: LedgerFilters) {
  return left.email === right.email && left.lab_id === right.lab_id && left.computer_id === right.computer_id &&
    left.date_from === right.date_from && left.date_to === right.date_to && left.status === right.status;
}
export const defaultLedgerFilters: LedgerFilters = { email: "", lab_id: null, computer_id: null, date_from: null, date_to: null, status: "all" };
export const ledgerInputSchema = z.strictObject({ filters: ledgerFiltersSchema, page: z.number().int().min(1).max(10000) });
export const inventorySchema = z.strictObject({
  outcome: z.literal("success"), account_id: z.uuid(), server_now: timestamp,
  labs: z.array(z.strictObject({ id: z.uuid(), name: z.string().min(1), is_active: z.boolean() })).max(4),
  computers: z.array(z.strictObject({ id: z.uuid(), lab_id: z.uuid(), pc_number: z.number().int().min(1).max(4),
    operational_status: z.enum(["active", "maintenance"]), is_active: z.boolean() })).max(16),
}).superRefine((value, ctx) => {
  const labs = new Set(value.labs.map((lab) => lab.id));
  const slots = new Set(value.computers.map((pc) => `${pc.lab_id}:${pc.pc_number}`));
  if (labs.size !== value.labs.length || slots.size !== value.computers.length || new Set(value.computers.map((pc) => pc.id)).size !== value.computers.length ||
      value.computers.some((pc) => !labs.has(pc.lab_id))) ctx.addIssue({ code: "custom", message: "Invalid admin inventory" });
});
export const ledgerRowSchema = z.strictObject({
  id: z.uuid(), user_email_snapshot: z.email(), account_deleted: z.boolean(), computer_id: z.uuid(), lab_id: z.uuid(),
  lab_name: z.string().min(1), pc_number: z.number().int().min(1).max(4), start_time: timestamp, end_time: timestamp,
  status: z.enum(["confirmed", "cancelled"]), cancelled_at: timestamp.nullable(), cancelled_by: z.uuid().nullable(),
  cancelled_by_email: z.email().nullable(), cancellation_reason: z.string().max(1000).nullable(), created_at: timestamp, updated_at: timestamp,
}).superRefine((value, ctx) => {
  if (Date.parse(value.end_time) <= Date.parse(value.start_time) || (value.status === "cancelled") !== (value.cancelled_at !== null) ||
      (value.status === "confirmed" && (value.cancelled_by || value.cancelled_by_email || value.cancellation_reason)) ||
      (!value.cancelled_by && value.cancelled_by_email)) ctx.addIssue({ code: "custom", message: "Invalid ledger audit state" });
});
export const ledgerSchema = z.strictObject({
  outcome: z.literal("success"), account_id: z.uuid(), server_now: timestamp, filters: ledgerFiltersSchema,
  page: z.number().int().min(1).max(10000), page_size: z.literal(10), total: z.number().int().min(0), rows: z.array(ledgerRowSchema).max(10),
}).superRefine((value, ctx) => {
  const expected = Math.max(0, Math.min(10, value.total - (value.page - 1) * 10));
  if (new Set(value.rows.map((row) => row.id)).size !== value.rows.length || expected !== value.rows.length)
    ctx.addIssue({ code: "custom", message: "Invalid ledger page" });
});
export const conflictRowSchema = z.strictObject({ booking_id: z.uuid(), user_email_snapshot: z.email(), start_time: timestamp, end_time: timestamp })
  .refine((value) => Date.parse(value.end_time) > Date.parse(value.start_time), "Invalid conflict time");
export const conflictRowsSchema = z.array(conflictRowSchema).superRefine((rows, ctx) => {
  if (new Set(rows.map((row) => row.booking_id)).size !== rows.length) ctx.addIssue({ code: "custom", message: "Duplicate conflict" });
});
export const conflictsSchema = z.strictObject({ outcome: z.literal("success"), account_id: z.uuid(), computer_id: z.uuid(), server_now: timestamp, conflicts: conflictRowsSchema });
export const maintenanceInputSchema = z.strictObject({ computer_id: z.uuid(), maintenance: z.boolean() });
export const adminCancelInputSchema = z.strictObject({ booking_id: z.uuid(), reason: z.string().max(1000).optional() });
export const maintenanceResultSchema = z.union([
  z.strictObject({ outcome: z.enum(["success", "unauthorized", "not_found", "invalid_state"]) }),
  z.strictObject({ outcome: z.literal("maintenance_conflict"), affected_reservations: z.number().int().min(1) }),
]);
export const adminCancelResultSchema = z.union([
  z.strictObject({ outcome: z.literal("success"), booking_id: z.uuid() }),
  z.strictObject({ outcome: z.enum(["unauthorized", "not_found", "already_cancelled", "invalid_reason"]) }),
]);
export type AdminInventory = z.infer<typeof inventorySchema>;
export type LedgerRow = z.infer<typeof ledgerRowSchema>;
export type AdminLedger = z.infer<typeof ledgerSchema>;
export type MaintenanceConflicts = z.infer<typeof conflictsSchema>;
export type AdminCancelTarget = { booking_id: string; user_email_snapshot: string; computer_id: string; lab_name: string; pc_number: number; start_time: string; end_time: string };
