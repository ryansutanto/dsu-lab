import { describe, expect, it } from "vitest";
import { publicStatusSchema } from "@/lib/validation/public-status";
import { groupPublicLabs, publicStatusAnnouncement, summarizePublicStatus } from "@/lib/status/public-status";
import { publicStatusFixture } from "./fixtures/public-status";

describe("sanitized public transport validation", () => {
  it("accepts the complete inventory, partial active inventory and an empty list", () => {
    expect(publicStatusSchema.safeParse(publicStatusFixture()).success).toBe(true);
    expect(publicStatusSchema.safeParse(publicStatusFixture().slice(0, 2)).success).toBe(true);
    expect(publicStatusSchema.safeParse([]).success).toBe(true);
  });
  it.each(["user_id", "email", "full_name", "booking_id", "cancelled_by"])("rejects unexpected private column %s", (column) => {
    const rows = publicStatusFixture();
    expect(publicStatusSchema.safeParse([{ ...rows[0], [column]: "private-test-fixture" }]).success).toBe(false);
  });
  it("rejects personalized and unknown public states", () => {
    const row = publicStatusFixture()[0];
    for (const effective_status of ["your_reservation", "active", "unknown"]) {
      expect(publicStatusSchema.safeParse([{ ...row, effective_status }]).success).toBe(false);
    }
  });
  it("rejects contradictory times, malformed timestamps and invalid PC numbers", () => {
    const [available, occupied] = publicStatusFixture();
    for (const row of [
      { ...available, occupied_until: "2026-10-24T08:00:00Z" },
      { ...occupied, occupied_until: null },
      { ...occupied, occupied_until: "not a timestamp" },
      { ...available, pc_number: 5 },
      { ...available, computer_id: "invalid" },
    ]) expect(publicStatusSchema.safeParse([row]).success).toBe(false);
  });
  it("rejects duplicate computers/slots, conflicting lab names and excess inventory", () => {
    const rows = publicStatusFixture();
    expect(publicStatusSchema.safeParse([rows[0], rows[0]]).success).toBe(false);
    expect(publicStatusSchema.safeParse([rows[0], { ...rows[1], pc_number: 1 }]).success).toBe(false);
    expect(publicStatusSchema.safeParse([rows[0], { ...rows[1], lab_name: "Conflicting name" }]).success).toBe(false);
    expect(publicStatusSchema.safeParse([...rows, rows[0]]).success).toBe(false);
  });
});

describe("capacity and lab grouping", () => {
  it("counts ending-soon reservations as occupied and maintenance in total capacity", () => {
    expect(summarizePublicStatus(publicStatusFixture())).toEqual({ total: 16, available: 4, occupied: 8, maintenance: 4 });
    expect(summarizePublicStatus([])).toEqual({ total: 0, available: 0, occupied: 0, maintenance: 0 });
  });
  it("sorts labs and PCs without changing query-cache data", () => {
    const rows = publicStatusFixture().reverse();
    const original = JSON.stringify(rows);
    const labs = groupPublicLabs(rows);
    expect(labs.map((lab) => lab.name)).toEqual(["Lab A", "Lab B", "Lab C", "Lab D"]);
    expect(labs[0].workstations.map((row) => row.pc_number)).toEqual([1, 2, 3, 4]);
    expect(labs.map((lab) => lab.available)).toEqual([1, 1, 1, 1]);
    expect(JSON.stringify(rows)).toBe(original);
  });
});

describe("concise public live announcements", () => {
  const rows = publicStatusFixture();
  it("summarizes first load rather than announcing the entire grid", () => {
    expect(publicStatusAnnouncement({ data: undefined, state: "loading" }, { data: rows, state: "ready" }))
      .toBe("Lab availability loaded. 4 of 16 PCs are available.");
  });
  it("does not repeat unchanged polls or data reordering", () => {
    expect(publicStatusAnnouncement({ data: rows, state: "ready" }, { data: publicStatusFixture(), state: "ready" })).toBeNull();
    expect(publicStatusAnnouncement({ data: rows, state: "ready" }, { data: [...rows].reverse(), state: "ready" })).toBeNull();
  });
  it("announces state and end-time changes using Seoul time", () => {
    const changed = publicStatusFixture();
    changed[0] = { ...changed[0], effective_status: "occupied", occupied_until: "2026-10-24T09:00:00Z" };
    expect(publicStatusAnnouncement({ data: rows, state: "ready" }, { data: changed, state: "ready" }))
      .toBe("Lab A, PC-01 is now occupied until 18:00 KST.");
    const later = publicStatusFixture();
    later[1].occupied_until = "2026-10-24T09:00:00Z";
    expect(publicStatusAnnouncement({ data: rows, state: "ready" }, { data: later, state: "ready" }))
      .toContain("Lab A, PC-02 is now occupied until 18:00 KST.");
  });
  it("batches many changes and handles removed/empty inventory", () => {
    const changed = publicStatusFixture();
    for (const index of [0, 4, 8]) changed[index] = { ...changed[index], effective_status: "maintenance" };
    expect(publicStatusAnnouncement({ data: rows, state: "ready" }, { data: changed, state: "ready" }))
      .toBe("3 workstation updates. 1 of 16 PCs are available.");
    expect(publicStatusAnnouncement({ data: rows, state: "ready" }, { data: rows.slice(1), state: "ready" }))
      .toBe("Lab A, PC-01 is no longer listed.");
    expect(publicStatusAnnouncement({ data: rows, state: "ready" }, { data: [], state: "ready" }))
      .toBe("No labs are currently listed.");
  });
  it("announces outages and recovery once even if the data did not change", () => {
    expect(publicStatusAnnouncement({ data: rows, state: "ready" }, { data: rows, state: "error" }))
      .toContain("Showing the last received status");
    expect(publicStatusAnnouncement({ data: rows, state: "error" }, { data: rows, state: "error" })).toBeNull();
    expect(publicStatusAnnouncement({ data: rows, state: "error" }, { data: rows, state: "ready" }))
      .toBe("Live updates restored. 4 of 16 PCs are available.");
    expect(publicStatusAnnouncement({ data: rows, state: "ready" }, { data: rows, state: "paused" }))
      .toContain("paused");
  });
});
