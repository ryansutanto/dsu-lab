import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultLedgerFilters, inventorySchema, ledgerFiltersSchema, ledgerSchema } from "@/lib/admin/validation";
import { adminInventoryOptions, ledgerOptions, maintenanceConflictsOptions, forceCancelBooking, setMaintenance, refreshAdminQueries } from "@/lib/queries/admin";
import { queryKeys } from "@/lib/queries/keys";
import { makeQueryClient } from "@/lib/queries/client";
import { adminId, adminInventoryFixture, adminLedgerFixture } from "./fixtures/admin";
afterEach(() => vi.unstubAllGlobals());
describe("admin privacy, filters and mutations", () => {
  it("normalizes literal email search and rejects invalid date ranges/extra fields", () => {
    expect(ledgerFiltersSchema.parse({ ...defaultLedgerFilters, email: " Student@EXAMPLE.TEST " }).email).toBe("student@example.test");
    expect(ledgerFiltersSchema.safeParse({ ...defaultLedgerFilters, email: "%_" }).success).toBe(true);
    expect(ledgerFiltersSchema.safeParse({ ...defaultLedgerFilters, date_from: "2026-10-26", date_to: "2026-10-25" }).success).toBe(false);
    expect(ledgerFiltersSchema.safeParse({ ...defaultLedgerFilters, role: "admin" }).success).toBe(false);
  });
  it("rejects invalid inventory and contradictory audit metadata", () => {
    const inventory = adminInventoryFixture();
    expect(inventorySchema.safeParse(inventory).success).toBe(true);
    inventory.computers[1].id = inventory.computers[0].id;
    expect(inventorySchema.safeParse(inventory).success).toBe(false);
    const ledger = adminLedgerFixture();
    ledger.rows[0].cancelled_by = adminId;
    expect(ledgerSchema.safeParse(ledger).success).toBe(false);
  });
  it("isolates admin cache by actor/filter/page and polls reads without mutation retries", () => {
    expect(adminInventoryOptions(adminId).queryKey).toEqual(["private", adminId, "admin", "inventory"]);
    const ledger = ledgerOptions(adminId, defaultLedgerFilters, 2);
    expect(ledger.queryKey).toEqual(["private", adminId, "admin", "ledger", defaultLedgerFilters, 2]);
    expect(ledger.refetchInterval).toBe(30_000);
    expect(ledger.retry).toBe(false);
    expect(maintenanceConflictsOptions(adminId, null).enabled).toBe(false);
  });
  it("accepts the same filters regardless of JavaScript property insertion order", async () => {
    const filters = { status: defaultLedgerFilters.status, date_to: null, date_from: null,
      computer_id: null, lab_id: null, email: "" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(adminLedgerFixture())));
    const client = makeQueryClient();
    try {
      await expect(client.fetchQuery(ledgerOptions(adminId, filters, 1))).resolves.toEqual(adminLedgerFixture());
    } finally { client.clear(); }
  });
  it("validates writes, preserves session fencing and treats missing acknowledgements as uncertain", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ outcome: "success" }));
    vi.stubGlobal("fetch", fetch);
    await setMaintenance(adminId, adminInventoryFixture().computers[0].id, true);
    expect(fetch).toHaveBeenCalledWith("/api/admin/maintenance", expect.objectContaining({ credentials: "same-origin", cache: "no-store",
      headers: { "X-LabPC-Account": adminId, "Content-Type": "application/json" } }));
    fetch.mockResolvedValue(Response.json({ outcome: "success" }));
    await expect(forceCancelBooking(adminId, adminLedgerFixture().rows[0].id, "Repair")).rejects.toMatchObject({ code: "mutation_uncertain" });
    fetch.mockRejectedValue(new Error("private fixture network failure"));
    await expect(setMaintenance(adminId, adminInventoryFixture().computers[0].id, false)).rejects.toMatchObject({ code: "mutation_uncertain" });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("refreshes the actor's admin/student queries and public status without invalidating other actors", async () => {
    const client = makeQueryClient();
    const inventory = adminInventoryOptions(adminId).queryKey;
    const own = queryKeys.private.bookings(adminId);
    const other = adminInventoryOptions("other-actor").queryKey;
    for (const key of [inventory, own, other, queryKeys.publicStatus]) client.setQueryData(key, []);
    await refreshAdminQueries(client, adminId);
    expect(client.getQueryState(inventory)?.isInvalidated).toBe(true);
    expect(client.getQueryState(own)?.isInvalidated).toBe(true);
    expect(client.getQueryState(queryKeys.publicStatus)?.isInvalidated).toBe(true);
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
    client.clear();
  });
});
