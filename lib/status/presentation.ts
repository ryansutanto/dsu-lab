import { Bookmark, CheckCircle, Clock, UserX, Wrench } from "lucide-react";
import { cva } from "class-variance-authority";
import type { PCDisplayStatus, PublicPCStatus } from "@/types/domain";

export type PCViewer =
  | { kind: "guest" }
  | { kind: "authenticated"; ownsCurrentReservation: boolean };

export function getPCDisplayStatus(status: PublicPCStatus, viewer: PCViewer = { kind: "guest" }): PCDisplayStatus {
  if (status === "maintenance") return "maintenance";
  if ((status === "occupied" || status === "ending_soon") &&
      viewer.kind === "authenticated" && viewer.ownsCurrentReservation) return "your_reservation";
  return status;
}

export const statusPresentation = {
  available: { label: "Available", icon: CheckCircle },
  occupied: { label: "Occupied", icon: UserX },
  ending_soon: { label: "Ending Soon", icon: Clock },
  maintenance: { label: "Maintenance", icon: Wrench },
  your_reservation: { label: "Your Reservation", icon: Bookmark },
} satisfies Record<PCDisplayStatus, { label: string; icon: typeof CheckCircle }>;

export const statusVariants = cva("", {
  variants: {
    status: {
      available: "bg-status-available-bg text-status-available-fg border-status-available-border",
      occupied: "bg-status-occupied-bg text-status-occupied-fg border-status-occupied-border",
      ending_soon: "bg-status-ending-bg text-status-ending-fg border-status-ending-border",
      maintenance: "bg-status-maintenance-bg text-status-maintenance-fg border-status-maintenance-border",
      your_reservation: "bg-status-own-bg text-status-own-fg border-status-own-border",
    },
  },
});
