-- Supabase supplies auth.users, auth.uid(), anon, authenticated and service_role.
-- Apply as the database owner. All application writes use explicitly granted RPCs.
BEGIN;
-- Supabase commonly installs extensions in either public or extensions.
SET LOCAL search_path = pg_catalog, public, extensions;

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;
CREATE SCHEMA IF NOT EXISTS app_private;
REVOKE ALL ON SCHEMA app_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO anon, authenticated;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA app_private TO authenticated;

CREATE TABLE app_private.reservation_settings (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  allowed_email_domains TEXT[] NOT NULL DEFAULT '{}',
  max_future_bookings_per_user INTEGER CHECK (max_future_bookings_per_user > 0)
);
-- Fail closed until DSU confirms exact domains. No implicit unlimited-domain mode.
INSERT INTO app_private.reservation_settings (singleton) VALUES (TRUE);
ALTER TABLE app_private.reservation_settings ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.labs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL,
  location_notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.computers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_id UUID NOT NULL REFERENCES public.labs(id) ON DELETE RESTRICT,
  pc_number INTEGER NOT NULL CHECK (pc_number BETWEEN 1 AND 4),
  operational_status TEXT NOT NULL DEFAULT 'active'
    CHECK (operational_status IN ('active', 'maintenance')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (lab_id, pc_number)
);

CREATE TABLE public.lab_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_id UUID NOT NULL REFERENCES public.labs(id) ON DELETE CASCADE,
  day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  open_time TIME NOT NULL,
  close_time TIME NOT NULL,
  is_closed BOOLEAN NOT NULL DEFAULT FALSE,
  CHECK (is_closed OR close_time > open_time),
  UNIQUE (lab_id, day_of_week)
);

CREATE TABLE public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  user_email_snapshot TEXT NOT NULL,
  computer_id UUID NOT NULL REFERENCES public.computers(id) ON DELETE RESTRICT,
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  cancelled_at TIMESTAMPTZ,
  cancelled_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  cancellation_reason TEXT CHECK (length(cancellation_reason) <= 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_time > start_time),
  CHECK (end_time - start_time IN (INTERVAL '1 hour', INTERVAL '2 hours')),
  CHECK (isfinite(start_time) AND isfinite(end_time)),
  CHECK (date_trunc('hour', start_time AT TIME ZONE 'Asia/Seoul') =
         start_time AT TIME ZONE 'Asia/Seoul'),
  CHECK (
    (status = 'confirmed' AND cancelled_at IS NULL AND cancelled_by IS NULL
      AND cancellation_reason IS NULL)
    OR (status = 'cancelled' AND cancelled_at IS NOT NULL)
  ),
  CONSTRAINT bookings_no_computer_overlap EXCLUDE USING gist (
    computer_id WITH =, tstzrange(start_time, end_time, '[)') WITH &&
  ) WHERE (status = 'confirmed'),
  CONSTRAINT bookings_no_user_overlap EXCLUDE USING gist (
    user_id WITH =, tstzrange(start_time, end_time, '[)') WITH &&
  ) WHERE (status = 'confirmed' AND user_id IS NOT NULL)
);

CREATE INDEX computers_lab_idx ON public.computers (lab_id);
CREATE INDEX bookings_user_start_idx ON public.bookings (user_id, start_time);
CREATE INDEX bookings_computer_start_idx ON public.bookings (computer_id, start_time);
CREATE INDEX bookings_status_start_idx ON public.bookings (status, start_time);
CREATE INDEX bookings_cancelled_by_idx ON public.bookings (cancelled_by);

CREATE FUNCTION app_private.touch_updated_at() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER users_updated_at BEFORE UPDATE ON public.users
FOR EACH ROW EXECUTE FUNCTION app_private.touch_updated_at();
CREATE TRIGGER labs_updated_at BEFORE UPDATE ON public.labs
FOR EACH ROW EXECUTE FUNCTION app_private.touch_updated_at();
CREATE TRIGGER computers_updated_at BEFORE UPDATE ON public.computers
FOR EACH ROW EXECUTE FUNCTION app_private.touch_updated_at();
CREATE TRIGGER bookings_updated_at BEFORE UPDATE ON public.bookings
FOR EACH ROW EXECUTE FUNCTION app_private.touch_updated_at();

