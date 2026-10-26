import { describe, expect, it } from "vitest";
import { dateLabel, reservationTime, seoulDate } from "@/lib/bookings/time";

describe("booking date presentation", () => {
  it("formats Seoul dates and reservations that cross midnight", () => {
    expect(seoulDate("2026-10-25T15:00:00Z")).toBe("2026-10-26");
    expect(dateLabel("2026-10-26")).toBe("Mon, 26 Oct 2026");
    expect(reservationTime("2026-10-25T14:00:00Z", "2026-10-25T15:00:00Z"))
      .toBe("Sun, 25 Oct 2026, 23:00–Mon, 26 Oct 2026, 00:00 KST");
  });
  it.each(["", "invalid", "10000-01-01", "2026-02-30", "2026-13-01"])("does not crash or normalize invalid date %j", (value) => {
    expect(dateLabel(value)).toBe("Date unavailable");
  });
  it("does not invent dates/times for invalid reservation timestamps", () => {
    expect(reservationTime("invalid", "2026-10-26T01:00:00Z")).toBe("Reservation time unavailable");
    expect(reservationTime("2026-10-26T01:00:00Z", "invalid")).toBe("Reservation time unavailable");
  });
});
