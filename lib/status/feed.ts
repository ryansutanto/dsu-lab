import { PUBLIC_STATUS_POLL_INTERVAL_MS } from "@/lib/constants/reservations";

export type FeedState = "loading" | "ready" | "error" | "paused";
export type FeedMode = "loading" | "live" | "waiting" | "stale" | "error" | "paused";

export function getFeedPresentation(state: FeedState, updatedAt: number | null | undefined, now: number | null) {
  const hasTimestamp = typeof updatedAt === "number" && Number.isFinite(updatedAt) && updatedAt > 0
    && Number.isFinite(new Date(updatedAt).getTime());
  if (state === "error") return { mode: "error" as const, label: "Connection lost", hasTimestamp };
  if (state === "paused") return { mode: "paused" as const, label: "Updates paused", hasTimestamp };
  if (!hasTimestamp) return {
    mode: state === "loading" ? "loading" as const : "waiting" as const,
    label: state === "loading" ? "Loading status" : "Waiting for updates", hasTimestamp,
  };
  // The first SSR/client render uses a stable absolute time. Do not claim live
  // freshness until the mounted clock can evaluate the timestamp.
  if (now === null) return { mode: "waiting" as const, label: "Status received", hasTimestamp };
  if (now - updatedAt >= PUBLIC_STATUS_POLL_INTERVAL_MS) {
    return { mode: "stale" as const, label: "Update delayed", hasTimestamp };
  }
  return state === "loading"
    ? { mode: "loading" as const, label: "Updating status", hasTimestamp }
    : { mode: "live" as const, label: "Live", hasTimestamp };
}