CREATE FUNCTION app_private.email_domain_allowed(p_email TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(
    p_email ~ '^[^@[:space:]]+@[^@[:space:]]+$'
    AND EXISTS (
      SELECT 1 FROM app_private.reservation_settings s,
        unnest(s.allowed_email_domains) AS d(domain)
      WHERE lower(split_part(p_email, '@', 2)) = lower(d.domain)
    ), FALSE
  );
$$;

CREATE FUNCTION app_private.is_verified_user() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM auth.users a WHERE a.id = auth.uid()
    AND a.email_confirmed_at IS NOT NULL
    AND (a.banned_until IS NULL OR a.banned_until <= statement_timestamp()));
$$;

-- Definer bypasses users RLS to avoid recursive role policies. Caller identity
-- comes exclusively from Supabase's verified request context, never a parameter.
CREATE FUNCTION app_private.is_admin() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT app_private.is_verified_user() AND EXISTS (
    SELECT 1 FROM public.users u WHERE u.id = auth.uid() AND u.role = 'admin'
  );
$$;

-- Auth metadata is deliberately ignored: a signup cannot assign its own role.
-- Existing profiles retain their server-assigned role on email changes.
CREATE FUNCTION app_private.sync_auth_profile() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.email IS NOT NULL THEN
    IF NEW.email_confirmed_at IS NOT NULL
       AND app_private.email_domain_allowed(NEW.email) THEN
      INSERT INTO public.users (id, email) VALUES (NEW.id, lower(NEW.email))
      ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
    ELSE
      UPDATE public.users SET email = lower(NEW.email) WHERE id = NEW.id;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER labpc_auth_profile AFTER INSERT OR UPDATE OF email, email_confirmed_at
ON auth.users FOR EACH ROW EXECUTE FUNCTION app_private.sync_auth_profile();

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.labs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.computers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

-- Explicit revokes also neutralize Supabase's broad default table privileges.
REVOKE ALL ON public.users, public.labs, public.computers,
  public.lab_schedules, public.bookings FROM PUBLIC, anon, authenticated;
REVOKE ALL ON app_private.reservation_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.labs, public.computers TO anon, authenticated;
GRANT SELECT ON public.users, public.lab_schedules, public.bookings TO authenticated;

CREATE POLICY users_read ON public.users FOR SELECT TO authenticated
USING (app_private.is_verified_user() AND (id = auth.uid() OR app_private.is_admin()));
CREATE POLICY bookings_read ON public.bookings FOR SELECT TO authenticated
USING (app_private.is_verified_user() AND (user_id = auth.uid() OR app_private.is_admin()));
CREATE POLICY labs_public_read ON public.labs FOR SELECT TO anon USING (is_active);
CREATE POLICY labs_member_read ON public.labs FOR SELECT TO authenticated
USING (is_active OR app_private.is_admin());
CREATE POLICY computers_public_read ON public.computers FOR SELECT TO anon
USING (is_active AND EXISTS (SELECT 1 FROM public.labs l WHERE l.id = lab_id AND l.is_active));
CREATE POLICY computers_member_read ON public.computers FOR SELECT TO authenticated
USING (app_private.is_admin() OR (is_active AND EXISTS (
  SELECT 1 FROM public.labs l WHERE l.id = lab_id AND l.is_active)));
CREATE POLICY schedules_member_read ON public.lab_schedules FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.labs l WHERE l.id = lab_id));

