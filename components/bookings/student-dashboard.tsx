"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { CheckCircle, Clock, LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PCStatusCard } from "@/components/status/pc-status-card";
import { LiveStatusIndicator } from "@/components/status/live-status-indicator";
import { StatusAnnouncement } from "@/components/status/status-announcement";
import { useStatusAnnouncements } from "@/components/status/use-status-announcements";
import { bookingContextOptions, reservationsOptions, reservePC, refreshBookingQueries } from "@/lib/queries/student";
import { groupPublicLabs } from "@/lib/status/public-status";
import { isAccountError, StudentError } from "@/lib/bookings/messages";
import { dateLabel, reservationTime } from "@/lib/bookings/time";
import { formatSeoulTime } from "@/lib/utils/time";
import type { BookingContext } from "@/lib/bookings/validation";
import { ConfirmationDialog } from "./confirmation-dialog";
import { MyReservations, type BookingNotice } from "./my-reservations";
import { useServerClock } from "./use-server-clock";

const slotLabels = { available: "Available", past: "Past", closed: "Closed", no_schedule: "Hours unavailable",
  maintenance: "Maintenance", reserved: "Reserved", user_overlap: "Your time conflict" } as const;
type Selection = { computerId: string; start: string; end: string; label: string; duration: 1 | 2 };

