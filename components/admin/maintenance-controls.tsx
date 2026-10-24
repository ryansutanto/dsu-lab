"use client";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/bookings/confirmation-dialog";
import { LiveStatusIndicator } from "@/components/status/live-status-indicator";
import { maintenanceConflictsOptions, refreshAdminQueries, setMaintenance } from "@/lib/queries/admin";
import type { AdminInventory, AdminCancelTarget } from "@/lib/admin/validation";
import { reservationTime } from "@/lib/bookings/time";
import { useAdminAccess, AdminAccessChanged } from "./use-admin-access";

export type AdminNotice = { kind: "success" | "error"; message: string };
export function MaintenanceControls({ accountId, inventory, unavailable, busy, onNotice, onCancel }: {
  accountId: string; inventory: AdminInventory; unavailable: boolean; busy: boolean;
  onNotice: (notice: AdminNotice) => void; onCancel: (target: AdminCancelTarget) => void;
}) {
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const client = useQueryClient();
  const conflicts = useQuery(maintenanceConflictsOptions(accountId, reviewId));
  const pc = inventory.computers.find((pc) => pc.id === reviewId);
  const lab = inventory.labs.find((lab) => lab.id === pc?.lab_id);
  const label = pc ? `${lab?.name} · PC-${String(pc.pc_number).padStart(2, "0")}` : "Workstation";
  useEffect(() => { if (reviewId) headingRef.current?.focus(); }, [reviewId]);
  const mutation = useMutation({
    mutationFn: (input: { id: string; maintenance: boolean; label: string }) => setMaintenance(accountId, input.id, input.maintenance), retry: false,
    onSuccess: (_result, input) => { setConfirm(false); if (input.maintenance) setReviewId(null);
      onNotice({ kind: "success", message: `${input.label}: maintenance ${input.maintenance ? "enabled" : "disabled"}.` }); },
    onError: (error) => { setConfirm(false); onNotice({ kind: "error", message: error.message }); },
    onSettled: () => refreshAdminQueries(client, accountId),
  });
  const allowed = useAdminAccess(accountId, conflicts.error, mutation.error);
  if (!allowed) return <AdminAccessChanged />;
  const disabled = busy || mutation.isPending || unavailable;
  const reviewReady = Boolean(pc && pc.operational_status === "active" && conflicts.data && !conflicts.data.conflicts.length &&
    !conflicts.isError && !conflicts.isFetching && conflicts.fetchStatus !== "paused" && !unavailable);
  const conflictState = conflicts.fetchStatus === "paused" ? "paused" : conflicts.isError ? "error" : conflicts.data ? "ready" : "loading";
  return <section aria-labelledby="maintenance-heading" className="space-y-5">
    <h2 id="maintenance-heading" className="text-lab-title font-bold">Maintenance controls</h2>
    <p className="max-w-3xl text-body leading-7 text-muted-foreground">Maintenance blocks new reservations. Active and future bookings must be handled explicitly; enabling maintenance never cancels them automatically. Lab hours and inventory activation still apply when maintenance is off.</p>
    {!inventory.computers.length && <p className="text-body leading-7 text-muted-foreground">No workstations are currently listed.</p>}
    <div className="grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {inventory.labs.map((lab) => <section key={lab.id} aria-labelledby={`admin-lab-${lab.id}`} className="min-w-0 space-y-3 rounded-xl border border-border bg-card p-4">
        <h3 id={`admin-lab-${lab.id}`} className="text-card-title font-bold">{lab.name}</h3>
        {!lab.is_active && <p className="text-body text-muted-foreground">Lab inactive</p>}
        <ul aria-label={`${lab.name} maintenance controls`} className="space-y-3">
          {inventory.computers.filter((pc) => pc.lab_id === lab.id).map((pc) => {
            const maintenance = pc.operational_status === "maintenance";
            const Icon = maintenance ? Wrench : CheckCircle;
            const name = `${lab.name} PC-${String(pc.pc_number).padStart(2, "0")}`;
            return <li key={pc.id} className={`min-w-0 space-y-3 rounded-lg border-2 p-3 ${maintenance ? "border-status-maintenance-border bg-status-maintenance-bg text-status-maintenance-fg" : "border-status-available-border bg-status-available-bg text-status-available-fg"}`}>
              <p className="flex flex-wrap items-center justify-between gap-2 text-card-title font-semibold"><span>PC-{String(pc.pc_number).padStart(2, "0")}</span><Icon className="size-5 shrink-0" aria-hidden="true" /></p>
              <p className="text-body font-semibold">{maintenance ? "Maintenance" : "Operational"}</p>
              {!pc.is_active && <p className="text-body">Inventory inactive</p>}
              <Button variant="outline" role="switch" aria-label={`${name} maintenance`} aria-checked={maintenance} disabled={disabled}
                className="w-full px-2" onClick={() => {
                  if (maintenance) mutation.mutate({ id: pc.id, maintenance: false, label: name });
                  else { setReviewId(pc.id); setConfirm(false); }
                }}>{maintenance ? "Maintenance on" : "Maintenance off"}</Button>
            </li>;
          })}
        </ul>
      </section>)}
    </div>
    {reviewId && <section aria-labelledby="maintenance-review-heading" className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="maintenance-review-heading" ref={headingRef} tabIndex={-1} className="text-card-title font-bold">Maintenance review: {label}</h3>
        <Button variant="outline" disabled={busy || mutation.isPending || conflicts.isFetching} onClick={() => { void conflicts.refetch(); }}>Refresh conflicts</Button>
      </div>
      <LiveStatusIndicator state={conflictState} updatedAt={conflicts.dataUpdatedAt || null} />
      {conflicts.isPending && <p className="text-body text-muted-foreground">Checking active and future reservations…</p>}
      {(conflicts.isError || conflicts.fetchStatus === "paused") && <p role="alert" className="text-body leading-7 text-destructive">Conflict checks are unavailable. Refresh before enabling maintenance; displayed conflicts may be out of date.</p>}
      {conflicts.data && <>
        {conflicts.data.conflicts.length ? <>
          <p className="text-body leading-7 font-semibold">{conflicts.data.conflicts.length} active or future {conflicts.data.conflicts.length === 1 ? "reservation blocks" : "reservations block"} maintenance. Review each booking and explicitly cancel it if appropriate.</p>
          <ul aria-label="Maintenance reservation conflicts" className="grid gap-3 md:grid-cols-2">
            {conflicts.data.conflicts.map((row) => <li key={row.booking_id} className="min-w-0 space-y-3 rounded-lg border border-border p-4">
              <p className="text-body font-semibold">{row.user_email_snapshot}</p>
              <p className="text-body leading-7 tabular-nums">{reservationTime(row.start_time, row.end_time)}</p>
              <Button variant="destructive" disabled={disabled || conflicts.isError || conflicts.fetchStatus === "paused" || !pc}
                onClick={() => { if (pc && lab) onCancel({ ...row, computer_id: pc.id, lab_name: lab.name, pc_number: pc.pc_number }); }}>Force cancel reservation</Button>
            </li>)}
          </ul>
        </> : <p className="text-body leading-7">No active or future reservations were found. The database checks again when maintenance is enabled.</p>}
      </>}
      {!pc && <p role="alert" className="text-body text-destructive">This workstation is no longer listed. Refresh the inventory.</p>}
      {pc?.operational_status === "maintenance" && <p className="text-body leading-7">Maintenance is already enabled for this workstation.</p>}
      <div className="flex flex-wrap gap-3">
        <Button disabled={!reviewReady || disabled} onClick={() => setConfirm(true)}>Enable maintenance</Button>
        <Button variant="outline" disabled={busy || mutation.isPending} onClick={() => { setReviewId(null); setConfirm(false); }}>Close review</Button>
      </div>
    </section>}
    <ConfirmationDialog open={confirm} title="Enable maintenance?" pending={mutation.isPending} confirmLabel="Confirm maintenance"
      disabled={!reviewReady || busy} onDismiss={() => setConfirm(false)} onConfirm={() => { if (pc && reviewReady) mutation.mutate({ id: pc.id, maintenance: true, label }); }}>
      <p className="leading-7 font-semibold">{label}</p>
      <p className="text-body leading-7 text-muted-foreground">New reservations will be blocked until maintenance is disabled. No existing reservation will be deleted or automatically cancelled.</p>
      {!reviewReady && <p role="alert" className="text-body leading-7 text-destructive">The workstation or conflict check changed. Go back and refresh the maintenance review.</p>}
    </ConfirmationDialog>
  </section>;
}
