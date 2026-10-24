"use client";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bookmark, CircleX, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LiveStatusIndicator } from "@/components/status/live-status-indicator";
import { useServerClock } from "@/components/bookings/use-server-clock";
import { ledgerOptions } from "@/lib/queries/admin";
import { defaultLedgerFilters, ledgerFiltersSchema, type AdminInventory, type AdminCancelTarget, type LedgerFilters } from "@/lib/admin/validation";
import { dateLabel, reservationTime, seoulDate } from "@/lib/bookings/time";
import { formatSeoulTime } from "@/lib/utils/time";
import { useAdminAccess, AdminAccessChanged } from "./use-admin-access";

function auditTime(value: string) { return `${dateLabel(seoulDate(value))}, ${formatSeoulTime(value)} KST`; }
export function ReservationLedger({ accountId, inventory, busy, onCancel }: {
  accountId: string; inventory: AdminInventory | undefined; busy: boolean; onCancel: (target: AdminCancelTarget) => void;
}) {
  const [draft, setDraft] = useState<LedgerFilters>(defaultLedgerFilters);
  const [filters, setFilters] = useState<LedgerFilters>(defaultLedgerFilters);
  const [page, setPage] = useState(1);
  const [filterError, setFilterError] = useState("");
  const errorRef = useRef<HTMLParagraphElement>(null);
  const query = useQuery(ledgerOptions(accountId, filters, page));
  const now = useServerClock(query.data?.server_now, query.dataUpdatedAt);
  const allowed = useAdminAccess(accountId, query.error);
  useEffect(() => { if (filterError) errorRef.current?.focus(); }, [filterError]);
  if (!allowed) return <AdminAccessChanged />;
  const pcChoices = inventory?.computers.filter((pc) => !draft.lab_id || pc.lab_id === draft.lab_id) ?? [];
  const state = query.fetchStatus === "paused" ? "paused" : query.isError ? "error" : query.data ? "ready" : "loading";
  const canAct = !busy && !query.isError && query.fetchStatus !== "paused";
  return <section aria-labelledby="ledger-heading" className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="ledger-heading" className="text-lab-title font-bold">Master reservation ledger</h2>
      <Button variant="outline" disabled={query.isFetching} onClick={() => { void query.refetch(); }}>Refresh ledger</Button>
    </div>
    <p className="text-body leading-7 text-muted-foreground">Search recorded student emails and reservations overlapping the selected KST dates. Cancelled records and their audit history are retained.</p>
    <form aria-label="Ledger filters" noValidate onSubmit={(event) => {
      event.preventDefault(); const result = ledgerFiltersSchema.safeParse(draft);
      if (!result.success) { setFilterError(result.error.issues[0]?.message ?? "Check the ledger filters."); return; }
      setFilterError(""); setFilters(result.data); setPage(1);
    }} className="space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6">
      {filterError && <p ref={errorRef} tabIndex={-1} role="alert" className="text-body leading-7 text-destructive">{filterError}</p>}
      <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="min-w-0 space-y-2"><label htmlFor="ledger-email" className="block text-body font-semibold">Student email</label>
          <input id="ledger-email" type="search" maxLength={254} autoComplete="off" className="auth-input" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} /></div>
        <div className="min-w-0 space-y-2"><label htmlFor="ledger-lab" className="block text-body font-semibold">Lab</label>
          <select id="ledger-lab" className="auth-input" value={draft.lab_id ?? ""} onChange={(event) => setDraft({ ...draft, lab_id: event.target.value || null, computer_id: null })}>
            <option value="">All labs</option>{inventory?.labs.map((lab) => <option key={lab.id} value={lab.id}>{lab.name}{lab.is_active ? "" : " (inactive)"}</option>)}
          </select></div>
        <div className="min-w-0 space-y-2"><label htmlFor="ledger-pc" className="block text-body font-semibold">PC</label>
          <select id="ledger-pc" className="auth-input" value={draft.computer_id ?? ""} onChange={(event) => setDraft({ ...draft, computer_id: event.target.value || null })}>
            <option value="">All PCs</option>{pcChoices.map((pc) => <option key={pc.id} value={pc.id}>{inventory?.labs.find((lab) => lab.id === pc.lab_id)?.name} PC-{String(pc.pc_number).padStart(2, "0")}{pc.is_active ? "" : " (inactive)"}</option>)}
          </select></div>
        <div className="min-w-0 space-y-2"><label htmlFor="ledger-from" className="block text-body font-semibold">From date (KST)</label>
          <input id="ledger-from" type="date" max="9999-12-31" className="auth-input" value={draft.date_from ?? ""} onChange={(event) => setDraft({ ...draft, date_from: event.target.value || null })} />
          {draft.date_from && <p className="text-body leading-6 text-muted-foreground">{dateLabel(draft.date_from)}</p>}</div>
        <div className="min-w-0 space-y-2"><label htmlFor="ledger-to" className="block text-body font-semibold">Through date (KST)</label>
          <input id="ledger-to" type="date" max="9999-12-31" className="auth-input" value={draft.date_to ?? ""} onChange={(event) => setDraft({ ...draft, date_to: event.target.value || null })} />
          {draft.date_to && <p className="text-body leading-6 text-muted-foreground">{dateLabel(draft.date_to)}</p>}</div>
        <div className="min-w-0 space-y-2"><label htmlFor="ledger-status" className="block text-body font-semibold">Reservation status</label>
          <select id="ledger-status" className="auth-input" value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as LedgerFilters["status"] })}>
            <option value="all">All statuses</option><option value="confirmed">Confirmed</option><option value="cancelled">Cancelled</option>
          </select></div>
      </div>
      <div className="flex flex-wrap gap-3"><Button type="submit" disabled={query.isFetching}>Apply filters</Button>
        <Button variant="outline" disabled={query.isFetching} onClick={() => { setDraft(defaultLedgerFilters); setFilters(defaultLedgerFilters); setFilterError(""); setPage(1); }}>Reset filters</Button></div>
    </form>
    <LiveStatusIndicator state={state} updatedAt={query.dataUpdatedAt || null} />
    {query.isPending && <p className="text-body text-muted-foreground">Loading the reservation ledger…</p>}
    {(query.isError || query.fetchStatus === "paused") && <p role="alert" className="text-body leading-7 text-destructive">{query.isError ? query.error.message : "Ledger updates are paused. Reconnect and refresh."}{query.data ? " Showing the last received rows; refresh before taking action." : ""}</p>}
    {query.data && <>
      {!query.data.rows.length ? <p className="rounded-xl border border-border bg-card p-5 text-body leading-7 text-muted-foreground">{query.data.total ? "No records are on this page. Go to the previous page." : "No reservations match these filters."}</p> :
        <ol aria-label="Master reservation ledger" className="grid gap-4 xl:grid-cols-2">
          {query.data.rows.map((row) => {
            const active = row.status === "confirmed" && now !== null && Date.parse(row.start_time) <= now && Date.parse(row.end_time) > now;
            const ended = row.status === "confirmed" && now !== null && Date.parse(row.end_time) <= now;
            const Icon = row.status === "cancelled" ? CircleX : active ? Bookmark : Clock;
            return <li key={row.id} className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
              <article aria-label={`${row.user_email_snapshot}, ${row.lab_name} PC-${String(row.pc_number).padStart(2, "0")}`} className="space-y-3">
                <h3 className="text-card-title font-semibold">{row.user_email_snapshot}</h3>
                {row.account_deleted && <p className="text-body text-muted-foreground">Student account deleted; recorded email retained.</p>}
                <p className="text-body font-semibold">{row.lab_name} · PC-{String(row.pc_number).padStart(2, "0")}</p>
                <p className="text-body leading-7 tabular-nums">{reservationTime(row.start_time, row.end_time)}</p>
                <p className="flex items-center gap-2 text-body font-semibold"><Icon className="size-5 shrink-0" aria-hidden="true" />{row.status === "cancelled" ? "Cancelled" : active ? "Confirmed · Active" : ended ? "Confirmed · Ended" : "Confirmed · Upcoming"}</p>
                {row.status === "cancelled" && <dl className="space-y-2 text-body leading-7">
                  <div><dt className="font-semibold">Cancelled at</dt><dd>{auditTime(row.cancelled_at!)}</dd></div>
                  <div><dt className="font-semibold">Cancelled by</dt><dd>{row.cancelled_by_email ?? "Actor record unavailable"}</dd></div>
                  <div><dt className="font-semibold">Cancellation reason</dt><dd>{row.cancellation_reason ?? "No reason supplied."}</dd></div>
                </dl>}
                <details className="space-y-2 text-body leading-7"><summary className="min-h-11 cursor-pointer py-2 font-semibold">Audit record</summary>
                  <dl className="space-y-2">
                    <div><dt className="font-semibold">Booking ID</dt><dd className="break-all">{row.id}</dd></div>
                    <div><dt className="font-semibold">Created</dt><dd>{auditTime(row.created_at)}</dd></div>
                    <div><dt className="font-semibold">Last updated</dt><dd>{auditTime(row.updated_at)}</dd></div>
                    {row.cancelled_by && <div><dt className="font-semibold">Cancellation actor ID</dt><dd className="break-all">{row.cancelled_by}</dd></div>}
                  </dl>
                </details>
                {row.status === "confirmed" && <Button variant="destructive" disabled={!canAct} onClick={() => onCancel({ booking_id: row.id, user_email_snapshot: row.user_email_snapshot,
                  computer_id: row.computer_id, lab_name: row.lab_name, pc_number: row.pc_number, start_time: row.start_time, end_time: row.end_time })}>Force cancel reservation</Button>}
              </article>
            </li>;
          })}
        </ol>}
    </>}
    <nav aria-label="Ledger pages" className="flex flex-wrap items-center gap-3">
      <Button variant="outline" disabled={page <= 1 || query.isFetching} onClick={() => setPage(page - 1)}>Previous ledger page</Button>
      <p className="text-body tabular-nums">{query.data ? `Page ${page} of ${Math.max(1, Math.ceil(query.data.total / 10))} · ${query.data.total} records` : `Loading page ${page}…`}</p>
      <Button variant="outline" disabled={!query.data || page * 10 >= query.data.total || query.isFetching || page >= 10000} onClick={() => setPage(page + 1)}>Next ledger page</Button>
    </nav>
  </section>;
}