export function StudentDashboard({ accountId }: { accountId: string }) {
  const [date, setDate] = useState<string | null>(null);
  const [duration, setDuration] = useState<1 | 2>(1);
  const [computerId, setComputerId] = useState<string | null>(null);
  const [start, setStart] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<Selection | null>(null);
  const [notice, setNotice] = useState<BookingNotice | null>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const router = useRouter();
  const client = useQueryClient();
  const query = useQuery(bookingContextOptions(accountId, date, duration));
  const own = useQuery(reservationsOptions(accountId));
  const now = useServerClock(query.data?.server_now, query.dataUpdatedAt);
  const state = query.fetchStatus === "paused" ? "paused" : query.isError ? "error" : query.isPlaceholderData ? "loading" : query.data ? "ready" : "loading";
  const feedAnnouncement = useStatusAnnouncements(query.data?.workstations, state);
  useEffect(() => { if (isAccountError(query.error) || isAccountError(own.error)) router.refresh(); }, [query.error, own.error, router]);
  useEffect(() => { if (notice) noticeRef.current?.focus(); }, [notice]);
  const data = query.data;
  const pc = data?.workstations.find((row) => row.computer_id === computerId);
  const slots = data?.slots.filter((row) => row.computer_id === computerId) ?? [];
  const ready = Boolean(data?.can_book) && !query.isError && !query.isPlaceholderData && query.fetchStatus !== "paused";
  const selectable = (slot: BookingContext["slots"][number]) => ready && slot.availability === "available" && now !== null && Date.parse(slot.start_time) > now;
  const selectedSlot = slots.find((slot) => slot.start_time === start && selectable(slot));
  const confirmedSlot = confirmation ? data?.slots.find((slot) => slot.computer_id === confirmation.computerId && slot.start_time === confirmation.start && slot.end_time === confirmation.end) : undefined;
  const confirmReady = Boolean(confirmedSlot && selectable(confirmedSlot) && data?.duration_hours === confirmation?.duration);
  const mutation = useMutation({
    mutationFn: (selection: Selection) => reservePC(accountId, { computer_id: selection.computerId, start_time: selection.start, duration_hours: selection.duration }),
    retry: false,
    onSuccess: (_result, selection) => {
      setConfirmation(null); setStart(null);
      setNotice({ kind: "success", message: `Reservation confirmed: ${selection.label}, ${reservationTime(selection.start, selection.end)}.` });
    },
    onError: (error) => { setConfirmation(null); setStart(null); setNotice({ kind: "error", message: error.message }); if (isAccountError(error)) router.refresh(); },
    onSettled: () => refreshBookingQueries(client, accountId),
  });

  return <div className="space-y-10">
    <StatusAnnouncement message={feedAnnouncement.message} announcementKey={feedAnnouncement.revision} />
    {notice && <p ref={noticeRef} tabIndex={-1} role={notice.kind === "error" ? "alert" : "status"} aria-atomic="true"
      className={`rounded-xl border bg-card p-4 text-body leading-7 ${notice.kind === "error" ? "border-destructive text-destructive" : "border-status-available-border text-status-available-fg"}`}>{notice.message}</p>}
    <section aria-labelledby="booking-heading" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 id="booking-heading" className="text-lab-title font-bold">Reserve a workstation</h2>
        <Button variant="outline" disabled={query.isFetching} onClick={() => { void query.refetch(); }}>Refresh availability</Button>
      </div>
      <p className="max-w-3xl text-body leading-7 text-muted-foreground">Choose a date, duration, PC and start time. All dates and times use Korea Standard Time. Reservations start on the hour and may be booked today through seven calendar days ahead.</p>
      <LiveStatusIndicator state={state} updatedAt={query.dataUpdatedAt || null} />
      {query.isPending && <p className="text-body text-muted-foreground">Loading booking availability…</p>}
      {query.isError && <div role="alert" className="space-y-3 text-body leading-7 text-destructive">
        <p>{query.error.message}{data ? " Displayed availability may be out of date; refresh before booking." : ""}</p>
        {(date !== null || (query.error instanceof StudentError && query.error.code === "outside_booking_window")) &&
          <Button variant="outline" onClick={() => { setDate(null); setStart(null); }}>Return to today</Button>}
      </div>}
      {state === "paused" && <p role="alert" className="text-body leading-7 text-muted-foreground">Live updates are paused. Reconnect before making a reservation.</p>}
      {data && <>
        {!data.can_book && <p role="alert" className="rounded-lg border border-status-ending-border bg-status-ending-bg p-4 text-body leading-7 text-status-ending-fg">Your account is not currently eligible to book. You can still view and cancel your own reservations. Contact the lab administrator about your campus email eligibility.</p>}
        <div className="flex flex-wrap items-start gap-6 rounded-xl border border-border bg-card p-4 sm:p-6">
          <div className="min-w-0 flex-1 basis-56 space-y-2">
            <label htmlFor="booking-date" className="block text-body font-semibold">Booking date (KST)</label>
            <input id="booking-date" type="date" className="auth-input" value={date ?? data.date} min={data.window_start} max={data.window_end}
              disabled={mutation.isPending} onChange={(event) => { setDate(event.target.value || null); setStart(null); }} />
            <p className="text-body leading-6 text-muted-foreground">{dateLabel(date ?? data.date)}</p>
          </div>
          <fieldset className="min-w-0 flex-1 basis-56 space-y-3" disabled={mutation.isPending}>
            <legend className="text-body font-semibold">Duration</legend>
            <div className="flex flex-wrap gap-3">
              {([1, 2] as const).map((hours) => <label key={hours} className="inline-flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-input px-3 py-2 text-body">
                <input type="radio" name="duration" value={hours} checked={duration === hours} onChange={() => { setDuration(hours); setStart(null); }} className="size-5 accent-primary" />
                {hours} {hours === 1 ? "hour" : "hours"}
              </label>)}
            </div>
          </fieldset>
        </div>
        {!data.workstations.length ? <p className="text-body leading-7 text-muted-foreground">No active workstations are currently listed. Please check again later.</p> : <>
          <div className="space-y-3">
            <h3 className="text-card-title font-semibold">Choose a PC</h3>
            <p className="text-body leading-6 text-muted-foreground">Cards show current reservation status. Select an occupied PC to check future slots. Maintenance PCs cannot be booked.</p>
            <div className="grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {groupPublicLabs(data.workstations).map((lab) => <section key={lab.id} className="lab-panel min-w-0 space-y-3 rounded-xl border border-border bg-card p-4" aria-labelledby={`student-lab-${lab.id}`}>
                <h4 id={`student-lab-${lab.id}`} className="text-card-title font-bold">{lab.name}</h4>
                <ul className="workstation-grid gap-3 lg:grid-cols-1" aria-label={`${lab.name} workstation choices`}>
                  {lab.workstations.map((row) => {
                    const ownsCurrent = Boolean(now && !own.isError && own.fetchStatus !== "paused" && row.occupied_until && own.data?.reservations.some((booking) =>
                      booking.computer_id === row.computer_id && booking.status === "confirmed" && Date.parse(booking.end_time) === Date.parse(row.occupied_until!) &&
                      Date.parse(booking.start_time) <= now && Date.parse(booking.end_time) > now));
                    return <li key={row.computer_id} className="min-w-0"><PCStatusCard workstation={row}
                      viewer={{ kind: "authenticated", ownsCurrentReservation: ownsCurrent }} selected={computerId === row.computer_id}
                      disabled={mutation.isPending} onSelect={(id) => { setComputerId(id); setStart(null); }} /></li>;
                  })}
                </ul>
              </section>)}
            </div>
          </div>
          <section aria-labelledby="slots-heading" className="space-y-4">
            <h3 id="slots-heading" className="text-card-title font-semibold">{pc ? `${pc.lab_name} · PC-${String(pc.pc_number).padStart(2, "0")} hourly slots` : "Choose a PC to see hourly slots"}</h3>
            {pc && query.isPlaceholderData ? <p className="text-body text-muted-foreground">Loading slots for your selection…</p> : pc && <>
              <div role="group" aria-label="Hourly start times" className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-4">
                {slots.map((slot) => {
                  const available = selectable(slot);
                  const label = slot.availability === "available" && now !== null && Date.parse(slot.start_time) <= now ? "Past" : slotLabels[slot.availability];
                  const Icon = available ? CheckCircle : label === "Past" ? Clock : LockKeyhole;
                  return <button key={slot.start_time} type="button" disabled={!available || mutation.isPending} aria-pressed={start === slot.start_time}
                    aria-label={`${formatSeoulTime(slot.start_time)}–${formatSeoulTime(slot.end_time)} KST, ${label}`}
                    className={`min-h-11 min-w-0 space-y-2 rounded-lg border-2 p-3 text-left text-body focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-ring disabled:cursor-not-allowed ${available ? "border-status-available-border bg-status-available-bg text-status-available-fg" : "border-input bg-muted text-muted-foreground"} ${start === slot.start_time ? "outline-2 outline-offset-2 outline-ring" : ""}`}
                    onClick={() => setStart(slot.start_time)}>
                    <span className="block font-semibold tabular-nums">{formatSeoulTime(slot.start_time)}–{formatSeoulTime(slot.end_time)} KST</span>
                    <span className="flex items-center gap-2"><Icon className="size-5 shrink-0" aria-hidden="true" />{label}</span>
                  </button>;
                })}
              </div>
              <Button disabled={!selectedSlot || !pc || mutation.isPending} onClick={() => {
                if (selectedSlot && pc) setConfirmation({ computerId: pc.computer_id, start: selectedSlot.start_time, end: selectedSlot.end_time, duration, label: `${pc.lab_name} · PC-${String(pc.pc_number).padStart(2, "0")}` });
              }}>Review reservation</Button>
            </>}
          </section>
        </>}
        <p className="max-w-3xl text-body leading-7 text-muted-foreground">Availability refreshes every 30 seconds. Operating hours, overlaps, continuous use and any campus quota are checked again when you confirm. A reservation is only confirmed after it is saved.</p>
      </>}
    </section>
    <MyReservations accountId={accountId} onNotice={setNotice} />
    <ConfirmationDialog open={confirmation !== null} title="Confirm your reservation" pending={mutation.isPending}
      confirmLabel="Confirm reservation" disabled={!confirmReady} onDismiss={() => setConfirmation(null)}
      onConfirm={() => { if (confirmation && confirmReady) mutation.mutate(confirmation); }}>
      {confirmation && <>
        <p className="leading-7 font-semibold">{confirmation.label}</p>
        <p className="leading-7 tabular-nums">{reservationTime(confirmation.start, confirmation.end)}</p>
        <p className="text-body leading-6 text-muted-foreground">{confirmation.duration}-hour reservation. Confirm to request this slot; availability can change until the booking is saved.</p>
        {!confirmReady && <p role="alert" className="text-body leading-7 text-destructive">Availability has changed or this start time has passed. Go back and choose a current available slot.</p>}
      </>}
    </ConfirmationDialog>
  </div>;
}
