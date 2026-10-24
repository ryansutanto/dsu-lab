"use client";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/bookings/confirmation-dialog";
import { LiveStatusIndicator } from "@/components/status/live-status-indicator";
import { adminInventoryOptions, forceCancelBooking, refreshAdminQueries } from "@/lib/queries/admin";
import type { AdminCancelTarget } from "@/lib/admin/validation";
import { reservationTime } from "@/lib/bookings/time";
import { MaintenanceControls, type AdminNotice } from "./maintenance-controls";
import { ReservationLedger } from "./reservation-ledger";
import { useAdminAccess, AdminAccessChanged } from "./use-admin-access";

export function AdminPanel({ accountId }: { accountId: string }) {
  const inventory = useQuery(adminInventoryOptions(accountId));
  const client = useQueryClient();
  const [target, setTarget] = useState<AdminCancelTarget | null>(null);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<AdminNotice | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  const cancel = useMutation({ mutationFn: (target: AdminCancelTarget) => forceCancelBooking(accountId, target.booking_id, reason), retry: false,
    onSuccess: (_result, target) => { setTarget(null); setNotice({ kind: "success", message: `Reservation for ${target.user_email_snapshot} cancelled. The cancellation audit record has been saved.` }); },
    onError: (error) => { setTarget(null); setNotice({ kind: "error", message: error.message }); },
    onSettled: () => refreshAdminQueries(client, accountId),
  });
  const allowed = useAdminAccess(accountId, inventory.error, cancel.error);
  if (!allowed) return <AdminAccessChanged />;
  const state = inventory.fetchStatus === "paused" ? "paused" : inventory.isError ? "error" : inventory.data ? "ready" : "loading";
  const onCancel = (target: AdminCancelTarget) => { setTarget(target); setReason(""); };
  return <div className="space-y-10">
    {notice && <p ref={noticeRef} tabIndex={-1} role={notice.kind === "error" ? "alert" : "status"} aria-atomic="true"
      className={`rounded-xl border bg-card p-4 text-body leading-7 ${notice.kind === "error" ? "border-destructive text-destructive" : "border-status-available-border text-status-available-fg"}`}>{notice.message}</p>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <LiveStatusIndicator state={state} updatedAt={inventory.dataUpdatedAt || null} />
      <Button variant="outline" disabled={inventory.isFetching} onClick={() => { void inventory.refetch(); }}>Refresh inventory</Button>
    </div>
    {inventory.isPending && <p className="text-body text-muted-foreground">Loading workstation inventory…</p>}
    {(inventory.isError || inventory.fetchStatus === "paused") && <p role="alert" className="text-body leading-7 text-destructive">{inventory.isError ? inventory.error.message : "Inventory updates are paused. Reconnect and refresh."}{inventory.data ? " Showing the last received inventory; maintenance actions are paused." : ""}</p>}
    {inventory.data && <MaintenanceControls accountId={accountId} inventory={inventory.data} busy={cancel.isPending}
      unavailable={inventory.isError || inventory.fetchStatus === "paused"} onNotice={setNotice} onCancel={onCancel} />}
    <ReservationLedger accountId={accountId} inventory={inventory.data} busy={cancel.isPending} onCancel={onCancel} />
    <ConfirmationDialog open={target !== null} title="Force cancel this reservation?" pending={cancel.isPending} confirmLabel="Confirm force cancellation" destructive
      disabled={!target || reason.length > 1000} onDismiss={() => setTarget(null)} onConfirm={() => { if (target) cancel.mutate(target); }}>
      {target && <>
        <p className="leading-7 font-semibold">{target.user_email_snapshot}<br />{target.lab_name} · PC-{String(target.pc_number).padStart(2, "0")}</p>
        <p className="leading-7 tabular-nums">{reservationTime(target.start_time, target.end_time)}</p>
        <p className="text-body leading-7 text-muted-foreground">This cancels the student’s reservation. An active reservation ends immediately; an ended reservation’s recorded status can also be cancelled. The booking and cancellation audit record are retained.</p>
        <label htmlFor="admin-cancellation-reason" className="block text-body font-semibold">Cancellation reason (optional)</label>
        <textarea id="admin-cancellation-reason" className="auth-input resize-y" maxLength={1000} rows={3} disabled={cancel.isPending} value={reason} onChange={(event) => setReason(event.target.value)} />
      </>}
    </ConfirmationDialog>
  </div>;
}