-- Sanitization happens inside the trusted function; the caller never gets raw
-- booking rows. Maintenance takes precedence over an existing active booking.
CREATE FUNCTION public.get_public_pc_status()
RETURNS TABLE (
  computer_id UUID, lab_id UUID, lab_name TEXT, pc_number INTEGER,
  effective_status TEXT, occupied_until TIMESTAMPTZ
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT c.id, l.id, l.name, c.pc_number,
    CASE WHEN c.operational_status = 'maintenance' THEN 'maintenance'
      WHEN b.id IS NULL THEN 'available'
      WHEN b.end_time - statement_timestamp() < INTERVAL '10 minutes' THEN 'ending_soon'
      ELSE 'occupied' END,
    CASE WHEN c.operational_status = 'maintenance' THEN NULL ELSE b.end_time END
  FROM public.computers c
  JOIN public.labs l ON l.id = c.lab_id
  LEFT JOIN public.bookings b ON b.computer_id = c.id AND b.status = 'confirmed'
    AND b.start_time <= statement_timestamp() AND b.end_time > statement_timestamp()
  WHERE c.is_active AND l.is_active
  ORDER BY l.name, c.pc_number;
$$;

CREATE FUNCTION public.reserve_pc(
  p_computer_id UUID, p_start_time TIMESTAMPTZ, p_duration_hours INTEGER
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_user public.users%ROWTYPE;
  v_pc public.computers%ROWTYPE;
  v_schedule public.lab_schedules%ROWTYPE;
  v_settings app_private.reservation_settings%ROWTYPE;
  v_email TEXT;
  v_lab_id UUID;
  v_now TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
  v_local_start TIMESTAMP;
  v_block_start TIMESTAMPTZ;
  v_block_end TIMESTAMPTZ;
  v_next_start TIMESTAMPTZ;
  v_next_end TIMESTAMPTZ;
  v_booking_id UUID;
  v_constraint TEXT;
BEGIN
  -- Fresh snapshots after waiting on row locks are required for quota/chain
  -- checks. PostgREST uses READ COMMITTED by default; fail safely if overridden.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION USING ERRCODE = '25001', MESSAGE = 'Reservation operations require READ COMMITTED isolation';
  END IF;
  IF NOT app_private.is_verified_user() THEN
    RETURN jsonb_build_object('outcome', 'unauthorized');
  END IF;
  -- Lock order: profile -> settings -> lab -> computer -> schedule -> booking.
  -- The profile lock serializes a student's quotas and adjacent-usage checks,
  -- even when requests target different computers. Computer locks are shared
  -- by booking, maintenance and cancellation to close check-then-write races.
  SELECT * INTO v_user FROM public.users WHERE id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'unauthorized'); END IF;
  SELECT * INTO STRICT v_settings FROM app_private.reservation_settings FOR SHARE;
  SELECT email INTO v_email FROM auth.users WHERE id = v_user.id;
  IF NOT app_private.email_domain_allowed(v_email) THEN
    RETURN jsonb_build_object('outcome', 'unauthorized');
  END IF;
  IF p_duration_hours IS NULL OR p_duration_hours NOT IN (1, 2) THEN
    RETURN jsonb_build_object('outcome', 'invalid_duration');
  END IF;
  IF p_start_time IS NULL OR NOT isfinite(p_start_time) THEN
    RETURN jsonb_build_object('outcome', 'invalid_time');
  END IF;

  SELECT lab_id INTO v_lab_id FROM public.computers WHERE id = p_computer_id;
  PERFORM 1 FROM public.labs WHERE id = v_lab_id AND is_active FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'unavailable'); END IF;
  SELECT * INTO v_pc FROM public.computers WHERE id = p_computer_id FOR UPDATE;
  IF NOT FOUND OR NOT v_pc.is_active THEN
    RETURN jsonb_build_object('outcome', 'unavailable');
  END IF;
  IF v_pc.operational_status = 'maintenance' THEN
    RETURN jsonb_build_object('outcome', 'maintenance');
  END IF;

  v_local_start := p_start_time AT TIME ZONE 'Asia/Seoul';
  SELECT * INTO v_schedule FROM public.lab_schedules
    WHERE lab_id = v_pc.lab_id
      AND day_of_week = extract(dow FROM v_local_start)::INTEGER FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'no_operating_hours'); END IF;
  -- Evaluate time after waiting for locks. now() would remain at transaction start.
  v_now := clock_timestamp();
  IF p_start_time <= v_now OR date_trunc('hour', v_local_start) <> v_local_start THEN
    RETURN jsonb_build_object('outcome', 'invalid_time');
  END IF;
  IF v_local_start::DATE > (v_now AT TIME ZONE 'Asia/Seoul')::DATE + 7 THEN
    RETURN jsonb_build_object('outcome', 'outside_booking_window');
  END IF;
  v_end := p_start_time + make_interval(hours => p_duration_hours);
  IF v_schedule.is_closed
    OR v_local_start < v_local_start::DATE + v_schedule.open_time
    OR v_end AT TIME ZONE 'Asia/Seoul' > v_local_start::DATE + v_schedule.close_time THEN
    RETURN jsonb_build_object('outcome', 'outside_operating_hours');
  END IF;
  IF EXISTS (SELECT 1 FROM public.bookings WHERE computer_id = p_computer_id
    AND status = 'confirmed' AND tstzrange(start_time, end_time, '[)') &&
      tstzrange(p_start_time, v_end, '[)')) THEN
    RETURN jsonb_build_object('outcome', 'booking_conflict');
  END IF;
  IF EXISTS (SELECT 1 FROM public.bookings WHERE user_id = v_user.id
    AND status = 'confirmed' AND tstzrange(start_time, end_time, '[)') &&
      tstzrange(p_start_time, v_end, '[)')) THEN
    RETURN jsonb_build_object('outcome', 'user_overlap');
  END IF;
  IF v_settings.max_future_bookings_per_user IS NOT NULL AND (
    SELECT count(*) FROM public.bookings WHERE user_id = v_user.id
      AND status = 'confirmed' AND start_time > v_now
  ) >= v_settings.max_future_bookings_per_user THEN
    RETURN jsonb_build_object('outcome', 'usage_limit');
  END IF;

  -- Expand both ends until the full touching chain is known, not just the
  -- immediate neighbor. The profile lock prevents two requests passing at once.
  v_block_start := p_start_time;
  v_block_end := v_end;
  LOOP
    SELECT least(v_block_start, min(start_time)), greatest(v_block_end, max(end_time))
      INTO v_next_start, v_next_end FROM public.bookings
      WHERE user_id = v_user.id AND computer_id = p_computer_id AND status = 'confirmed'
        AND start_time <= v_block_end AND end_time >= v_block_start;
    EXIT WHEN v_next_start = v_block_start AND v_next_end = v_block_end;
    v_block_start := v_next_start;
    v_block_end := v_next_end;
  END LOOP;
  IF v_block_end - v_block_start > INTERVAL '2 hours' THEN
    RETURN jsonb_build_object('outcome', 'usage_limit');
  END IF;

  BEGIN
    INSERT INTO public.bookings (user_id, user_email_snapshot, computer_id, start_time, end_time)
    VALUES (v_user.id, lower(v_email), p_computer_id, p_start_time, v_end)
    RETURNING id INTO v_booking_id;
  EXCEPTION WHEN exclusion_violation THEN
    GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
    IF v_constraint = 'bookings_no_computer_overlap' THEN
      RETURN jsonb_build_object('outcome', 'booking_conflict');
    ELSIF v_constraint = 'bookings_no_user_overlap' THEN
      RETURN jsonb_build_object('outcome', 'user_overlap');
    ELSE RAISE;
    END IF;
  END;
  RETURN jsonb_build_object('outcome', 'success', 'booking_id', v_booking_id);
