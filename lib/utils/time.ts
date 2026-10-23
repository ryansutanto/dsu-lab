import { SYSTEM_TIME_ZONE } from "@/lib/constants/reservations";

const seoulTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: SYSTEM_TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false,
});

export function formatSeoulTime(value: string | number): string | null {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? seoulTime.format(date) : null;
}

export function formatUpdateAge(updatedAt: number, now: number): string {
  const seconds = Math.floor(Math.max(0, now - updatedAt) / 1000);
  if (seconds < 5) return "Updated just now";
  if (seconds < 60) return `Updated ${seconds}s ago`;
  if (seconds < 3600) return `Updated ${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `Updated ${Math.floor(seconds / 3600)}h ago`;
  return `Updated ${Math.floor(seconds / 86400)}d ago`;
}
