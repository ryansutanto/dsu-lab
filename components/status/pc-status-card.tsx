"use client";

import { getPCDisplayStatus, statusPresentation, statusVariants, type PCViewer } from "@/lib/status/presentation";
import { formatSeoulTime } from "@/lib/utils/time";
import { cn } from "@/lib/utils";
import type { PublicWorkstation } from "@/types/domain";

type PCStatusCardProps = {
  workstation: PublicWorkstation;
  viewer?: PCViewer;
  onSelect?: (computerId: string) => void;
  disabled?: boolean;
  disabledReason?: string;
  selected?: boolean;
  className?: string;
};

export function PCStatusCard({ workstation, viewer, onSelect, disabled = false,
  disabledReason, selected, className }: PCStatusCardProps) {
  const status = getPCDisplayStatus(workstation.effective_status, viewer);
  const { label, icon: Icon } = statusPresentation[status];
  const pcName = `PC-${String(workstation.pc_number).padStart(2, "0")}`;
  const hasReservation = ["occupied", "ending_soon", "your_reservation"].includes(status);
  const endTime = hasReservation && workstation.occupied_until
    ? formatSeoulTime(workstation.occupied_until) : null;
  const isDisabled = disabled || status === "maintenance";
  const unavailableMessage = status === "maintenance"
    ? "Booking unavailable during maintenance" : (disabledReason ?? "Selection unavailable");
  const timeLabel = hasReservation ? (endTime ? ` until ${endTime} KST` : ", end time unavailable") : "";
  const actionLabel = onSelect ? (isDisabled ? `, ${unavailableMessage}` : ", select to view reservation times") : "";
  const accessibleName = `${workstation.lab_name} ${pcName}, ${label}${timeLabel}${actionLabel}`;
  const content = <>
    <span className="text-caption font-semibold">{workstation.lab_name}</span>
    <span className="flex flex-wrap items-center justify-between gap-2">
      <span className="min-w-0 max-w-full text-card-title font-semibold tabular-nums">{pcName}</span>
      <Icon className="size-5 shrink-0" aria-hidden="true" />
    </span>
    <span className="text-body font-semibold">{label}</span>
    {hasReservation && (endTime ? <span className="text-caption tabular-nums">
      Until <time dateTime={workstation.occupied_until!}>{endTime}</time> KST
    </span> : <span className="text-caption">End time unavailable</span>)}
    {onSelect && isDisabled && <span className="text-caption">{unavailableMessage}</span>}
  </>;
  const classes = cn(
    "status-card flex min-h-12 min-w-0 flex-col gap-2 rounded-lg border-2 p-3 text-left break-words sm:p-4",
    statusVariants({ status }),
    onSelect && "min-w-11 w-full disabled:cursor-not-allowed enabled:hover:underline enabled:hover:decoration-1 enabled:hover:underline-offset-4",
    selected && "outline-2 outline-offset-2 outline-ring",
    className,
  );

  // Occupied PCs remain interactive so future slots can still be inspected.
  // Maintenance is genuinely disabled. Display-only status uses an article,
  // not a focusable fake button. Never put an interactive child inside the card.
  return onSelect
    ? <button type="button" data-slot="pc-status-card" data-status={status} disabled={isDisabled}
        aria-label={accessibleName} aria-pressed={selected} className={classes}
        onClick={() => onSelect(workstation.computer_id)}>{content}</button>
    : <article data-slot="pc-status-card" data-status={status} aria-label={accessibleName} className={classes}>{content}</article>;
}