END;
$$;

CREATE FUNCTION app_private.cancel_reservation(
  p_booking_id UUID, p_reason TEXT, p_as_admin BOOLEAN
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_pc UUID;
  v_booking public.bookings%ROWTYPE;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION USING ERRCODE = '25001', MESSAGE = 'Reservation operations require READ COMMITTED isolation';
  END IF;
  IF NOT app_private.is_verified_user()
    OR (p_as_admin AND NOT app_private.is_admin()) THEN
    RETURN jsonb_build_object('outcome', 'unauthorized');
  END IF;
  IF length(p_reason) > 1000 THEN RETURN jsonb_build_object('outcome', 'invalid_reason'); END IF;
  -- Also lock an admin actor before the computer: cancelled_by's foreign-key
  -- check must not acquire an actor lock in the reverse order of reserve_pc.
  PERFORM 1 FROM public.users WHERE id = auth.uid() FOR UPDATE;
  -- Ownership-filtered lookup makes another student's UUID indistinguishable
  -- from a missing booking. Recheck after locking to handle concurrent changes.
  SELECT computer_id INTO v_pc FROM public.bookings
    WHERE id = p_booking_id AND (p_as_admin OR user_id = auth.uid());
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;
  PERFORM 1 FROM public.computers WHERE id = v_pc FOR UPDATE;
  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND OR (NOT p_as_admin AND v_booking.user_id IS DISTINCT FROM auth.uid()) THEN
    RETURN jsonb_build_object('outcome', 'not_found');
  END IF;
  IF v_booking.status <> 'confirmed' THEN
    RETURN jsonb_build_object('outcome', 'already_cancelled');
  END IF;
  IF NOT p_as_admin AND v_booking.end_time <= clock_timestamp() THEN
    RETURN jsonb_build_object('outcome', 'reservation_ended');
  END IF;
  UPDATE public.bookings SET status = 'cancelled', cancelled_at = clock_timestamp(),
    cancelled_by = auth.uid(), cancellation_reason = nullif(btrim(p_reason), '')
    WHERE id = p_booking_id;
  RETURN jsonb_build_object('outcome', 'success', 'booking_id', p_booking_id);
END;
$$;

CREATE FUNCTION public.cancel_booking(p_booking_id UUID, p_reason TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT app_private.cancel_reservation(p_booking_id, p_reason, FALSE);
$$;
CREATE FUNCTION public.admin_cancel_booking(p_booking_id UUID, p_reason TEXT DEFAULT NULL)
RETURNS JSONB LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT app_private.cancel_reservation(p_booking_id, p_reason, TRUE);
$$;

CREATE FUNCTION public.get_maintenance_conflicts(p_computer_id UUID)
RETURNS TABLE (
  booking_id UUID, user_email_snapshot TEXT, start_time TIMESTAMPTZ, end_time TIMESTAMPTZ
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT app_private.is_admin() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Admin access required';
  END IF;
  RETURN QUERY SELECT b.id, b.user_email_snapshot, b.start_time, b.end_time
    FROM public.bookings b WHERE b.computer_id = p_computer_id
      AND b.status = 'confirmed' AND b.end_time > statement_timestamp()
    ORDER BY b.start_time;
END;
$$;

CREATE FUNCTION public.set_computer_maintenance(p_computer_id UUID, p_maintenance BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_conflicts BIGINT;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION USING ERRCODE = '25001', MESSAGE = 'Reservation operations require READ COMMITTED isolation';
  END IF;
  IF NOT app_private.is_admin() THEN RETURN jsonb_build_object('outcome', 'unauthorized'); END IF;
  IF p_maintenance IS NULL THEN RETURN jsonb_build_object('outcome', 'invalid_state'); END IF;
  PERFORM 1 FROM public.computers WHERE id = p_computer_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('outcome', 'not_found'); END IF;
  IF p_maintenance THEN
    SELECT count(*) INTO v_conflicts FROM public.bookings
      WHERE computer_id = p_computer_id AND status = 'confirmed' AND end_time > clock_timestamp();
    IF v_conflicts > 0 THEN
      RETURN jsonb_build_object('outcome', 'maintenance_conflict', 'affected_reservations', v_conflicts);
    END IF;
  END IF;
  UPDATE public.computers SET operational_status =
    CASE WHEN p_maintenance THEN 'maintenance' ELSE 'active' END WHERE id = p_computer_id;
  RETURN jsonb_build_object('outcome', 'success');
END;
$$;

-- No ambient PUBLIC execute, including on private helpers/trigger functions.
REVOKE ALL ON FUNCTION app_private.touch_updated_at(),
  app_private.email_domain_allowed(TEXT), app_private.is_verified_user(),
  app_private.is_admin(), app_private.sync_auth_profile(),
  app_private.cancel_reservation(UUID, TEXT, BOOLEAN)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_verified_user(), app_private.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.get_public_pc_status(),
  public.reserve_pc(UUID, TIMESTAMPTZ, INTEGER), public.cancel_booking(UUID, TEXT),
  public.admin_cancel_booking(UUID, TEXT), public.get_maintenance_conflicts(UUID),
  public.set_computer_maintenance(UUID, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_pc_status() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_pc(UUID, TIMESTAMPTZ, INTEGER),
  public.cancel_booking(UUID, TEXT), public.admin_cancel_booking(UUID, TEXT),
  public.get_maintenance_conflicts(UUID), public.set_computer_maintenance(UUID, BOOLEAN)
  TO authenticated;

COMMIT;
