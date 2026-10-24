"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Bookmark, CircleX, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reservationsOptions, cancelReservation, refreshBookingQueries } from "@/lib/queries/student";
import { isAccountError } from "@/lib/bookings/messages";
import type { PersonalReservation } from "@/lib/bookings/validation";
import { reservationTime } from "@/lib/bookings/time";
import { ConfirmationDialog } from "./confirmation-dialog";
import { useServerClock } from "./use-server-clock";

export type BookingNotice = { kind: "success" | "error"; message: string };
export function MyReservations({ accountId, onNotice }: { accountId: string; onNotice: (notice: BookingNotice) => void }) {
  const [view, setView] = useState<"upcoming" | "history">("upcoming");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PersonalReservation | null>(null);
  const [reason, setReason] = useState("");
  const query = useQuery(reservationsOptions(accountId, view, page));
  const client = useQueryClient();
  const router = useRouter();
  const now = useServerClock(query.data?.server_now, query.dataUpdatedAt);
  useEffect(() => { if (isAccountError(query.error)) router.refresh(); }, [query.error, router]);
  const mutation = useMutation({
    mutationFn: (booking: PersonalReservation) => cancelReservation(accountId, { booking_id: booking.id, reason }),
    retry: false,
    onSuccess: () => { setSelected(null); onNotice({ kind: "success", message: "Reservation cancelled. The workstation has been released for that time." }); },
    onError: (error) => { setSelected(null); onNotice({ kind: "error", message: error.message }); if (isAccountError(error)) router.refresh(); },
    onSettled: () => refreshBookingQueries(client, accountId),
  });
  const canCancel = (row: PersonalReservation) => row.status === "confirmed" && now !== null && Date.parse(row.end_time) > now;
  const canConfirm = Boolean(selected && canCancel(selected) && !query.isError && query.fetchStatus !== "paused" &&
    query.data?.reservations.some((row) => row.id === selected.id && row.status === "confirmed"));
  return <section aria-labelledby="my-reservations-heading" className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="my-reservations-heading" className="text-lab-title font-bold">My Reservations</h2>
      <Button variant="outline" disabled={query.isFetching} onClick={() => { void query.refetch(); }}>Refresh reservations</Button>
    </div>
    <div role="group" aria-label="Reservation view" className="flex flex-wrap gap-3">
      {(["upcoming", "history"] as const).map((value) => <Button key={value} variant={view === value ? "primary" : "outline"}
        aria-pressed={view === value} onClick={() => { setView(value); setPage(1); }}>{value === "upcoming" ? "Upcoming & active" : "History"}</Button>)}
    </div>
    {query.isPending && <p className="text-body text-muted-foreground">Loading your reservations…</p>}
    {query.isError && <p role="alert" className="text-body leading-6 text-destructive">{query.error.message}{query.data ? " Showing the last received list; refresh before acting." : ""}</p>}
    {query.data && <>
      {!query.data.reservations.length ? <p className="rounded-xl border border-border bg-card p-5 leading-7 text-muted-foreground">
        {query.data.total === 0 ? (view === "upcoming" ? "You have no upcoming or active reservations." : "You have no reservation history yet.") : "There are no reservations on this page. Go to the previous page."}
      </p> : <ol aria-label="Your reservations" className="grid gap-4 md:grid-cols-2">
        {query.data.reservations.map((row) => {
          const active = row.status === "confirmed" && now !== null && Date.parse(row.start_time) <= now && Date.parse(row.end_time) > now;
          const ended = row.status === "confirmed" && now !== null && Date.parse(row.end_time) <= now;
          const Icon = row.status === "cancelled" ? CircleX : active ? Bookmark : Clock;
          return <li key={row.id} className="min-w-0 rounded-xl border border-border bg-card p-4 sm:p-5">
            <article aria-label={`${row.lab_name} PC-${String(row.pc_number).padStart(2, "0")}, ${row.status}`} className="space-y-3">
              <h3 className="text-card-title font-semibold">{row.lab_name} · PC-{String(row.pc_number).padStart(2, "0")}</h3>
              <p className="text-body leading-6 tabular-nums">{reservationTime(row.start_time, row.end_time)}</p>
              <p className="flex items-center gap-2 text-body font-semibold"><Icon aria-hidden="true" className="size-5 shrink-0" />
                {row.status === "cancelled" ? "Cancelled" : active ? "Active · Your Reservation" : ended ? "Ended" : "Confirmed"}</p>
              {row.cancellation_reason && <p className="text-body leading-6 text-muted-foreground">Cancellation reason: {row.cancellation_reason}</p>}
              {row.status === "confirmed" && !ended && <Button variant="outline" disabled={!canCancel(row) || query.isError || query.fetchStatus === "paused" || mutation.isPending}
                onClick={() => { setSelected(row); setReason(""); }}>Cancel reservation</Button>}
            </article>
          </li>;
        })}
      </ol>}
      <nav aria-label="Reservation pages" className="flex flex-wrap items-center gap-3">
        <Button variant="outline" disabled={page <= 1 || query.isFetching} onClick={() => setPage(page - 1)}>Previous page</Button>
        <p className="text-body tabular-nums">Page {page} of {Math.max(1, Math.ceil(query.data.total / 10))} · {query.data.total} reservations</p>
        <Button variant="outline" disabled={page * 10 >= query.data.total || query.isFetching} onClick={() => setPage(page + 1)}>Next page</Button>
      </nav>
    </>}
    <ConfirmationDialog open={selected !== null} title="Cancel this reservation?" pending={mutation.isPending}
      confirmLabel="Confirm cancellation" destructive disabled={!canConfirm || reason.length > 1000}
      onDismiss={() => setSelected(null)} onConfirm={() => { if (selected && canConfirm) mutation.mutate(selected); }}>
      {selected && <>
        <p className="leading-7">{selected.lab_name} · PC-{String(selected.pc_number).padStart(2, "0")}<br />{reservationTime(selected.start_time, selected.end_time)}</p>
        <p className="text-body leading-6 text-muted-foreground">Cancelling releases this booking immediately. An active reservation will also end immediately.</p>
        <label htmlFor="cancellation-reason" className="block text-body font-semibold">Reason (optional)</label>
        <textarea id="cancellation-reason" maxLength={1000} rows={3} disabled={mutation.isPending} value={reason}
          onChange={(event) => setReason(event.target.value)} className="auth-input resize-y" />
        {!canConfirm && <p role="alert" className="text-body leading-7 text-destructive">This reservation has changed or live updates are interrupted. Go back and refresh your reservations.</p>}
      </>}
    </ConfirmationDialog>
  </section>;
}
