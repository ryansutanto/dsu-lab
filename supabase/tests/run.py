"""Real PostgreSQL integration tests, including independent concurrent sessions.

Uses only Python's standard library and docker's psql client. JWT claims and the
minimal auth.users fixture stand in for Supabase Auth, not for PostgreSQL/RLS.
"""

import json
import subprocess
import sys
import unittest

CONTAINER = sys.argv.pop(1)
STUDENT = "20000000-0000-4000-8000-000000000001"
OTHER = "20000000-0000-4000-8000-000000000002"
ADMIN = "20000000-0000-4000-8000-000000000003"
UNKNOWN = "20000000-0000-4000-8000-000000000004"


def quote(value):
    return "'" + str(value).replace("'", "''") + "'"


def command():
    return ["docker", "exec", "-i", CONTAINER, "psql", "-X", "-qAt",
            "-U", "postgres", "-v", "ON_ERROR_STOP=1"]


def context(actor=None, role=None):
    if actor:
        return f"SET ROLE authenticated; SET request.jwt.claim.sub = {quote(actor)};\n"
    if role:
        return f"SET ROLE {role}; SET request.jwt.claim.sub = '';\n"
    return ""


def sql(statement, actor=None, role=None, check=True):
    result = subprocess.run(command(), input=context(actor, role) + statement,
                            text=True, capture_output=True, timeout=25)
    if check and result.returncode:
        raise AssertionError(result.stderr + "\nSQL: " + statement)
    return result.stdout.strip() if check else result


class FoundationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Checked before test fixtures mutate defaults; seed ran twice already.
        assert sql("SELECT count(*) FROM public.labs") == "4"
        assert sql("SELECT count(*) FROM public.computers") == "16"
        assert sql("SELECT count(*) FROM public.lab_schedules") == "28"
        assert sql("SELECT cardinality(allowed_email_domains) FROM app_private.reservation_settings") == "0"
        cls.pcs = json.loads(sql("""SELECT jsonb_object_agg(l.name || '-' || c.pc_number, c.id)
            FROM public.computers c JOIN public.labs l ON l.id = c.lab_id"""))
        cls.today = sql("SELECT (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date")

    def setUp(self):
        sql(f"""
          TRUNCATE public.bookings, public.users, auth.users;
          UPDATE public.labs SET is_active = true;
          UPDATE public.computers SET is_active = true, operational_status = 'active';
          DELETE FROM public.lab_schedules;
          INSERT INTO public.lab_schedules (lab_id, day_of_week, open_time, close_time)
            SELECT id, d, '09:00', '18:00' FROM public.labs CROSS JOIN generate_series(0,6) d;
          UPDATE app_private.reservation_settings SET
            allowed_email_domains = ARRAY['students.example.test'],
            max_future_bookings_per_user = NULL;
          INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data) VALUES
            ('{STUDENT}', 'one@students.example.test', now(), '{{"role":"admin"}}'),
            ('{OTHER}', 'two@students.example.test', now(), '{{}}'),
            ('{ADMIN}', 'staff@example.test', now(), '{{}}');
          INSERT INTO public.users (id, email, role) VALUES ('{ADMIN}', 'staff@example.test', 'admin');
        """)

    def pc(self, label="Lab A-1"):
        return quote(self.pcs[label])

    def at(self, day=1, hour=10, minute=0):
        return f"((DATE '{self.today}' + {day} + TIME '{hour:02}:{minute:02}') AT TIME ZONE 'Asia/Seoul')"

    def reserve_expr(self, label="Lab A-1", day=1, hour=10, duration=1, minute=0):
        return f"public.reserve_pc({self.pc(label)}, {self.at(day,hour,minute)}, {duration})"

    def reserve(self, actor=STUDENT, **kwargs):
        return json.loads(sql("SELECT " + self.reserve_expr(**kwargs), actor))

    def expect(self, outcome, actor=STUDENT, **kwargs):
        result = self.reserve(actor, **kwargs)
        self.assertEqual(result["outcome"], outcome, result)
        return result

    def rpc(self, expression, actor=STUDENT):
        return json.loads(sql("SELECT " + expression, actor))

    def denied(self, statement, actor=None, role=None):
        result = sql(statement, actor, role, check=False)
        self.assertNotEqual(result.returncode, 0, statement)
        self.assertIn("permission denied", result.stderr.lower())

    def insert_booking(self, user=STUDENT, label="Lab A-1", day=1, hour=10, duration=1):
        return f"""INSERT INTO public.bookings
          (user_id,user_email_snapshot,computer_id,start_time,end_time)
          VALUES ('{user}', 'snapshot@example.test', {self.pc(label)},
            {self.at(day,hour)}, {self.at(day,hour)} + INTERVAL '{duration} hours') RETURNING id"""

    def race(self, first, second, actor_one=STUDENT, actor_two=OTHER, raw=False):
        """Hold the first transaction open after its mutation, then issue a second.

        The output marker proves the first mutation happened before starting the
        competitor; a short pg_sleep keeps its locks held across independent psql
        sessions. Assert on committed rows as well as returned outcomes.
        """
        proc = subprocess.Popen(command(), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                stderr=subprocess.PIPE, text=True)
        script = "BEGIN;\n" + ("" if raw else context(actor_one))
        script += first + ";\nSELECT 'lock-held';\nSELECT pg_sleep(1);\nCOMMIT;\n"
        try:
            proc.stdin.write(script)
            proc.stdin.close()
            first_output = []
            for line in proc.stdout:
                if line.strip() == "lock-held":
                    break
                first_output.append(line.strip())
            else:
                self.fail("First transaction failed: " + proc.stderr.read())
            second_result = sql(second, None if raw else actor_two, check=not raw)
            rest = proc.stdout.read()
            error = proc.stderr.read()
            self.assertEqual(proc.wait(timeout=10), 0, error + rest)
            return first_output[0], second_result
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
            proc.stdout.close()
            proc.stderr.close()

    def test_seed_inventory_and_public_contract(self):
        rows = json.loads(sql("SELECT jsonb_agg(s) FROM public.get_public_pc_status() s", role="anon"))
        self.assertEqual(len(rows), 16)
        for row in rows:
            self.assertEqual(set(row), {"computer_id", "lab_id", "lab_name", "pc_number",
                                        "effective_status", "occupied_until"})
            self.assertEqual(row["effective_status"], "available")

    def test_anonymous_privileges(self):
        for statement in ["SELECT * FROM public.users", "SELECT * FROM public.bookings",
                          "SELECT * FROM app_private.reservation_settings",
                          "SELECT " + self.reserve_expr(),
                          f"SELECT public.cancel_booking('{UNKNOWN}')",
                          f"SELECT public.admin_cancel_booking('{UNKNOWN}')",
                          f"SELECT public.get_maintenance_conflicts({self.pc()})",
                          f"SELECT public.set_computer_maintenance({self.pc()},true)"]:
            with self.subTest(statement=statement):
                self.denied(statement, role="anon")

    def test_signup_domains_expose_only_authoritative_configuration(self):
        for role in ["anon", "authenticated"]:
            self.assertEqual(json.loads(sql("SELECT to_json(public.get_signup_email_domains())", role=role)),
                             ["students.example.test"])
        sql("UPDATE app_private.reservation_settings SET allowed_email_domains = ARRAY['Students.Example.Test', 'students.example.test']")
        self.assertEqual(json.loads(sql("SELECT to_json(public.get_signup_email_domains())", role="anon")),
                         ["students.example.test"])
        sql("UPDATE app_private.reservation_settings SET allowed_email_domains = '{}'")
        self.assertEqual(sql("SELECT to_json(public.get_signup_email_domains())", role="anon"), "[]")

    def booking_context(self, day=1, duration=1, actor=STUDENT):
        return self.rpc(f"public.get_student_booking_context(DATE '{self.today}' + {day}, {duration})", actor)

    def test_student_context_privacy_window_and_hours(self):
        self.denied("SELECT public.get_student_booking_context()", role="anon")
        self.denied("SELECT public.get_my_reservations()", role="anon")
        self.assertEqual(self.booking_context(actor=UNKNOWN)["outcome"], "unauthorized")
        result = self.booking_context()
        self.assertEqual(result["outcome"], "success")
        self.assertEqual(result["account_id"], STUDENT)
        self.assertEqual(len(result["workstations"]), 16)
        self.assertEqual(len(result["slots"]), 384)
        self.assertTrue(result["can_book"])
        for slot in result["slots"]:
            self.assertEqual(set(slot), {"computer_id", "start_time", "end_time", "availability"})
        slots = [s for s in result["slots"] if s["computer_id"] == self.pcs['Lab A-1']]
        self.assertEqual([s["availability"] for s in slots], ["closed"] * 9 + ["available"] * 9 + ["closed"] * 6)
        self.assertEqual(self.booking_context(day=7)["outcome"], "success")
        for day in [-1, 8]: self.assertEqual(self.booking_context(day=day)["outcome"], "outside_booking_window")
        self.assertEqual(self.booking_context(duration=3)["outcome"], "invalid_duration")

    def test_student_slots_reflect_duration_overlap_maintenance_and_schedule(self):
        self.expect("success", actor=OTHER, hour=10, duration=2)
        self.expect("success", label="Lab B-1", hour=14)
        sql(f"UPDATE public.computers SET operational_status = 'maintenance' WHERE id = {self.pc('Lab A-4')}")
        result = self.booking_context(duration=2)
        slots = lambda label: [s["availability"] for s in result["slots"] if s["computer_id"] == self.pcs[label]]
        self.assertEqual(slots('Lab A-1')[9:12], ["reserved", "reserved", "reserved"])
        self.assertEqual(slots('Lab A-2')[13:15], ["user_overlap", "user_overlap"])
        self.assertEqual(slots('Lab A-2')[17], "closed")
        self.assertEqual(set(slots('Lab A-4')), {"maintenance"})
        sql("DELETE FROM public.lab_schedules")
        self.assertEqual({s["availability"] for s in self.booking_context()["slots"]}, {"no_schedule", "maintenance"})

    def test_student_context_excludes_inactive_inventory_and_keeps_revoked_accounts_readable(self):
        sql(f"UPDATE public.computers SET is_active = false WHERE id = {self.pc()}")
        result = self.booking_context()
        self.assertEqual(len(result["workstations"]), 15)
        self.assertEqual(len(result["slots"]), 360)
        sql("UPDATE app_private.reservation_settings SET allowed_email_domains = '{}'")
        self.assertFalse(self.booking_context()["can_book"])

    def test_personal_feed_is_owner_only_even_for_admin_and_retains_cancelled_history(self):
        own = self.expect("success")
        self.expect("success", actor=OTHER, label="Lab B-1")
        result = self.rpc("public.get_my_reservations()")
        self.assertEqual(result["total"], 1)
        self.assertEqual(result["reservations"][0]["id"], own["booking_id"])
        self.assertEqual(set(result["reservations"][0]), {"id", "computer_id", "lab_name", "pc_number", "start_time", "end_time", "status", "cancelled_at", "cancellation_reason"})
        self.assertEqual(self.rpc("public.get_my_reservations()", ADMIN)["total"], 0)
        self.assertEqual(self.rpc("public.get_my_reservations()", UNKNOWN)["outcome"], "unauthorized")
        self.rpc(f"public.cancel_booking('{own['booking_id']}', 'Changed plans')")
        self.assertEqual(self.rpc("public.get_my_reservations()")["total"], 0)
        history = self.rpc("public.get_my_reservations('history', 1)")
        self.assertEqual(history["total"], 1)
        self.assertEqual(history["reservations"][0]["cancellation_reason"], 'Changed plans')
        self.assertEqual(history["reservations"][0]["status"], 'cancelled')

    def test_personal_feed_paginates_deterministically_and_includes_inactive_labels(self):
        for day in range(1, 4):
            for hour in [9, 11, 13, 15]: self.expect('success', day=day, hour=hour)
        first = self.rpc("public.get_my_reservations('upcoming', 1)")
        second = self.rpc("public.get_my_reservations('upcoming', 2)")
        self.assertEqual(first['total'], 12)
        self.assertEqual(len(first['reservations']), 10)
        self.assertEqual(len(second['reservations']), 2)
        self.assertLess(first['reservations'][-1]['start_time'], second['reservations'][0]['start_time'])
        sql(f"UPDATE public.computers SET is_active = false WHERE id = {self.pc()}")
        self.assertEqual(self.rpc("public.get_my_reservations()")['reservations'][0]['lab_name'], 'Lab A')
        self.assertEqual(self.rpc("public.get_my_reservations('invalid', 1)")['outcome'], 'invalid_request')
        self.assertEqual(self.rpc("public.get_my_reservations('upcoming', 0)")['outcome'], 'invalid_request')

    def admin_ledger(self, arguments="", actor=ADMIN):
        return self.rpc(f"public.get_admin_reservation_ledger({arguments})", actor)

    def test_admin_reads_require_current_database_membership(self):
        self.denied("SELECT public.get_admin_inventory()", role="anon")
        self.denied("SELECT public.get_admin_reservation_ledger()", role="anon")
        for actor in [STUDENT, OTHER, UNKNOWN]:
            self.assertEqual(self.rpc("public.get_admin_inventory()", actor), {"outcome": "unauthorized"})
            self.assertEqual(self.admin_ledger(actor=actor), {"outcome": "unauthorized"})
        sql(f"UPDATE public.users SET role = 'student' WHERE id = '{ADMIN}'")
        self.assertEqual(self.admin_ledger(), {"outcome": "unauthorized"})
        self.assertEqual(self.rpc("public.get_admin_inventory()", ADMIN), {"outcome": "unauthorized"})

    def test_admin_inventory_includes_inactive_workstations_and_operational_state(self):
        sql(f"UPDATE public.computers SET is_active = false, operational_status = 'maintenance' WHERE id = {self.pc()}")
        sql("UPDATE public.labs SET is_active = false WHERE name = 'Lab A'")
        result = self.rpc("public.get_admin_inventory()", ADMIN)
        self.assertEqual(result['account_id'], ADMIN)
        self.assertEqual(len(result['computers']), 16)
        self.assertEqual(len(result['labs']), 4)
        pc = next(pc for pc in result['computers'] if pc['id'] == self.pcs['Lab A-1'])
        self.assertFalse(pc['is_active'])
        self.assertEqual(pc['operational_status'], 'maintenance')
        self.assertEqual(set(pc), {'id', 'lab_id', 'pc_number', 'operational_status', 'is_active'})
        self.assertFalse(next(lab for lab in result['labs'] if lab['name'] == 'Lab A')['is_active'])

    def test_admin_ledger_filters_search_literally_and_retain_audit(self):
        own = self.expect('success', hour=10)
        other = self.expect('success', actor=OTHER, label='Lab B-2', hour=12, duration=2)
        self.assertEqual(self.admin_ledger()['total'], 2)
        self.assertEqual(self.admin_ledger("p_email => 'ONE@STUDENTS.EXAMPLE.TEST'")['total'], 1)
        lab = sql("SELECT id FROM public.labs WHERE name = 'Lab B'")
        self.assertEqual(self.admin_ledger(f"p_lab_id => '{lab}', p_computer_id => {self.pc('Lab B-2')}")['rows'][0]['id'], other['booking_id'])
        sql(f"UPDATE public.bookings SET user_email_snapshot = 'percent_100@example.test' WHERE id = '{own['booking_id']}'")
        self.assertEqual(self.admin_ledger("p_email => '_' ")['total'], 1)
        self.assertEqual(self.admin_ledger("p_email => '%'")['total'], 0)
        self.rpc(f"public.admin_cancel_booking('{other['booking_id']}', 'Lab repair')", ADMIN)
        cancelled = self.admin_ledger("p_status => 'cancelled'")
        self.assertEqual(cancelled['total'], 1)
        row = cancelled['rows'][0]
        self.assertEqual(row['cancelled_by'], ADMIN)
        self.assertEqual(row['cancelled_by_email'], 'staff@example.test')
        self.assertEqual(row['cancellation_reason'], 'Lab repair')
        self.assertIsNotNone(row['cancelled_at'])
        self.assertNotIn('user_id', row)
        self.assertEqual(self.admin_ledger("p_status => 'confirmed'")['total'], 1)
        self.assertEqual(self.admin_ledger("p_status => 'invalid'")['outcome'], 'invalid_request')

    def test_admin_ledger_uses_inclusive_seoul_dates_and_interval_overlap(self):
        sql(self.insert_booking(day=1, hour=23, duration=2))
        day_two = f"DATE '{self.today}' + 2"
        self.assertEqual(self.admin_ledger(f"p_date_from => {day_two}, p_date_to => {day_two}")['total'], 1)
        day_three = f"DATE '{self.today}' + 3"
        self.assertEqual(self.admin_ledger(f"p_date_from => {day_three}")['total'], 0)
        self.assertEqual(self.admin_ledger(f"p_date_to => DATE '{self.today}'")['total'], 0)
        self.assertEqual(self.admin_ledger(f"p_date_from => {day_three}, p_date_to => {day_two}")['outcome'], 'invalid_request')

    def test_admin_ledger_pagination_and_ended_force_cancellation(self):
        for day in range(1, 4):
            for hour in [9, 11, 13, 15]: self.expect('success', day=day, hour=hour)
        first = self.admin_ledger()
        second = self.admin_ledger("p_page => 2")
        self.assertEqual(first['total'], 12)
        self.assertEqual(len(first['rows']), 10)
        self.assertEqual(len(second['rows']), 2)
        self.assertGreater(first['rows'][-1]['start_time'], second['rows'][0]['start_time'])
        ended = sql(self.insert_booking(day=-1, hour=10))
        self.assertEqual(self.rpc(f"public.admin_cancel_booking('{ended}', 'Audit correction')", ADMIN)['outcome'], 'success')
        self.assertEqual(sql(f"SELECT cancellation_reason FROM public.bookings WHERE id = '{ended}'"), 'Audit correction')

    def test_admin_ledger_keeps_deleted_student_and_actor_history(self):
        booking = self.expect('success')
        self.rpc(f"public.admin_cancel_booking('{booking['booking_id']}', 'Retained reason')", ADMIN)
        sql(f"DELETE FROM auth.users WHERE id IN ('{STUDENT}', '{ADMIN}'); UPDATE public.users SET role = 'admin' WHERE id = '{OTHER}'")
        row = self.admin_ledger(actor=OTHER)['rows'][0]
        self.assertTrue(row['account_deleted'])
        self.assertEqual(row['user_email_snapshot'], 'one@students.example.test')
        self.assertIsNone(row['cancelled_by'])
        self.assertIsNone(row['cancelled_by_email'])
        self.assertEqual(row['cancellation_reason'], 'Retained reason')

    def test_profile_provisioning_ignores_metadata_role(self):
        self.assertEqual(sql("SELECT role FROM public.users", STUDENT), "student")
        self.assertEqual(sql("SELECT count(*) FROM public.users", STUDENT), "1")

    def test_unverified_disallowed_and_subdomain_signups(self):
        for address, verified in [("bad@other.test", "now()"),
                                  ("bad@sub.students.example.test", "now()"),
                                  ("bad@students.example.test", "NULL")]:
            sql(f"DELETE FROM auth.users WHERE id = '{UNKNOWN}'; INSERT INTO auth.users "
                f"(id,email,email_confirmed_at) VALUES ('{UNKNOWN}',{quote(address)},{verified})")
            self.assertEqual(sql(f"SELECT count(*) FROM public.users WHERE id = '{UNKNOWN}'"), "0")
            self.expect("unauthorized", actor=UNKNOWN)

    def test_confirmation_creates_profile_and_email_change_rechecks_eligibility(self):
        sql(f"INSERT INTO auth.users(id,email) VALUES ('{UNKNOWN}','late@students.example.test')")
        self.expect("unauthorized", actor=UNKNOWN)
        sql(f"UPDATE auth.users SET email_confirmed_at = now() WHERE id = '{UNKNOWN}'")
        self.expect("success", actor=UNKNOWN)
        sql(f"UPDATE auth.users SET email = 'late@other.test' WHERE id = '{UNKNOWN}'")
        self.expect("unauthorized", actor=UNKNOWN, hour=12)
        self.assertEqual(sql("SELECT email FROM public.users", UNKNOWN), "late@other.test")

    def test_empty_allowlist_and_domain_revocation_fail_closed(self):
        sql("UPDATE app_private.reservation_settings SET allowed_email_domains = '{}'")
        self.expect("unauthorized")
        sql("UPDATE app_private.reservation_settings SET allowed_email_domains = ARRAY['STUDENTS.EXAMPLE.TEST']")
        self.expect("success")

    def test_banned_and_missing_auth_identity(self):
        self.expect("unauthorized", actor=UNKNOWN)
        sql(f"UPDATE auth.users SET banned_until = now() + INTERVAL '1 day' WHERE id = '{STUDENT}'")
        self.expect("unauthorized")
        result = json.loads(sql("SELECT " + self.reserve_expr(), role="authenticated"))
        self.assertEqual(result["outcome"], "unauthorized")

    def test_soft_deleted_accounts_lose_private_access_with_existing_jwt_identity(self):
        booking = self.expect("success")["booking_id"]
        # Model Auth soft deletion while retaining the original JWT sub, verified
        # timestamp and admin profile. A valid old JWT must grant no private access.
        sql(f"UPDATE auth.users SET deleted_at=now() WHERE id IN ('{STUDENT}','{ADMIN}')")
        for actor in [STUDENT, ADMIN]:
            with self.subTest(actor=actor):
                self.assertEqual(sql("SELECT count(*) FROM public.users", actor), "0")
                self.assertEqual(sql("SELECT count(*) FROM public.bookings", actor), "0")
                for expression in ["public.get_student_booking_context()", "public.get_my_reservations()",
                                   "public.get_admin_inventory()", "public.get_admin_reservation_ledger()",
                                   self.reserve_expr(hour=12), f"public.cancel_booking('{booking}')",
                                   f"public.admin_cancel_booking('{booking}')",
                                   f"public.set_computer_maintenance({self.pc()},true)"]:
                    self.assertEqual(self.rpc(expression, actor)["outcome"], "unauthorized")
                result = sql(f"SELECT * FROM public.get_maintenance_conflicts({self.pc()})", actor, check=False)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("Admin access required", result.stderr)
        self.assertEqual(sql(f"SELECT status FROM public.bookings WHERE id='{booking}'"), "confirmed")

    def test_no_direct_writes_role_escalation_or_helper_bypass(self):
        for statement in [f"UPDATE public.users SET role='admin' WHERE id='{STUDENT}'",
                          self.insert_booking(), "DELETE FROM public.bookings",
                          "UPDATE public.computers SET operational_status='maintenance'",
                          "UPDATE public.lab_schedules SET is_closed=true",
                          "UPDATE app_private.reservation_settings SET allowed_email_domains=ARRAY['evil.test']",
                          f"SELECT app_private.cancel_reservation('{UNKNOWN}',NULL,true)",
                          "CREATE FUNCTION public.evil() RETURNS int LANGUAGE sql AS 'SELECT 1'"]:
            with self.subTest(statement=statement):
                self.denied(statement, STUDENT)

    def test_own_bookings_and_admin_ledger_rls(self):
        one = self.expect("success")
        two = self.expect("success", actor=OTHER, label="Lab A-2")
        self.assertEqual(sql("SELECT id FROM public.bookings", STUDENT), one["booking_id"])
        self.assertEqual(sql("SELECT id FROM public.bookings", OTHER), two["booking_id"])
        self.assertEqual(sql("SELECT count(*) FROM public.bookings", ADMIN), "2")
        self.assertEqual(sql(f"SELECT count(*) FROM public.bookings WHERE id='{one['booking_id']}'", OTHER), "0")

    def test_client_privilege_matrix_keeps_all_writes_rpc_only(self):
        # Staff and students share the authenticated SQL role. Membership grants
        # privileged RPC access, never direct table writes, including TRUNCATE.
        for role in ["anon", "authenticated"]:
            privileges = json.loads(sql(f"""SELECT COALESCE(jsonb_agg(jsonb_build_object(
              'table', t, 'privilege', p)), '[]'::jsonb) FROM
              unnest(ARRAY['users','labs','computers','lab_schedules','bookings']) t
              CROSS JOIN unnest(ARRAY['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
              WHERE has_table_privilege('{role}', 'public.' || t, p)"""))
            self.assertEqual(privileges, [], role)
            self.assertEqual(sql(f"SELECT has_schema_privilege('{role}', 'public', 'CREATE')"), "f")
            self.assertEqual(sql(f"SELECT has_table_privilege('{role}', 'app_private.reservation_settings', 'SELECT')"), "f")
        rpc_names = ["get_public_pc_status", "get_signup_email_domains", "get_student_booking_context",
                     "get_my_reservations", "get_admin_inventory", "get_admin_reservation_ledger",
                     "reserve_pc", "cancel_booking", "admin_cancel_booking", "get_maintenance_conflicts",
                     "set_computer_maintenance"]
        for role in ["anon", "authenticated"]:
            granted = json.loads(sql(f"""SELECT jsonb_agg(p.proname ORDER BY p.proname)
              FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
              WHERE n.nspname='public' AND p.proname IN ({','.join(map(quote, rpc_names))})
              AND has_function_privilege('{role}', p.oid, 'EXECUTE')"""))
            expected = rpc_names if role == "authenticated" else ["get_public_pc_status", "get_signup_email_domains"]
            self.assertEqual(granted, sorted(expected), role)

    def test_profile_rls_and_banned_sessions_lose_private_reads(self):
        self.expect("success")
        self.assertEqual(sql("SELECT id FROM public.users", STUDENT), STUDENT)
        self.assertEqual(sql(f"SELECT count(*) FROM public.users WHERE id='{OTHER}'", STUDENT), "0")
        self.assertEqual(sql("SELECT count(*) FROM public.users", ADMIN), "3")
        sql(f"UPDATE auth.users SET banned_until=now()+INTERVAL '1 day' WHERE id IN ('{STUDENT}','{ADMIN}')")
        for actor in [STUDENT, ADMIN]:
            self.assertEqual(sql("SELECT count(*) FROM public.users", actor), "0")
            self.assertEqual(sql("SELECT count(*) FROM public.bookings", actor), "0")
            self.assertEqual(self.rpc("public.get_student_booking_context()", actor)["outcome"], "unauthorized")
            self.assertEqual(self.rpc("public.get_my_reservations()", actor)["outcome"], "unauthorized")
        self.assertEqual(self.rpc("public.get_admin_inventory()", ADMIN)["outcome"], "unauthorized")
        self.assertEqual(self.rpc("public.get_admin_reservation_ledger()", ADMIN)["outcome"], "unauthorized")

    def test_nonadmin_operations_reject_manual_calls(self):
        booking = self.expect("success")["booking_id"]
        self.assertEqual(self.rpc(f"public.admin_cancel_booking('{booking}')")["outcome"], "unauthorized")
        self.assertEqual(self.rpc(f"public.set_computer_maintenance({self.pc()},true)")["outcome"], "unauthorized")
        result = sql(f"SELECT * FROM public.get_maintenance_conflicts({self.pc()})", STUDENT, check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Admin access required", result.stderr)

    def test_admin_revocation_takes_effect_without_new_jwt(self):
        booking = self.expect("success")["booking_id"]
        sql(f"UPDATE public.users SET role='student' WHERE id='{ADMIN}'")
        self.assertEqual(self.rpc(f"public.admin_cancel_booking('{booking}')", ADMIN)["outcome"], "unauthorized")
        self.assertEqual(self.rpc(f"public.set_computer_maintenance({self.pc()},true)", ADMIN)["outcome"], "unauthorized")

    def test_unsupported_isolation_levels_fail_safely(self):
        for isolation in ["REPEATABLE READ", "SERIALIZABLE"]:
            for expression in [self.reserve_expr(), f"public.cancel_booking('{UNKNOWN}')",
                               f"public.set_computer_maintenance({self.pc()},true)"]:
                with self.subTest(isolation=isolation, expression=expression):
                    result = sql(f"BEGIN ISOLATION LEVEL {isolation}; SELECT {expression}; COMMIT;", ADMIN, check=False)
                    self.assertNotEqual(result.returncode, 0)
                    self.assertIn("READ COMMITTED", result.stderr)
        self.assertEqual(sql("SELECT count(*) FROM public.bookings"), "0")

    def test_valid_one_and_two_hours_and_seoul_hour_boundary(self):
        self.expect("success", duration=2)
        # Seoul 13:00 is UTC 04:00; policy must not depend on session timezone.
        result = json.loads(sql("SET TIME ZONE 'America/New_York'; SELECT " +
                                self.reserve_expr(hour=13), STUDENT))
        self.assertEqual(result["outcome"], "success")
        self.assertEqual(sql("SELECT count(*) FROM public.bookings"), "2")

    def test_invalid_times_and_durations(self):
        self.expect("invalid_time", day=-1)
        self.expect("invalid_time", minute=30)
        self.expect("invalid_duration", duration=3)
        self.expect("invalid_duration", duration=0)
        for timestamp in ["NULL", "'infinity'::timestamptz", "'-infinity'::timestamptz"]:
            self.assertEqual(self.rpc(f"public.reserve_pc({self.pc()}, {timestamp}, 1)")["outcome"], "invalid_time")
        self.assertEqual(self.rpc(f"public.reserve_pc({self.pc()}, {self.at()}, NULL)")["outcome"], "invalid_duration")

    def test_calendar_window_inclusive_seventh_date(self):
        self.expect("success", day=7, hour=16, duration=2)
        self.expect("outside_booking_window", day=8)

    def test_operating_hours_boundaries_closed_and_missing(self):
        self.expect("outside_operating_hours", hour=8)
        self.expect("outside_operating_hours", hour=17, duration=2)
        self.expect("success", hour=16, duration=2)
        sql("UPDATE public.lab_schedules SET is_closed=true")
        self.expect("outside_operating_hours", label="Lab A-2")
        sql("DELETE FROM public.lab_schedules")
        self.expect("no_operating_hours", label="Lab A-2")

    def test_midnight_closing_and_no_overnight_schedules(self):
        sql("UPDATE public.lab_schedules SET close_time='24:00'")
        self.expect("success", hour=23)
        result = sql("UPDATE public.lab_schedules SET close_time='08:00'", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("check constraint", result.stderr)

    def test_inactive_and_maintenance_computers(self):
        self.assertEqual(self.rpc(f"public.set_computer_maintenance({self.pc()},true)", ADMIN)["outcome"], "success")
        self.expect("maintenance")
        sql(f"UPDATE public.computers SET is_active=false WHERE id={self.pc()}")
        self.expect("unavailable")
        self.assertEqual(sql("SELECT count(*) FROM public.get_public_pc_status()", role="anon"), "15")
        sql("UPDATE public.labs SET is_active=false WHERE name='Lab B'")
        self.expect("unavailable", label="Lab B-1")
        self.assertEqual(sql("SELECT count(*) FROM public.get_public_pc_status()", role="anon"), "11")

    def test_overlap_and_half_open_adjacency(self):
        self.expect("success")
        self.expect("booking_conflict", actor=OTHER)
        self.expect("user_overlap", label="Lab A-2")
        self.expect("success", actor=OTHER, hour=11)

    def test_continuous_usage_both_directions_and_bridged_chain(self):
        self.expect("success", hour=10)
        self.expect("success", hour=12)
        self.expect("usage_limit", hour=11)
        self.expect("booking_conflict", hour=9, duration=2)
        # A valid two-hour touching chain cannot grow at either end.
        self.expect("success", label="Lab A-2", day=2, hour=11)
        self.expect("success", label="Lab A-2", day=2, hour=12)
        self.expect("usage_limit", label="Lab A-2", day=2, hour=10)
        self.expect("usage_limit", label="Lab A-2", day=2, hour=13)

    def test_configurable_future_booking_quota(self):
        sql("UPDATE app_private.reservation_settings SET max_future_bookings_per_user=1")
        booking = self.expect("success")["booking_id"]
        self.expect("usage_limit", label="Lab A-2", hour=12)
        self.rpc(f"public.cancel_booking('{booking}')")
        self.expect("success", label="Lab A-2", hour=12)

    def test_student_cancellation_ownership_audit_and_slot_reuse(self):
        booking = self.expect("success")["booking_id"]
        self.assertEqual(self.rpc(f"public.cancel_booking('{booking}')", OTHER)["outcome"], "not_found")
        self.assertEqual(self.rpc(f"public.cancel_booking('{UNKNOWN}')", OTHER)["outcome"], "not_found")
        self.assertEqual(self.rpc(f"public.cancel_booking('{booking}','Changed plans')")["outcome"], "success")
        audit = json.loads(sql(f"SELECT to_jsonb(b) FROM public.bookings b WHERE id='{booking}'", STUDENT))
        self.assertEqual(audit["status"], "cancelled")
        self.assertEqual(audit["cancelled_by"], STUDENT)
        self.assertEqual(audit["cancellation_reason"], "Changed plans")
        self.assertIsNotNone(audit["cancelled_at"])
        self.assertEqual(self.rpc(f"public.cancel_booking('{booking}')")["outcome"], "already_cancelled")
        self.expect("success", actor=OTHER)

    def test_ended_student_cancellation_and_admin_historical_override(self):
        booking = sql(self.insert_booking(day=-1))
        self.assertEqual(self.rpc(f"public.cancel_booking('{booking}')")["outcome"], "reservation_ended")
        self.assertEqual(self.rpc(f"public.admin_cancel_booking('{booking}','Audit correction')", ADMIN)["outcome"], "success")
        self.assertEqual(sql(f"SELECT cancelled_by FROM public.bookings WHERE id='{booking}'", ADMIN), ADMIN)

    def test_active_student_cancellation_and_reason_limit(self):
        booking = sql(f"""INSERT INTO public.bookings
          (user_id,user_email_snapshot,computer_id,start_time,end_time)
          VALUES ('{STUDENT}','one@students.example.test',{self.pc()},
          date_trunc('hour',clock_timestamp()),date_trunc('hour',clock_timestamp())+interval '1 hour') RETURNING id""")
        self.assertEqual(self.rpc(f"public.cancel_booking('{booking}',repeat('x',1001))")["outcome"], "invalid_reason")
        self.assertEqual(self.rpc(f"public.cancel_booking('{booking}')")["outcome"], "success")

    def test_maintenance_requires_explicit_cancellation(self):
        booking = self.expect("success")["booking_id"]
        result = self.rpc(f"public.set_computer_maintenance({self.pc()},true)", ADMIN)
        self.assertEqual(result, {"outcome": "maintenance_conflict", "affected_reservations": 1})
        self.assertEqual(sql(f"SELECT status FROM public.bookings WHERE id='{booking}'"), "confirmed")
        self.assertEqual(sql(f"SELECT count(*) FROM public.get_maintenance_conflicts({self.pc()})", ADMIN), "1")
        self.rpc(f"public.admin_cancel_booking('{booking}','Hardware repair')", ADMIN)
        self.assertEqual(self.rpc(f"public.set_computer_maintenance({self.pc()},true)", ADMIN)["outcome"], "success")
        self.expect("maintenance", actor=OTHER)
        self.assertEqual(self.rpc(f"public.set_computer_maintenance({self.pc()},false)", ADMIN)["outcome"], "success")
        self.expect("success", actor=OTHER)

    def test_public_active_status_matches_time_and_preserves_privacy(self):
        sql(f"""INSERT INTO public.bookings
          (user_id,user_email_snapshot,computer_id,start_time,end_time)
          VALUES ('{STUDENT}','private@students.example.test',{self.pc()},
            date_trunc('hour',clock_timestamp()),date_trunc('hour',clock_timestamp()) + interval '1 hour')""")
        row = json.loads(sql(f"SELECT to_jsonb(s) FROM public.get_public_pc_status() s WHERE computer_id={self.pc()}", role="anon"))
        expected = sql("SELECT CASE WHEN date_trunc('hour',statement_timestamp()) + INTERVAL '1 hour' - "
                       "statement_timestamp() < INTERVAL '10 minutes' THEN 'ending_soon' ELSE 'occupied' END")
        self.assertEqual(row["effective_status"], expected)
        self.assertIsNotNone(row["occupied_until"])
        self.assertNotIn("private@", json.dumps(row))
        # Owner-only administrative override simulates pre-existing operational
        # data: status precedence must remain safe even with a conflicting booking.
        sql(f"UPDATE public.computers SET operational_status='maintenance' WHERE id={self.pc()}")
        row = json.loads(sql(f"SELECT to_jsonb(s) FROM public.get_public_pc_status() s WHERE computer_id={self.pc()}", role="anon"))
        self.assertEqual(row["effective_status"], "maintenance")
        self.assertIsNone(row["occupied_until"])

    def test_account_deletion_preserves_booking_history(self):
        booking = self.expect("success")["booking_id"]
        self.rpc(f"public.admin_cancel_booking('{booking}','Repair')", ADMIN)
        sql(f"DELETE FROM auth.users WHERE id IN ('{STUDENT}','{ADMIN}')")
        row = json.loads(sql(f"SELECT to_jsonb(b) FROM public.bookings b WHERE id='{booking}'"))
        self.assertIsNone(row["user_id"])
        self.assertIsNone(row["cancelled_by"])
        self.assertEqual(row["user_email_snapshot"], "one@students.example.test")
        self.assertIsNotNone(row["cancelled_at"])
        self.assertEqual(row["cancellation_reason"], "Repair")
        result = sql(f"DELETE FROM public.computers WHERE id={self.pc()}", check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("foreign key constraint", result.stderr)

    def test_database_constraints_even_for_privileged_writes(self):
        sql(self.insert_booking())
        for label, constraint in [("Lab A-1", "bookings_no_computer_overlap"),
                                  ("Lab A-2", "bookings_no_user_overlap")]:
            result = sql(self.insert_booking(label=label), check=False)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn(constraint, result.stderr)
        for statement in [self.insert_booking(label="Lab A-2", hour=13, duration=3),
                          "UPDATE public.bookings SET status='cancelled'",
                          "UPDATE public.bookings SET start_time=start_time+interval '30 minutes', "
                          "end_time=end_time+interval '30 minutes'",
                          "UPDATE public.computers SET operational_status='occupied'",
                          "UPDATE app_private.reservation_settings SET max_future_bookings_per_user=0"]:
            result = sql(statement, check=False)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("check constraint", result.stderr)

    def test_concurrent_same_pc_only_one_booking_commits(self):
        first, second = self.race("SELECT " + self.reserve_expr(), "SELECT " + self.reserve_expr())
        self.assertEqual(json.loads(first)["outcome"], "success")
        self.assertEqual(json.loads(second)["outcome"], "booking_conflict")
        self.assertEqual(sql("SELECT count(*) FROM public.bookings"), "1")

    def test_concurrent_student_overlap_across_computers(self):
        first, second = self.race("SELECT " + self.reserve_expr(),
                                  "SELECT " + self.reserve_expr(label="Lab A-2"), actor_two=STUDENT)
        self.assertEqual(json.loads(first)["outcome"], "success")
        self.assertEqual(json.loads(second)["outcome"], "user_overlap")
        self.assertEqual(sql("SELECT count(*) FROM public.bookings"), "1")

    def test_concurrent_adjacent_usage_limit(self):
        self.expect("success", hour=11)
        first, second = self.race("SELECT " + self.reserve_expr(hour=10),
                                  "SELECT " + self.reserve_expr(hour=12), actor_two=STUDENT)
        self.assertEqual(json.loads(first)["outcome"], "success")
        self.assertEqual(json.loads(second)["outcome"], "usage_limit")
        self.assertEqual(sql("SELECT count(*) FROM public.bookings"), "2")

    def test_concurrent_quota_across_computers(self):
        sql("UPDATE app_private.reservation_settings SET max_future_bookings_per_user=1")
        first, second = self.race("SELECT " + self.reserve_expr(),
                                  "SELECT " + self.reserve_expr(label="Lab A-2", hour=13), actor_two=STUDENT)
        self.assertEqual(json.loads(first)["outcome"], "success")
        self.assertEqual(json.loads(second)["outcome"], "usage_limit")
        self.assertEqual(sql("SELECT count(*) FROM public.bookings"), "1")

    def test_concurrent_booking_then_maintenance(self):
        first, second = self.race("SELECT " + self.reserve_expr(),
            f"SELECT public.set_computer_maintenance({self.pc()},true)", actor_two=ADMIN)
        self.assertEqual(json.loads(first)["outcome"], "success")
        self.assertEqual(json.loads(second)["outcome"], "maintenance_conflict")
        self.assertEqual(sql(f"SELECT operational_status FROM public.computers WHERE id={self.pc()}"), "active")

    def test_concurrent_maintenance_then_booking(self):
        first, second = self.race(f"SELECT public.set_computer_maintenance({self.pc()},true)",
                                  "SELECT " + self.reserve_expr(), actor_one=ADMIN, actor_two=STUDENT)
        self.assertEqual(json.loads(first)["outcome"], "success")
        self.assertEqual(json.loads(second)["outcome"], "maintenance")
        self.assertEqual(sql("SELECT count(*) FROM public.bookings"), "0")

    def test_concurrent_privileged_inserts_hit_exclusion_constraint(self):
        first, second = self.race(self.insert_booking(), self.insert_booking(user=OTHER), raw=True)
        self.assertTrue(first)
        self.assertNotEqual(second.returncode, 0)
        self.assertIn("bookings_no_computer_overlap", second.stderr)
        self.assertEqual(sql("SELECT count(*) FROM public.bookings"), "1")

    def test_concurrent_privileged_user_overlap_hits_exclusion_constraint(self):
        first, second = self.race(self.insert_booking(), self.insert_booking(label="Lab A-2"), raw=True)
        self.assertTrue(first)
        self.assertNotEqual(second.returncode, 0)
        self.assertIn("bookings_no_user_overlap", second.stderr)
        self.assertEqual(sql("SELECT count(*) FROM public.bookings"), "1")

    def test_function_security_and_rls_catalog(self):
        self.assertEqual(sql("""SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
          WHERE n.nspname='public' AND c.relname IN
          ('users','labs','computers','lab_schedules','bookings') AND c.relrowsecurity"""), "5")
        self.assertEqual(sql("""SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
          WHERE n.nspname IN ('public','app_private') AND p.prosecdef
          AND NOT ('search_path=""' = ANY(COALESCE(p.proconfig,'{}')))"""), "0")
        # Default PUBLIC execute must not leak private helpers via API exposure.
        self.assertEqual(sql("""SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace,
          LATERAL aclexplode(COALESCE(p.proacl,acldefault('f',p.proowner))) a
          WHERE n.nspname='app_private' AND a.grantee=0 AND a.privilege_type='EXECUTE'"""), "0")


if __name__ == "__main__":
    unittest.main(verbosity=2)
