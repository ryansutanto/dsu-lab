import type { PublicPCStatus, PublicWorkstation } from "@/types/domain";

// Isolated test data only: no production/demo data source imports this module.
export function publicStatusFixture(): PublicWorkstation[] {
  const statuses: PublicPCStatus[] = ["available", "occupied", "ending_soon", "maintenance"];
  return Array.from({ length: 16 }, (_, index) => {
    const lab = Math.floor(index / 4);
    const status = statuses[index % 4];
    return {
      computer_id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      lab_id: `10000000-0000-4000-8000-${String(lab + 1).padStart(12, "0")}`,
      lab_name: `Lab ${String.fromCharCode(65 + lab)}`,
      pc_number: index % 4 + 1, effective_status: status,
      occupied_until: status === "occupied" || status === "ending_soon" ? "2026-10-24T08:00:00Z" : null,
    };
  });
}
