import type { AdminInventory, AdminLedger } from "@/lib/admin/validation";
import { defaultLedgerFilters } from "@/lib/admin/validation";
import { publicStatusFixture } from "./public-status";
export const adminId = "20000000-0000-4000-8000-000000000003";
export function adminInventoryFixture(): AdminInventory {
  const pcs = publicStatusFixture();
  return { outcome: "success", account_id: adminId, server_now: "2026-10-25T01:00:00Z",
    labs: [0, 4, 8, 12].map((index) => ({ id: pcs[index].lab_id, name: pcs[index].lab_name, is_active: true })),
    computers: pcs.map((pc) => ({ id: pc.computer_id, lab_id: pc.lab_id, pc_number: pc.pc_number,
      operational_status: pc.effective_status === "maintenance" ? "maintenance" : "active", is_active: true })) };
}
export function adminLedgerFixture(): AdminLedger {
  const inventory = adminInventoryFixture();
  return { outcome: "success", account_id: adminId, server_now: inventory.server_now, filters: { ...defaultLedgerFilters },
    page: 1, page_size: 10, total: 1, rows: [{ id: "40000000-0000-4000-8000-000000000001", user_email_snapshot: "student@students.example.test", account_deleted: false,
      computer_id: inventory.computers[0].id, lab_id: inventory.labs[0].id, lab_name: "Lab A", pc_number: 1,
      start_time: "2026-10-26T01:00:00Z", end_time: "2026-10-26T02:00:00Z", status: "confirmed",
      cancelled_at: null, cancelled_by: null, cancelled_by_email: null, cancellation_reason: null,
      created_at: "2026-10-25T00:00:00Z", updated_at: "2026-10-25T00:00:00Z" }] };
}
