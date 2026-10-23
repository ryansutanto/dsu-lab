import { statusPresentation, statusVariants } from "@/lib/status/presentation";
import type { PCDisplayStatus } from "@/types/domain";
import { cn } from "@/lib/utils";

export function StatusBadge({ status, className }: { status: PCDisplayStatus; className?: string }) {
  const { label, icon: Icon } = statusPresentation[status];
  return (
    <span data-status={status} className={cn("inline-flex max-w-full items-center gap-2 rounded-md border px-2.5 py-1 text-body font-semibold", statusVariants({ status }), className)}>
      <Icon className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0">{label}</span>
    </span>
  );
}
