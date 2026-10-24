import { afterEach, describe, expect, it, vi } from "vitest";
import { bookingContextOptions, reservationsOptions, reservePC, cancelReservation, refreshBookingQueries } from "@/lib/queries/student";
import { contextSchema, reservationsSchema } from "@/lib/bookings/validation";
import { makeQueryClient } from "@/lib/queries/client";
import { queryKeys } from "@/lib/queries/keys";
import { bookingContextFixture, personalFeedFixture, studentId } from "./fixtures/student";

afterEach(() => vi.unstubAllGlobals());
describe("student transport, privacy and caching", () => {
  it("keys every private selection by account/date/duration and polls without automatic retries", () => {
    const context = bookingContextOptions(studentId, "2026-10-25", 2);
    expect(context.queryKey).toEqual(["private", studentId, "booking-context", "2026-10-25", 2]);
    expect(context.refetchInterval).toBe(30_000);
    expect(context.refetchIntervalInBackground).toBe(true);
    expect(context.retry).toBe(false);
    expect(reservationsOptions(studentId, "history", 2).queryKey).toEqual(["private", studentId, "bookings", "history", 2]);
  });
  it("rejects inconsistent slots, private columns and contradictory cancellation states", () => {
    expect(contextSchema.safeParse(bookingContextFixture()).success).toBe(true);
    const bad = bookingContextFixture();
    bad.slots[1] = bad.slots[0];
    expect(contextSchema.safeParse(bad).success).toBe(false);
    expect(contextSchema.safeParse({ ...bookingContextFixture(), user_email: "private@example.test" }).success).toBe(false);
    const feed = personalFeedFixture();
    feed.reservations[0].status = "cancelled";
    expect(reservationsSchema.safeParse(feed).success).toBe(false);
  });
  it("sends a session-bound account fence and validates mutations before accepting success", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ outcome: "success", booking_id: personalFeedFixture().reservations[0].id }));
    vi.stubGlobal("fetch", fetch);
    const input = { computer_id: bookingContextFixture().workstations[0].computer_id, start_time: "2026-10-25T00:00:00Z", duration_hours: 1 as const };
    await reservePC(studentId, input);
    expect(fetch).toHaveBeenCalledWith("/api/student/book", expect.objectContaining({ credentials: "same-origin", cache: "no-store",
      headers: { "X-LabPC-Account": studentId, "Content-Type": "application/json" } }));
    fetch.mockResolvedValue(Response.json({ outcome: "success" }));
    await expect(reservePC(studentId, input)).rejects.toMatchObject({ code: "mutation_uncertain" });
    fetch.mockResolvedValue(Response.json({ outcome: "booking_conflict" }, { status: 409 }));
    await expect(reservePC(studentId, input)).rejects.toThrow("This PC was just reserved by another student");
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("keeps network diagnostics out of failed cancellation results", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("private fixture network error")));
    await expect(cancelReservation(studentId, { booking_id: personalFeedFixture().reservations[0].id })).rejects.toMatchObject({ code: "mutation_uncertain" });
  });
  it("invalidates this account and public status without clearing another account", async () => {
    const client = makeQueryClient();
    const own = queryKeys.private.bookings(studentId);
    const other = queryKeys.private.bookings("another-account");
    client.setQueryData(own, []); client.setQueryData(other, []); client.setQueryData(queryKeys.publicStatus, []);
    await refreshBookingQueries(client, studentId);
    expect(client.getQueryState(own)?.isInvalidated).toBe(true);
    expect(client.getQueryState(queryKeys.publicStatus)?.isInvalidated).toBe(true);
    expect(client.getQueryState(other)?.isInvalidated).toBe(false);
    client.clear();
  });
});
