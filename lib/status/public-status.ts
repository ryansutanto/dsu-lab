import type { PublicWorkstation } from "@/types/domain";
import type { FeedState } from "./feed";
import { statusPresentation } from "./presentation";
import { formatSeoulTime } from "@/lib/utils/time";

export type LabStatus = {
  id: string; name: string; workstations: PublicWorkstation[]; available: number;
};

export function summarizePublicStatus(rows: readonly PublicWorkstation[]) {
  return {
    total: rows.length,
    available: rows.filter((row) => row.effective_status === "available").length,
    occupied: rows.filter((row) => row.effective_status === "occupied" || row.effective_status === "ending_soon").length,
    maintenance: rows.filter((row) => row.effective_status === "maintenance").length,
  };
}

export function groupPublicLabs(rows: readonly PublicWorkstation[]): LabStatus[] {
  const labs = new Map<string, LabStatus>();
  for (const row of rows) {
    const lab = labs.get(row.lab_id) ?? { id: row.lab_id, name: row.lab_name, workstations: [], available: 0 };
    lab.workstations.push(row);
    if (row.effective_status === "available") lab.available++;
    labs.set(row.lab_id, lab);
  }
  return [...labs.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
    .map((lab) => ({ ...lab, workstations: lab.workstations.sort((a, b) => a.pc_number - b.pc_number) }));
}

export type PublicStatusSnapshot = {
  data: readonly PublicWorkstation[] | undefined;
  state: FeedState;
};

function capacitySentence(rows: readonly PublicWorkstation[]) {
  const { available, total } = summarizePublicStatus(rows);
  return `${available} of ${total} PCs are available.`;
}

export function publicStatusAnnouncement(previous: PublicStatusSnapshot, current: PublicStatusSnapshot): string | null {
  if (current.state === "error" && previous.state !== "error") {
    return current.data ? "Live updates are unavailable. Showing the last received status." : "Live availability could not be loaded. Please try again.";
  }
  if (current.state === "paused" && previous.state !== "paused") return "Live updates are paused. Displayed status may be out of date.";
  if (!current.data) return null;
  if (!previous.data) return current.data.length
    ? `Lab availability loaded. ${capacitySentence(current.data)}` : "No labs are available right now.";
  if (!current.data.length && previous.data.length) return "No labs are currently listed.";

  const previousRows = new Map(previous.data.map((row) => [row.computer_id, row]));
  const currentRows = new Map(current.data.map((row) => [row.computer_id, row]));
  const changes: string[] = [];
  for (const row of current.data) {
    const before = previousRows.get(row.computer_id);
    if (before && before.effective_status === row.effective_status && before.occupied_until === row.occupied_until) continue;
    const label = `${row.lab_name}, PC-${String(row.pc_number).padStart(2, "0")}`;
    const time = row.occupied_until ? formatSeoulTime(row.occupied_until) : null;
    changes.push(`${label} is now ${statusPresentation[row.effective_status].label.toLowerCase()}${time ? ` until ${time} KST` : ""}.`);
  }
  for (const row of previous.data) {
    if (!currentRows.has(row.computer_id)) changes.push(`${row.lab_name}, PC-${String(row.pc_number).padStart(2, "0")} is no longer listed.`);
  }
  const recovery = current.state === "ready" && ["error", "paused"].includes(previous.state);
  if (!changes.length) return recovery ? `Live updates restored. ${capacitySentence(current.data)}` : null;
  const message = changes.length <= 2 ? changes.join(" ") : "";
  return message && message.length <= 240
    ? message : `${changes.length} workstation updates. ${capacitySentence(current.data)}`;
}
