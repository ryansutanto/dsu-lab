BEGIN;

-- Read-only advisory availability. Every write still goes through reserve_pc.
-- Future occupancy is reduced to a slot state: no other user's booking/identity
-- ever appears in this response. auth.uid() is supplied by verified JWT context.
CREATE FUNCTION public.get_student_booking_context(p_date DATE DEFAULT NULL, p_duration_hours INTEGER DEFAULT 1)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_now TIMESTAMPTZ := statement_timestamp();
  v_today DATE := (v_now AT TIME ZONE 'Asia/Seoul')::DATE;
  v_date DATE := COALESCE(p_date, v_today);
  v_workstations JSONB;
  v_slots JSONB;
  v_email TEXT;
BEGIN
  IF NOT app_private.is_verified_user() OR NOT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid()) THEN
    RETURN jsonb_build_object('outcome', 'unauthorized');
  END IF;
  IF p_duration_hours IS NULL OR p_duration_hours NOT IN (1, 2) THEN
    RETURN jsonb_build_object('outcome', 'invalid_duration');
  END IF;
  IF NOT isfinite(v_date) OR v_date < v_today OR v_date > v_today + 7 THEN
    RETURN jsonb_build_object('outcome', 'outside_booking_window');
  END IF;
  SELECT email INTO v_email FROM auth.users WHERE id = auth.uid();
  SELECT COALESCE(jsonb_agg(to_jsonb(s) ORDER BY s.lab_name, s.pc_number), '[]'::jsonb)
    INTO v_workstations FROM public.get_public_pc_status() s;

  WITH candidates AS (
    SELECT c.id AS computer_id, c.operational_status, s.id AS schedule_id,
      s.is_closed, s.open_time, s.close_time,
      (v_date + make_interval(hours => h)) AT TIME ZONE 'Asia/Seoul' AS start_time,
      (v_date + make_interval(hours => h + p_duration_hours)) AT TIME ZONE 'Asia/Seoul' AS end_time
    FROM public.computers c JOIN public.labs l ON l.id = c.lab_id AND l.is_active
    CROSS JOIN generate_series(0, 23) AS h
    LEFT JOIN public.lab_schedules s ON s.lab_id = c.lab_id AND s.day_of_week = extract(dow FROM v_date)::INTEGER
    WHERE c.is_active
  ), classified AS (
    SELECT computer_id, start_time, end_time,
      CASE
        WHEN operational_status = 'maintenance' THEN 'maintenance'
        WHEN start_time <= v_now THEN 'past'
        WHEN schedule_id IS NULL THEN 'no_schedule'
        WHEN is_closed OR start_time AT TIME ZONE 'Asia/Seoul' < v_date + open_time
          OR end_time AT TIME ZONE 'Asia/Seoul' > v_date + close_time THEN 'closed'
        WHEN EXISTS (SELECT 1 FROM public.bookings b WHERE b.computer_id = candidates.computer_id
          AND b.status = 'confirmed' AND tstzrange(b.start_time, b.end_time, '[)') && tstzrange(candidates.start_time, candidates.end_time, '[)')) THEN 'reserved'
        WHEN EXISTS (SELECT 1 FROM public.bookings b WHERE b.user_id = auth.uid()
          AND b.status = 'confirmed' AND tstzrange(b.start_time, b.end_time, '[)') && tstzrange(candidates.start_time, candidates.end_time, '[)')) THEN 'user_overlap'
        ELSE 'available'
      END AS availability
    FROM candidates
  )
  SELECT COALESCE(jsonb_agg(to_jsonb(classified) ORDER BY computer_id, start_time), '[]'::jsonb)
    INTO v_slots FROM classified;
  RETURN jsonb_build_object('outcome', 'success', 'account_id', auth.uid(), 'server_now', v_now,
    'window_start', v_today, 'window_end', v_today + 7, 'date', v_date,
    'duration_hours', p_duration_hours, 'can_book', app_private.email_domain_allowed(v_email),
    'workstations', v_workstations, 'slots', v_slots);
END;
$$;

-- This personal feed explicitly filters by auth.uid() even for administrators.
-- Pagination is counted and ordered in the same database snapshot. A definer
-- can retain lab/PC labels for a student's own inactive-inventory history.
CREATE FUNCTION public.get_my_reservations(p_view TEXT DEFAULT 'upcoming', p_page INTEGER DEFAULT 1)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_now TIMESTAMPTZ := statement_timestamp();
  v_total INTEGER;
  v_rows JSONB;
BEGIN
  IF NOT app_private.is_verified_user() OR NOT EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid()) THEN
    RETURN jsonb_build_object('outcome', 'unauthorized');
  END IF;
  IF p_view IS NULL OR p_view NOT IN ('upcoming', 'history') OR p_page IS NULL OR p_page < 1 OR p_page > 10000 THEN
    RETURN jsonb_build_object('outcome', 'invalid_request');
  END IF;
  SELECT count(*) INTO v_total FROM public.bookings b WHERE b.user_id = auth.uid()
    AND CASE WHEN p_view = 'upcoming' THEN b.status = 'confirmed' AND b.end_time > v_now
      ELSE b.status = 'cancelled' OR b.end_time <= v_now END;
  SELECT COALESCE(jsonb_agg(to_jsonb(page_rows) ORDER BY position), '[]'::jsonb) INTO v_rows FROM (
    SELECT b.id, b.computer_id, l.name AS lab_name, c.pc_number, b.start_time, b.end_time,
      b.status, b.cancelled_at, b.cancellation_reason,
      row_number() OVER (ORDER BY
        CASE WHEN p_view = 'upcoming' THEN b.start_time END ASC,
        CASE WHEN p_view = 'history' THEN b.start_time END DESC, b.id) AS position
    FROM public.bookings b JOIN public.computers c ON c.id = b.computer_id JOIN public.labs l ON l.id = c.lab_id
    WHERE b.user_id = auth.uid() AND CASE WHEN p_view = 'upcoming' THEN b.status = 'confirmed' AND b.end_time > v_now
      ELSE b.status = 'cancelled' OR b.end_time <= v_now END
    ORDER BY position LIMIT 10 OFFSET (p_page - 1) * 10
  ) page_rows;
  -- position only establishes stable ordering; it is not part of the wire contract.
  SELECT COALESCE(jsonb_agg(item - 'position' ORDER BY ord), '[]'::jsonb) INTO v_rows
    FROM jsonb_array_elements(v_rows) WITH ORDINALITY AS items(item, ord);
  RETURN jsonb_build_object('outcome', 'success', 'account_id', auth.uid(), 'server_now', v_now,
    'view', p_view, 'page', p_page, 'page_size', 10, 'total', v_total, 'reservations', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.get_student_booking_context(DATE, INTEGER), public.get_my_reservations(TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_student_booking_context(DATE, INTEGER), public.get_my_reservations(TEXT, INTEGER) TO authenticated;
COMMIT;
