// Test transport only. Real constraints, privacy and races are verified in PostgreSQL.
import { randomUUID } from "node:crypto";
const byAccount = new Map();
const isoDay = (ms) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const addDays = (day, days) => new Date(Date.parse(day) + days * 86_400_000).toISOString().slice(0, 10);
const at = (day, hour) => new Date(Date.parse(`${day}T00:00:00+09:00`) + hour * 3_600_000).toISOString();
const inventory = () => Array.from({ length: 16 }, (_, index) => ({
  computer_id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  lab_id: `10000000-0000-4000-8000-${String(Math.floor(index / 4) + 1).padStart(12, "0")}`,
  lab_name: `Lab ${String.fromCharCode(65 + Math.floor(index / 4))}`, pc_number: index % 4 + 1,
  effective_status: index % 4 === 3 ? "maintenance" : "available", occupied_until: null,
}));
function store(account) {
  if (!byAccount.has(account.id)) {
    const rows = [];
    const pcs = inventory();
    const today = isoDay(Date.now());
    const make = (start, end, pc = pcs[0]) => ({ id: randomUUID(), computer_id: pc.computer_id, lab_name: pc.lab_name, pc_number: pc.pc_number,
      start_time: start, end_time: end, status: "confirmed", cancelled_at: null, cancellation_reason: null });
    if (account.email.startsWith("owner")) rows.push(make(new Date(Date.now() - 600_000).toISOString(), new Date(Date.now() + 2_400_000).toISOString()));
    if (account.email.startsWith("pages")) for (let index = 0; index < 12; index++) {
      const day = addDays(today, Math.floor(index / 4) + 1), hour = 9 + index % 4 * 2;
      rows.push(make(at(day, hour), at(day, hour + 1)));
    }
    byAccount.set(account.id, { rows, raced: false });
  }
  return byAccount.get(account.id);
}
const overlaps = (a, b, c, d) => Date.parse(a) < Date.parse(d) && Date.parse(c) < Date.parse(b);
export function handleBookingFixture(path, body, account, send) {
  if (!["get_student_booking_context", "get_my_reservations", "reserve_pc", "cancel_booking"].includes(path)) return false;
  if (!account) { send(401, { message: "fixture unauthorized" }); return true; }
  const { rows } = store(account);
  const today = isoDay(Date.now());
  const now = new Date().toISOString();
  const tomorrow = addDays(today, 1);
  const pcs = account.email.startsWith("empty") ? [] : inventory();
  if (path === "get_student_booking_context") {
    const day = body.p_date ?? today;
    if (day < today || day > addDays(today, 7)) { send(200, { outcome: "outside_booking_window" }); return true; }
    const duration = body.p_duration_hours;
    for (const pc of pcs) {
      const active = rows.find((row) => row.computer_id === pc.computer_id && row.status === "confirmed" && Date.parse(row.start_time) <= Date.now() && Date.parse(row.end_time) > Date.now());
      if (active) { pc.effective_status = "occupied"; pc.occupied_until = active.end_time; }
    }
    const slots = pcs.flatMap((pc) => Array.from({ length: 24 }, (_, hour) => {
      const start = at(day, hour), end = at(day, hour + duration);
      const conflict = rows.find((row) => row.status === "confirmed" && overlaps(start, end, row.start_time, row.end_time));
      const reserved = (pc.pc_number === 2 || (store(account).raced && pc.pc_number === 1)) && overlaps(start, end, at(tomorrow, 10), at(tomorrow, 11));
      return { computer_id: pc.computer_id, start_time: start, end_time: end,
        availability: pc.pc_number === 4 ? "maintenance" : Date.parse(start) <= Date.now() ? "past"
          : pc.lab_name === "Lab D" ? "no_schedule" : hour < 9 || hour + duration > 18 ? "closed"
          : reserved || conflict?.computer_id === pc.computer_id ? "reserved" : conflict ? "user_overlap" : "available" };
    }));
    send(200, { outcome: "success", account_id: account.id, server_now: now, window_start: today, window_end: addDays(today, 7), date: day,
      duration_hours: duration, can_book: account.email.endsWith("@students.example.test") && !account.email.startsWith("revoked"), workstations: pcs, slots });
  } else if (path === "get_my_reservations") {
    const view = body.p_view ?? "upcoming", page = body.p_page ?? 1;
    const matches = rows.filter((row) => view === "upcoming" ? row.status === "confirmed" && Date.parse(row.end_time) > Date.now() : row.status === "cancelled" || Date.parse(row.end_time) <= Date.now())
      .sort((a, b) => (view === "upcoming" ? 1 : -1) * (Date.parse(a.start_time) - Date.parse(b.start_time)));
    send(200, { outcome: "success", account_id: account.id, server_now: now, view, page, page_size: 10, total: matches.length, reservations: matches.slice((page - 1) * 10, page * 10) });
  } else if (path === "reserve_pc") {
    if (account.email.startsWith("race")) { store(account).raced = true; send(200, { outcome: "booking_conflict" }); return true; }
    if (!account.email.endsWith("@students.example.test") || account.email.startsWith("revoked")) { send(200, { outcome: "unauthorized" }); return true; }
    const pc = pcs.find((pc) => pc.computer_id === body.p_computer_id);
    if (!pc) { send(200, { outcome: "unavailable" }); return true; }
    if (pc.pc_number === 4) { send(200, { outcome: "maintenance" }); return true; }
    const end = new Date(Date.parse(body.p_start_time) + body.p_duration_hours * 3_600_000).toISOString();
    const conflict = rows.some((row) => row.status === "confirmed" && overlaps(body.p_start_time, end, row.start_time, row.end_time));
    if (conflict) { send(200, { outcome: "user_overlap" }); return true; }
    const row = { id: randomUUID(), computer_id: pc.computer_id, lab_name: pc.lab_name, pc_number: pc.pc_number, start_time: body.p_start_time,
      end_time: end, status: "confirmed", cancelled_at: null, cancellation_reason: null };
    rows.push(row); send(200, { outcome: "success", booking_id: row.id });
  } else {
    const row = rows.find((row) => row.id === body.p_booking_id);
    if (!row) send(200, { outcome: "not_found" });
    else if (row.status === "cancelled") send(200, { outcome: "already_cancelled" });
    else { row.status = "cancelled"; row.cancelled_at = now; row.cancellation_reason = body.p_reason?.trim() || null; send(200, { outcome: "success", booking_id: row.id }); }
  }
  return true;
}
