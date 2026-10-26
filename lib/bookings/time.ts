import { formatSeoulTime } from "@/lib/utils/time";

const seoulDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" });
const longDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", weekday: "short", day: "numeric", month: "short", year: "numeric" });

export function seoulDate(value: string | number) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = seoulDay.formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}
export function dateLabel(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Date unavailable";
  const date = new Date(`${value}T12:00:00+09:00`);
  // Date inputs can temporarily contain out-of-range years; JavaScript also
  // silently normalizes nonexistent days such as February 30. Render neither.
  if (!Number.isFinite(date.getTime()) || seoulDate(date.getTime()) !== value) return "Date unavailable";
  return longDate.format(date);
}
export function reservationTime(start: string, end: string) {
  const day = seoulDate(start);
  const endDay = seoulDate(end);
  const fromTime = formatSeoulTime(start);
  const untilTime = formatSeoulTime(end);
  if (!day || !endDay || !fromTime || !untilTime || dateLabel(day) === "Date unavailable" || dateLabel(endDay) === "Date unavailable") {
    return "Reservation time unavailable";
  }
  const until = endDay !== day ? `${dateLabel(endDay)}, ` : "";
  return `${dateLabel(day)}, ${fromTime}–${until}${untilTime} KST`;
}
