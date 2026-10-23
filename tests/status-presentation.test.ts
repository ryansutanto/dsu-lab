import { describe, expect, it } from "vitest";
import { getPCDisplayStatus } from "@/lib/status/presentation";
import { getFeedPresentation } from "@/lib/status/feed";
import { formatSeoulTime, formatUpdateAge } from "@/lib/utils/time";
import type { PublicPCStatus } from "@/types/domain";

describe("workstation ownership presentation", () => {
  it.each(["available", "occupied", "ending_soon", "maintenance"] as PublicPCStatus[])(
    "keeps guest %s sanitized", (status) => {
      expect(getPCDisplayStatus(status)).toBe(status);
      expect(getPCDisplayStatus(status, { kind: "guest" })).toBe(status);
      expect(getPCDisplayStatus(status, { kind: "authenticated", ownsCurrentReservation: false })).toBe(status);
    },
  );
  it("only overlays a current authenticated reservation", () => {
    const viewer = { kind: "authenticated" as const, ownsCurrentReservation: true };
    expect(getPCDisplayStatus("occupied", viewer)).toBe("your_reservation");
    expect(getPCDisplayStatus("ending_soon", viewer)).toBe("your_reservation");
    expect(getPCDisplayStatus("maintenance", viewer)).toBe("maintenance");
    expect(getPCDisplayStatus("available", viewer)).toBe("available");
  });
});

describe("feed freshness", () => {
  const now = Date.parse("2026-10-23T08:00:00Z");
  it("does not claim live freshness without a valid timestamp and mounted clock", () => {
    for (const timestamp of [undefined, null, 0, NaN, Infinity, -1, 1e20]) {
      expect(getFeedPresentation("ready", timestamp, now).mode).toBe("waiting");
    }
    expect(getFeedPresentation("ready", now, null).mode).toBe("waiting");
    expect(getFeedPresentation("loading", null, now).mode).toBe("loading");
  });
  it("marks a missed 30-second update as delayed", () => {
    expect(getFeedPresentation("ready", now - 29_999, now).mode).toBe("live");
    expect(getFeedPresentation("ready", now - 30_000, now).mode).toBe("stale");
    expect(getFeedPresentation("loading", now - 31_000, now).mode).toBe("stale");
  });
  it("prioritizes explicit connection and paused states over age", () => {
    expect(getFeedPresentation("error", now, now).mode).toBe("error");
    expect(getFeedPresentation("paused", now - 60_000, now).mode).toBe("paused");
    expect(getFeedPresentation("loading", now, now).label).toBe("Updating status");
  });
});

describe("stable Seoul display time", () => {
  it("converts UTC and handles midnight without browser-local timezone assumptions", () => {
    expect(formatSeoulTime("2026-10-23T08:00:00Z")).toBe("17:00");
    expect(formatSeoulTime("2026-10-23T15:00:00Z")).toBe("00:00");
    expect(formatSeoulTime("invalid")).toBeNull();
  });
  it("formats bounded ages and tolerates forward clock skew", () => {
    expect(formatUpdateAge(20_000, 10_000)).toBe("Updated just now");
    expect(formatUpdateAge(0, 18_000)).toBe("Updated 18s ago");
    expect(formatUpdateAge(0, 90_000)).toBe("Updated 1m ago");
    expect(formatUpdateAge(0, 3_600_000)).toBe("Updated 1h ago");
    expect(formatUpdateAge(0, 86_400_000)).toBe("Updated 1d ago");
  });
});
