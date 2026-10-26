// Isolated UI/API transport fixture. Actual permissions and audit writes are
// tested independently in disposable PostgreSQL, not implemented by this fixture.
import { randomUUID } from "node:crypto";
const revokedAdmins = new Set();
const adminProfiles = new Set([
  "staff", "admin-maint", "admin-race", "admin-filters", "admin-audit", "admin-security",
  "admin-revoked", "admin-recovery", "admin-lost", "admin-accessible-light", "admin-accessible-dark", "admin-date-input",
].map((name) => `${name}@staff.example.test`));
const stores = new Map();
const day = (ms) => new Date(ms + 9 * 3_600_000).toISOString().slice(0, 10);
const add = (date, n) => new Date(Date.parse(date) + n * 86_400_000).toISOString().slice(0, 10);
const at = (date, hour) => new Date(Date.parse(`${date}T00:00:00+09:00`) + hour * 3_600_000).toISOString();
export function fixtureAdminRole(account) {
  return !revokedAdmins.has(account.email) && adminProfiles.has(account.email);
}
export function revokeFixtureAdmin(email) { revokedAdmins.add(email); }
function store(account) {
  if (!stores.has(account.id)) {
    const labs = Array.from({ length: 4 }, (_, index) => ({ id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`, name: `Lab ${String.fromCharCode(65 + index)}`, is_active: index !== 3 }));
    const computers = Array.from({ length: 16 }, (_, index) => ({ id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      lab_id: labs[Math.floor(index / 4)].id, pc_number: index % 4 + 1, operational_status: index % 4 === 3 ? "maintenance" : "active", is_active: index !== 15 }));
    const today = day(Date.now()), tomorrow = add(today, 1);
    const make = (email, pcIndex, start, end) => ({ id: randomUUID(), user_email_snapshot: email, account_deleted: false, computer_id: computers[pcIndex].id,
      lab_id: computers[pcIndex].lab_id, lab_name: labs[Math.floor(pcIndex / 4)].name, pc_number: computers[pcIndex].pc_number,
      start_time: start, end_time: end, status: "confirmed", cancelled_at: null, cancelled_by: null, cancelled_by_email: null,
      cancellation_reason: null, created_at: new Date(Date.now() - 86_400_000).toISOString(), updated_at: new Date(Date.now() - 86_400_000).toISOString() });
    const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    const rows = [make("alpha@students.example.test", 0, new Date(hour).toISOString(), new Date(hour + 3_600_000).toISOString()),
      make("beta@students.example.test", 0, at(tomorrow, 10), at(tomorrow, 11)),
      make("gamma@students.example.test", 1, at(add(today, -1), 10), at(add(today, -1), 11)),
      { ...make("delta@students.example.test", 9, at(tomorrow, 8), at(tomorrow, 9)), status: "cancelled", account_deleted: true,
        cancelled_at: new Date().toISOString(), cancellation_reason: "Legacy cancellation" }];
    for (let index = 0; index < 8; index++) rows.push(make(`student-${index}@students.example.test`, 4 + index % 4, at(add(today, 2 + Math.floor(index / 2)), 9 + index % 2 * 2), at(add(today, 2 + Math.floor(index / 2)), 10 + index % 2 * 2)));
    stores.set(account.id, { labs, computers, rows, raced: false });
  }
  return stores.get(account.id);
}
export function handleAdminFixture(path, body, account, send) {
  if (!["get_admin_inventory", "get_admin_reservation_ledger", "get_maintenance_conflicts", "set_computer_maintenance", "admin_cancel_booking"].includes(path)) return false;
  if (!account || !fixtureAdminRole(account)) { send(200, { outcome: "unauthorized" }); return true; }
  const data = store(account);
  const now = new Date().toISOString();
  if (path === "get_admin_inventory") send(200, { outcome: "success", account_id: account.id, server_now: now, labs: data.labs, computers: data.computers });
  else if (path === "get_admin_reservation_ledger") {
    const filters = { email: (body.p_email ?? "").trim().toLowerCase(), lab_id: body.p_lab_id ?? null, computer_id: body.p_computer_id ?? null,
      date_from: body.p_date_from ?? null, date_to: body.p_date_to ?? null, status: body.p_status ?? "all" };
    const page = body.p_page ?? 1;
    const rows = data.rows.filter((row) => (!filters.email || row.user_email_snapshot.toLowerCase().includes(filters.email)) &&
      (!filters.lab_id || row.lab_id === filters.lab_id) && (!filters.computer_id || row.computer_id === filters.computer_id) &&
      (filters.status === "all" || row.status === filters.status) && (!filters.date_from || Date.parse(row.end_time) > Date.parse(at(filters.date_from, 0))) &&
      (!filters.date_to || Date.parse(row.start_time) < Date.parse(at(add(filters.date_to, 1), 0))))
      .sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time) || a.id.localeCompare(b.id));
    send(200, { outcome: "success", account_id: account.id, server_now: now, filters, page, page_size: 10, total: rows.length, rows: rows.slice((page - 1) * 10, page * 10) });
  } else if (path === "get_maintenance_conflicts") send(200, data.rows.filter((row) => row.computer_id === body.p_computer_id && row.status === "confirmed" && Date.parse(row.end_time) > Date.now())
    .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time)).map((row) => ({ booking_id: row.id, user_email_snapshot: row.user_email_snapshot, start_time: row.start_time, end_time: row.end_time })));
  else if (path === "set_computer_maintenance") {
    const pc = data.computers.find((pc) => pc.id === body.p_computer_id);
    if (!pc) { send(200, { outcome: "not_found" }); return true; }
    if (body.p_maintenance && account.email.startsWith("admin-race") && !data.raced && pc.pc_number === 3) {
      data.raced = true;
      const template = data.rows[1];
      data.rows.push({ ...template, id: randomUUID(), user_email_snapshot: "late@students.example.test", computer_id: pc.id, lab_id: pc.lab_id, pc_number: pc.pc_number });
    }
    const count = data.rows.filter((row) => row.computer_id === pc.id && row.status === "confirmed" && Date.parse(row.end_time) > Date.now()).length;
    if (body.p_maintenance && count) send(200, { outcome: "maintenance_conflict", affected_reservations: count });
    else { pc.operational_status = body.p_maintenance ? "maintenance" : "active"; send(200, { outcome: "success" }); }
  } else {
    const row = data.rows.find((row) => row.id === body.p_booking_id);
    if (!row) send(200, { outcome: "not_found" });
    else if (row.status === "cancelled") send(200, { outcome: "already_cancelled" });
    else {
      Object.assign(row, { status: "cancelled", cancelled_at: now, cancelled_by: account.id, cancelled_by_email: account.email,
        cancellation_reason: body.p_reason?.trim() || null, updated_at: now });
      send(200, { outcome: "success", booking_id: row.id });
    }
  }
  return true;
}
