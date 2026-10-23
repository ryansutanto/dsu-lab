"use client";

import { useEffect, useState } from "react";
import { Clock, LoaderCircle, PauseCircle, Radio, WifiOff } from "lucide-react";
import { getFeedPresentation, type FeedMode, type FeedState } from "@/lib/status/feed";
import { formatSeoulTime, formatUpdateAge } from "@/lib/utils/time";
import { cn } from "@/lib/utils";

const modes = {
  loading: { icon: LoaderCircle, classes: "text-muted-foreground" },
  live: { icon: Radio, classes: "text-status-available-fg" },
  waiting: { icon: Clock, classes: "text-muted-foreground" },
  stale: { icon: Clock, classes: "text-status-ending-fg" },
  error: { icon: WifiOff, classes: "text-destructive" },
  paused: { icon: PauseCircle, classes: "text-muted-foreground" },
} satisfies Record<FeedMode, { icon: typeof Clock; classes: string }>;

export function LiveStatusIndicator({ state, updatedAt, className }: {
  state: FeedState; updatedAt?: number | null; className?: string;
}) {
  const [now, setNow] = useState<number | null>(null);
  const presentation = getFeedPresentation(state, updatedAt, now);
  useEffect(() => {
    if (!presentation.hasTimestamp) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [presentation.hasTimestamp]);
  const { icon: Icon, classes } = modes[presentation.mode];
  const timestamp = presentation.hasTimestamp ? updatedAt! : null;

  // A changing age is informational, not a live announcement. The enclosing
  // dashboard owns one concise polite region for meaningful status changes.
  return (
    <span data-slot="live-status-indicator" data-feed-state={presentation.mode} aria-live="off"
      className={cn("inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-1 text-body", className)}>
      <span className={cn("inline-flex min-w-0 max-w-full items-center gap-2 font-semibold", classes)}>
        <Icon className="size-4 shrink-0" aria-hidden="true" />{presentation.label}
      </span>
      {timestamp !== null && <>
        <span aria-hidden="true" className="text-muted-foreground">·</span>
        <time dateTime={new Date(timestamp).toISOString()} className="tabular-nums text-muted-foreground">
          {now === null ? `Updated at ${formatSeoulTime(timestamp)} KST` : formatUpdateAge(timestamp, now)}
        </time>
      </>}
    </span>
  );
}
