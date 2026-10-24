"use client";

import { useQuery } from "@tanstack/react-query";
import { RefreshCw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { publicStatusOptions } from "@/lib/queries/public-status";
import { groupPublicLabs, summarizePublicStatus } from "@/lib/status/public-status";
import type { FeedState } from "@/lib/status/feed";
import type { PublicWorkstation } from "@/types/domain";
import { LiveStatusIndicator } from "./live-status-indicator";
import { PCStatusCard } from "./pc-status-card";
import { StatusAnnouncement } from "./status-announcement";
import { useStatusAnnouncements } from "./use-status-announcements";

function CapacitySummary({ rows }: { rows: readonly PublicWorkstation[] }) {
  const capacity = summarizePublicStatus(rows);
  return (
    <section aria-labelledby="capacity-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="capacity-heading" className="text-card-title font-semibold">Campus availability</h2>
        <p data-testid="capacity-summary" className="text-body tabular-nums">
          <strong>{capacity.available} of {capacity.total}</strong> PCs available
        </p>
      </div>
      <div role="meter" aria-label="Available campus workstations" aria-valuemin={0}
        aria-valuemax={capacity.total} aria-valuenow={capacity.available}
        aria-valuetext={`${capacity.available} of ${capacity.total} PCs available`}
        className="h-2 overflow-hidden rounded-full bg-muted">
        <div aria-hidden="true" className="h-full rounded-full bg-status-available-fg"
          style={{ width: `${capacity.available / capacity.total * 100}%` }} />
      </div>
      <dl className="grid gap-3 min-[420px]:grid-cols-3">
        {([
          ["Available", capacity.available, "text-status-available-fg"],
          ["Occupied", capacity.occupied, "text-status-occupied-fg"],
          ["Maintenance", capacity.maintenance, "text-muted-foreground"],
        ] as const).map(([label, count, color]) => <div key={label} className="rounded-xl border border-border bg-card p-4">
          <dt className="text-body font-medium text-muted-foreground">{label}</dt>
          <dd className={`mt-2 text-3xl font-bold tabular-nums ${color}`}>{count}</dd>
        </div>)}
      </dl>
    </section>
  );
}

function LabMatrix({ rows }: { rows: readonly PublicWorkstation[] }) {
  const labs = groupPublicLabs(rows);
  return (
    <section aria-labelledby="labs-heading" className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="labs-heading" className="text-card-title font-semibold">Lab availability</h2>
        <p className="text-body text-muted-foreground">All times are Korea Standard Time</p>
      </div>
      <div data-testid="lab-grid" className="grid grid-cols-1 items-start gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {labs.map((lab) => <section key={lab.id} aria-labelledby={`lab-${lab.id}`}
          className="lab-panel min-w-0 space-y-5 rounded-xl border border-border bg-card p-4">
          <header className="space-y-1">
            <h3 id={`lab-${lab.id}`} className="text-lab-title font-bold">{lab.name}</h3>
            <p className="text-body tabular-nums text-muted-foreground">{lab.available}/{lab.workstations.length} Available</p>
          </header>
          <ul aria-label={`${lab.name} workstations`} className="workstation-grid items-start gap-3 lg:grid-cols-1">
            {lab.workstations.map((workstation) => <li key={workstation.computer_id} className="min-w-0">
              <PCStatusCard workstation={workstation} viewer={{ kind: "guest" }} />
            </li>)}
          </ul>
        </section>)}
      </div>
    </section>
  );
}

function LoadingStatus() {
  return (
    <div className="space-y-4">
      <p className="text-body text-muted-foreground">Loading live lab status…</p>
      <div aria-hidden="true" className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => <div key={index} className="h-64 rounded-xl border border-border bg-muted" />)}
      </div>
    </div>
  );
}

export function PublicStatusDashboard() {
  const query = useQuery(publicStatusOptions());
  const state: FeedState = query.fetchStatus === "paused" ? "paused"
    : query.isError ? "error" : query.data ? "ready" : "loading";
  const announcement = useStatusAnnouncements(query.data, state);
  const hasSnapshot = query.data !== undefined;
  const interrupted = state === "error" || state === "paused";

  return (
    <div className="space-y-8" aria-busy={!hasSnapshot && query.isPending && state !== "paused"}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <LiveStatusIndicator state={state} updatedAt={query.dataUpdatedAt || null} />
        <Button variant="outline" disabled={query.isFetching || state === "paused"}
          onClick={() => { void query.refetch(); }}>
          <RefreshCw aria-hidden="true" />{query.isFetching ? "Refreshing status…" : hasSnapshot ? "Refresh status" : "Retry live status"}
        </Button>
      </div>
      <StatusAnnouncement message={announcement.message} announcementKey={announcement.revision} />
      {hasSnapshot && interrupted && <div className="flex items-start gap-3 rounded-lg border border-status-ending-border bg-status-ending-bg p-4 text-status-ending-fg">
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <p className="text-body">{state === "paused" ? "Live updates are paused." : "Live updates are unavailable."} Showing the last received status; availability may have changed.</p>
      </div>}
      {!hasSnapshot ? (query.isPending && state !== "paused" ? <LoadingStatus /> :
        <section aria-labelledby="status-unavailable-heading" className="space-y-3 rounded-xl border border-border bg-card p-6">
          <h2 id="status-unavailable-heading" className="text-card-title font-semibold">{state === "paused" ? "Live updates are paused" : "Live status is unavailable"}</h2>
          <p className="leading-7 text-muted-foreground">{state === "paused" ? "Reconnect to the internet to load campus availability." : "We could not load campus availability. Please try again shortly."}</p>
        </section>) : query.data.length === 0 ?
        <section aria-labelledby="no-labs-heading" className="space-y-3 rounded-xl border border-border bg-card p-6">
          <h2 id="no-labs-heading" className="text-card-title font-semibold">No labs are currently listed</h2>
          <p className="leading-7 text-muted-foreground">Please check again later for campus workstation availability.</p>
        </section> : <>
          <CapacitySummary rows={query.data} />
          <LabMatrix rows={query.data} />
        </>}
      <p className="max-w-3xl text-body leading-6 text-muted-foreground">
        Status refreshes every 30 seconds and reflects reservations, not physical presence.
        Available means not currently reserved; lab hours apply when booking.
        Availability can change before you book.
      </p>
    </div>
  );
}
