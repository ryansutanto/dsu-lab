import { z } from "zod";

// Fail closed on unknown columns, including accidentally returned booking or
// student identity. This is a public transport contract, not a column filter.
const workstationSchema = z.strictObject({
  computer_id: z.uuid(),
  lab_id: z.uuid(),
  lab_name: z.string().trim().min(1),
  pc_number: z.number().int().min(1).max(4),
  effective_status: z.enum(["available", "occupied", "ending_soon", "maintenance"]),
  occupied_until: z.iso.datetime({ offset: true }).nullable(),
}).superRefine((row, context) => {
  const occupied = row.effective_status === "occupied" || row.effective_status === "ending_soon";
  if (occupied !== (row.occupied_until !== null)) {
    context.addIssue({ code: "custom", message: "Inconsistent public reservation state" });
  }
});

export const publicStatusSchema = z.array(workstationSchema).max(16).superRefine((rows, context) => {
  const computers = new Set<string>();
  const slots = new Set<string>();
  const labs = new Map<string, string>();
  for (const row of rows) {
    const slot = `${row.lab_id}:${row.pc_number}`;
    if (computers.has(row.computer_id) || slots.has(slot) ||
        (labs.has(row.lab_id) && labs.get(row.lab_id) !== row.lab_name)) {
      context.addIssue({ code: "custom", message: "Inconsistent public inventory" });
    }
    computers.add(row.computer_id);
    slots.add(slot);
    labs.set(row.lab_id, row.lab_name);
  }
  if (labs.size > 4) context.addIssue({ code: "custom", message: "Unexpected public inventory size" });
});
