import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { studentRequest } from "@/lib/bookings/api";
import { createAuthRouteClient } from "@/lib/supabase/route";
import { readAuthContext } from "@/lib/auth/session";
import { privateAuthResponse } from "@/lib/auth/http";
import { bookingContextFixture, personalFeedFixture, studentId } from "./fixtures/student";

vi.mock("@/lib/supabase/route");
vi.mock("@/lib/auth/session");
const abortSignal = vi.fn();
const rpc = vi.fn(() => ({ abortSignal }));
const from = vi.fn();
const applyCookies = vi.fn(privateAuthResponse);
const supabase = { rpc, from };
const booking = { computer_id: bookingContextFixture().workstations[0].computer_id, start_time: "2026-10-25T00:00:00Z", duration_hours: 1 };
function request(kind = "availability", body?: unknown, account = studentId, origin = "https://app.test") {
  return new NextRequest(`https://app.test/api/student/${kind}`, { method: body ? "POST" : "GET",
    headers: { "X-LabPC-Account": account, origin, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
}
beforeEach(() => {
  vi.mocked(createAuthRouteClient).mockReturnValue({ supabase, applyCookies } as unknown as ReturnType<typeof createAuthRouteClient>);
  vi.mocked(readAuthContext).mockResolvedValue({ status: "authenticated", profile: { id: studentId, role: "student" }, supabase } as unknown as Awaited<ReturnType<typeof readAuthContext>>);
  abortSignal.mockResolvedValue({ data: bookingContextFixture(), error: null });
});
describe("protected student endpoints", () => {
  it.each([["unauthenticated", 401], ["ineligible", 403], ["unavailable", 503]] as const)("denies %s before reading any booking data", async (status, code) => {
    vi.mocked(readAuthContext).mockResolvedValue({ status });
    expect((await studentRequest("availability", request())).status).toBe(code);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("fences requests from a stale account screen without treating the header as identity", async () => {
    const response = await studentRequest("book", request("book", booking, "20000000-0000-4000-8000-000000000002"));
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ outcome: "session_changed" });
    expect(rpc).not.toHaveBeenCalled();
  });
  it("preserves private cookies/headers and uses only the safe context RPC", async () => {
    const response = await studentRequest("availability", request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(bookingContextFixture());
    expect(rpc).toHaveBeenCalledWith("get_student_booking_context", { p_date: null, p_duration_hours: 1 });
    expect(from).not.toHaveBeenCalled();
    expect(applyCookies).toHaveBeenCalled();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("rejects private columns, mismatched actors and malformed slot inventories", async () => {
    for (const data of [{ ...bookingContextFixture(), email: "other@example.test" },
      bookingContextFixture("20000000-0000-4000-8000-000000000002"),
      { ...bookingContextFixture(), slots: [] }]) {
      abortSignal.mockResolvedValue({ data, error: null });
      const response = await studentRequest("availability", request());
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ outcome: "unavailable" });
    }
  });
  it("denies cross-origin writes and caller-supplied actor/role fields", async () => {
    expect((await studentRequest("book", request("book", booking, studentId, "https://evil.test"))).status).toBe(403);
    expect((await studentRequest("book", request("book", { ...booking, user_id: studentId, role: "admin" }))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("creates bookings through the authoritative RPC without forwarding caller identity", async () => {
    const result = { outcome: "success", booking_id: personalFeedFixture().reservations[0].id };
    abortSignal.mockResolvedValue({ data: result, error: null });
    const response = await studentRequest("book", request("book", booking));
    expect(await response.json()).toEqual(result);
    expect(rpc).toHaveBeenCalledWith("reserve_pc", { p_computer_id: booking.computer_id, p_start_time: booking.start_time, p_duration_hours: 1 });
  });
  it("returns a domain conflict but never claims success for an invalid or lost result", async () => {
    abortSignal.mockResolvedValue({ data: { outcome: "booking_conflict" }, error: null });
    const conflict = await studentRequest("book", request("book", booking));
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({ outcome: "booking_conflict" });
    for (const result of [{ data: { outcome: "success" }, error: null }, { data: null, error: { message: "private SQL fixture" } }]) {
      abortSignal.mockResolvedValue(result);
      const response = await studentRequest("book", request("book", booking));
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ outcome: "mutation_uncertain" });
    }
  });
  it("reads only the personal feed and cancels only through cancel_booking", async () => {
    abortSignal.mockResolvedValue({ data: personalFeedFixture(), error: null });
    expect((await studentRequest("reservations", request("reservations"))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("get_my_reservations", { p_view: "upcoming", p_page: 1 });
    const id = personalFeedFixture().reservations[0].id;
    abortSignal.mockResolvedValue({ data: { outcome: "success", booking_id: id }, error: null });
    expect((await studentRequest("cancel", request("cancel", { booking_id: id, reason: "Changed plans" }))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("cancel_booking", { p_booking_id: id, p_reason: "Changed plans" });
    abortSignal.mockResolvedValue({ data: { outcome: "success", booking_id: "40000000-0000-4000-8000-000000000002" }, error: null });
    expect((await studentRequest("cancel", request("cancel", { booking_id: id }))).status).toBe(503);
  });
  it("returns access denied when private reads reject a session after the initial identity check", async () => {
    abortSignal.mockResolvedValue({ data: { outcome: "unauthorized" }, error: null });
    for (const kind of ["availability", "reservations"] as const) {
      const response = await studentRequest(kind, request(kind));
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ outcome: "access_denied" });
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  });
});
