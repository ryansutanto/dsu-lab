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
  const date = new Date(`${value}T12:00:00+09:00`);
  return longDate.format(date);
}
export function reservationTime(start: string, end: string) {
  const day = seoulDate(start);
  const until = seoulDate(end) !== day ? `${dateLabel(seoulDate(end))}, ` : "";
  return `${dateLabel(day)}, ${formatSeoulTime(start)}–${until}${formatSeoulTime(end)} KST`;
}
