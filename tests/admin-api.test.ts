import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { adminRequest } from "@/lib/admin/api";
import { createAuthRouteClient } from "@/lib/supabase/route";
import { readAuthContext } from "@/lib/auth/session";
import { privateAuthResponse } from "@/lib/auth/http";
import { defaultLedgerFilters } from "@/lib/admin/validation";
import { adminId, adminInventoryFixture, adminLedgerFixture } from "./fixtures/admin";

vi.mock("@/lib/supabase/route");
vi.mock("@/lib/auth/session");
const abortSignal = vi.fn();
const rpc = vi.fn(() => ({ abortSignal }));
const from = vi.fn();
const applyCookies = vi.fn(privateAuthResponse);
const supabase = { rpc, from };
function request(kind = "inventory", body?: unknown, account = adminId, origin = "https://app.test", search = "") {
  return new NextRequest(`https://app.test/api/admin/${kind}${search}`, { method: body ? "POST" : "GET",
    headers: { "X-LabPC-Account": account, origin, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
beforeEach(() => {
  vi.mocked(createAuthRouteClient).mockReturnValue({ supabase, applyCookies } as unknown as ReturnType<typeof createAuthRouteClient>);
  vi.mocked(readAuthContext).mockResolvedValue({ status: "authenticated", profile: { id: adminId, role: "admin" }, supabase } as unknown as Awaited<ReturnType<typeof readAuthContext>>);
  abortSignal.mockResolvedValue({ data: adminInventoryFixture(), error: null });
});
describe("admin endpoint authorization and outcome handling", () => {
  it.each([["unauthenticated", 401], ["ineligible", 403], ["unavailable", 503]] as const)("fails closed for %s", async (status, code) => {
    vi.mocked(readAuthContext).mockResolvedValue({ status });
    expect((await adminRequest("inventory", request())).status).toBe(code);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("denies every student read/write even with a matching account fence and admin-looking metadata", async () => {
    vi.mocked(readAuthContext).mockResolvedValue({ status: "authenticated", profile: { id: adminId, role: "student" }, user_metadata: { role: "admin" } } as unknown as Awaited<ReturnType<typeof readAuthContext>>);
    for (const kind of ["inventory", "ledger", "conflicts", "maintenance", "cancel"] as const) {
      expect((await adminRequest(kind, request(kind, ["ledger", "maintenance", "cancel"].includes(kind) ? {} : undefined))).status).toBe(403);
    }
    expect(rpc).not.toHaveBeenCalled();
  });
  it("uses the inventory RPC and preserves private cookies/cache headers", async () => {
    const response = await adminRequest("inventory", request());
    expect(await response.json()).toEqual(adminInventoryFixture());
    expect(rpc).toHaveBeenCalledWith("get_admin_inventory");
    expect(from).not.toHaveBeenCalled();
    expect(applyCookies).toHaveBeenCalled();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("rejects stale account actors, cross-origin writes and body role/actor overrides", async () => {
    const body = { computer_id: adminInventoryFixture().computers[0].id, maintenance: true };
    expect((await adminRequest("maintenance", request("maintenance", body, "20000000-0000-4000-8000-000000000001"))).status).toBe(409);
    expect((await adminRequest("maintenance", request("maintenance", body, adminId, "https://evil.test"))).status).toBe(403);
    expect((await adminRequest("maintenance", request("maintenance", { ...body, role: "admin", actor_id: adminId }))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("filters the ledger through a bound read RPC and validates filter/page identity", async () => {
    abortSignal.mockResolvedValue({ data: adminLedgerFixture(), error: null });
    const response = await adminRequest("ledger", request("ledger", { filters: defaultLedgerFilters, page: 1 }));
    expect(await response.json()).toEqual(adminLedgerFixture());
    expect(rpc).toHaveBeenCalledWith("get_admin_reservation_ledger", { p_email: "", p_lab_id: null, p_computer_id: null, p_date_from: null, p_date_to: null, p_status: "all", p_page: 1 });
    abortSignal.mockResolvedValue({ data: { ...adminLedgerFixture(), filters: { ...defaultLedgerFilters, email: "someone-else" } }, error: null });
    expect((await adminRequest("ledger", request("ledger", { filters: defaultLedgerFilters, page: 1 }))).status).toBe(503);
  });
  it("uses the conflict read and the atomic maintenance write without cancelling bookings", async () => {
    const pc = adminInventoryFixture().computers[0].id;
    const row = adminLedgerFixture().rows[0];
    const conflicts = [{ booking_id: row.id, user_email_snapshot: row.user_email_snapshot, start_time: row.start_time, end_time: row.end_time }];
    abortSignal.mockResolvedValue({ data: conflicts, error: null });
    const response = await adminRequest("conflicts", request("conflicts", undefined, adminId, "https://app.test", `?computer_id=${pc}`));
    expect((await response.json()).conflicts).toEqual(conflicts);
    expect(rpc).toHaveBeenCalledWith("get_maintenance_conflicts", { p_computer_id: pc });
    rpc.mockClear();
    abortSignal.mockResolvedValue({ data: { outcome: "maintenance_conflict", affected_reservations: 2 }, error: null });
    const rejected = await adminRequest("maintenance", request("maintenance", { computer_id: pc, maintenance: true }));
    expect(rejected.status).toBe(409);
    expect(await rejected.json()).toEqual({ outcome: "maintenance_conflict", affected_reservations: 2 });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("set_computer_maintenance", { p_computer_id: pc, p_maintenance: true });
  });
  it("force-cancels only through the audit-preserving RPC, never forwarding actor IDs", async () => {
    const id = adminLedgerFixture().rows[0].id;
    abortSignal.mockResolvedValue({ data: { outcome: "success", booking_id: id }, error: null });
    expect((await adminRequest("cancel", request("cancel", { booking_id: id, reason: "Lab repair" }))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("admin_cancel_booking", { p_booking_id: id, p_reason: "Lab repair" });
    abortSignal.mockResolvedValue({ data: { outcome: "success", booking_id: "40000000-0000-4000-8000-000000000002" }, error: null });
    expect((await adminRequest("cancel", request("cancel", { booking_id: id }))).status).toBe(503);
  });
  it("rejects malformed payloads and maps revoked SQL membership without returning diagnostics", async () => {
    for (const data of [{ ...adminInventoryFixture(), users: ["private fixture"] }, { ...adminInventoryFixture(), account_id: "20000000-0000-4000-8000-000000000001" }]) {
      abortSignal.mockResolvedValue({ data, error: null });
      expect(await (await adminRequest("inventory", request())).json()).toEqual({ outcome: "unavailable" });
    }
    abortSignal.mockResolvedValue({ data: { outcome: "unauthorized" }, error: null });
    expect((await adminRequest("inventory", request())).status).toBe(403);
    abortSignal.mockResolvedValue({ data: null, error: { code: "42501", message: "private SQL diagnostic" } });
    expect(await (await adminRequest("inventory", request())).json()).toEqual({ outcome: "access_denied" });
    abortSignal.mockResolvedValue({ data: null, error: { message: "private transport diagnostic" } });
    expect(await (await adminRequest("maintenance", request("maintenance", { computer_id: adminInventoryFixture().computers[0].id, maintenance: true }))).json())
      .toEqual({ outcome: "mutation_uncertain" });
  });
});
