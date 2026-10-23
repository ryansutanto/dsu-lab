"use client";

import { useState } from "react";
import { PCStatusCard } from "@/components/status/pc-status-card";
import { StatusBadge } from "@/components/status/status-badge";
import { StatusAnnouncement } from "@/components/status/status-announcement";
import { LiveStatusIndicator } from "@/components/status/live-status-indicator";
import { Button } from "@/components/ui/button";
import type { PCDisplayStatus, PublicPCStatus, PublicWorkstation } from "@/types/domain";

const states: PCDisplayStatus[] = ["available", "occupied", "ending_soon", "maintenance", "your_reservation"];
function workstation(status: PublicPCStatus, pc = 1): PublicWorkstation {
  return { computer_id: `example-${status}-${pc}`, lab_id: "example-lab", lab_name: "Example Lab",
    pc_number: pc, effective_status: status,
    occupied_until: ["occupied", "ending_soon"].includes(status) ? "2026-10-23T08:00:00Z" : null };
}

export function DesignSystemPreview() {
  const [message, setMessage] = useState("");
  const [sampleStatus, setSampleStatus] = useState<PublicPCStatus>("available");
  // Created only by an explicit action, so the server/client initial render is
  // identical. These fixtures never fetch a database or create a reservation.
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  return (
    <div className="space-y-12">
      <header className="max-w-3xl space-y-3">
        <p className="text-body font-semibold text-brand">Development component gallery</p>
        <h1 className="text-3xl font-bold">LabPC design system</h1>
        <p className="leading-7 text-muted-foreground">Illustrative states only. These examples do not show live lab availability or belong to a signed-in account.</p>
      </header>
      <section className="space-y-4" aria-labelledby="status-heading">
        <h2 id="status-heading" className="text-lab-title font-bold">Workstation states</h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] items-start gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {states.map((state, index) => <PCStatusCard key={state}
            workstation={workstation(state === "your_reservation" ? "occupied" : state, index % 4 + 1)}
            viewer={state === "your_reservation" ? { kind: "authenticated", ownsCurrentReservation: true } : { kind: "guest" }} />)}
        </div>
        <div className="flex flex-wrap gap-3" aria-label="Status badges">
          {states.map((status) => <StatusBadge key={status} status={status} />)}
        </div>
      </section>
      <section className="space-y-4" aria-labelledby="interaction-heading">
        <h2 id="interaction-heading" className="text-lab-title font-bold">Keyboard and selection</h2>
        <p className="text-body text-muted-foreground">Use Tab, Enter or Space to select a sample workstation. Occupied PCs allow future-time selection; maintenance PCs are disabled.</p>
        <div className="grid max-w-3xl grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] items-start gap-3 sm:grid-cols-3">
          <PCStatusCard workstation={workstation("available")} onSelect={() => setMessage("Example Lab PC-01 selected for preview.")} />
          <PCStatusCard workstation={workstation("occupied", 2)} onSelect={() => setMessage("Example Lab PC-02 selected for preview.")} />
          <PCStatusCard workstation={workstation("maintenance", 3)} onSelect={() => setMessage("Maintenance selection should not be possible.")} />
        </div>
        <StatusAnnouncement message={message} />
        <p data-testid="selection-feedback" className="min-h-5 text-body text-muted-foreground">{message || "Select an available or occupied example."}</p>
      </section>
      <section className="space-y-4" aria-labelledby="motion-heading">
        <h2 id="motion-heading" className="text-lab-title font-bold">State changes</h2>
        <div className="max-w-xs">
          <PCStatusCard workstation={workstation(sampleStatus, 4)} onSelect={() => {
            setSampleStatus((current) => current === "available" ? "occupied" : "available");
            setMessage("Example Lab PC-04 status changed for preview.");
          }} />
        </div>
        <p className="text-body text-muted-foreground">Select PC-04 to change its example state. Reduced motion removes the color transition and preserves the same text and icon updates.</p>
      </section>
      <section className="space-y-4" aria-labelledby="feed-heading">
        <h2 id="feed-heading" className="text-lab-title font-bold">Feed freshness</h2>
        <div className="flex flex-col items-start gap-4 rounded-xl border border-border bg-card p-5">
          <LiveStatusIndicator state="ready" updatedAt={updatedAt} />
          <LiveStatusIndicator state="loading" />
          <LiveStatusIndicator state="error" />
          <LiveStatusIndicator state="paused" />
          <Button variant="outline" onClick={() => setUpdatedAt(Date.now())}>Refresh example timestamp</Button>
        </div>
      </section>
      <section className="space-y-4" aria-labelledby="actions-heading">
        <h2 id="actions-heading" className="text-lab-title font-bold">Action variants</h2>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => setMessage("Primary action preview selected.")}>Primary action</Button>
          <Button variant="secondary" onClick={() => setMessage("Secondary action preview selected.")}>Secondary action</Button>
          <Button variant="outline" onClick={() => setMessage("Outline action preview selected.")}>Outline action</Button>
          <Button variant="destructive" onClick={() => setMessage("Destructive styling preview selected. No reservation was changed.")}>Destructive example</Button>
          <Button disabled>Unavailable action</Button>
        </div>
      </section>
      <section className="space-y-4" aria-labelledby="type-heading">
        <h2 id="type-heading" className="text-lab-title font-bold">Typography</h2>
        <p className="text-card-title font-semibold">Plus Jakarta Sans · Campus reservations</p>
        <p lang="ko" className="text-card-title font-semibold">노토 산스 · 동서대학교 PC 예약</p>
        <p className="text-body tabular-nums">09:00 · 12:00 · 18:00 KST</p>
        <p className="text-caption font-semibold text-muted-foreground">Caption text is reserved for supporting metadata.</p>
      </section>
    </div>
  );
}
