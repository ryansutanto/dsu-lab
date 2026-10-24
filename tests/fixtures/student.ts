import { publicStatusFixture } from "./public-status";
import type { BookingContext, PersonalFeed } from "@/lib/bookings/validation";
export const studentId = "20000000-0000-4000-8000-000000000001";
export function bookingContextFixture(accountId = studentId): BookingContext {
  const workstations = publicStatusFixture();
  return { outcome: "success", account_id: accountId, server_now: "2026-10-24T00:30:00Z",
    window_start: "2026-10-24", window_end: "2026-10-31", date: "2026-10-25", duration_hours: 1, can_book: true, workstations,
    slots: workstations.flatMap((pc) => Array.from({ length: 24 }, (_, hour) => ({ computer_id: pc.computer_id,
      start_time: new Date(Date.parse("2026-10-25T00:00:00+09:00") + hour * 3_600_000).toISOString(),
      end_time: new Date(Date.parse("2026-10-25T00:00:00+09:00") + (hour + 1) * 3_600_000).toISOString(),
      availability: pc.effective_status === "maintenance" ? "maintenance" : hour >= 9 && hour < 18 ? "available" : "closed",
    }))),
  };
}
export function personalFeedFixture(accountId = studentId): PersonalFeed {
  return { outcome: "success", account_id: accountId, server_now: "2026-10-24T00:30:00Z", view: "upcoming", page: 1, page_size: 10,
    total: 1, reservations: [{ id: "40000000-0000-4000-8000-000000000001", computer_id: publicStatusFixture()[0].computer_id,
      lab_name: "Lab A", pc_number: 1, start_time: "2026-10-25T00:00:00Z", end_time: "2026-10-25T01:00:00Z",
      status: "confirmed", cancelled_at: null, cancellation_reason: null }] };
}
