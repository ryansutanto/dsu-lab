BEGIN;

-- All admin reads recheck current database membership, including callers that
-- bypass Next.js. No changes to the authoritative maintenance/cancellation writes.
CREATE FUNCTION public.get_admin_inventory() RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_labs JSONB; v_computers JSONB;
BEGIN
  IF NOT app_private.is_admin() THEN RETURN jsonb_build_object('outcome', 'unauthorized'); END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'is_active', is_active) ORDER BY name, id), '[]'::jsonb)
    INTO v_labs FROM public.labs;
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'lab_id', lab_id, 'pc_number', pc_number,
    'operational_status', operational_status, 'is_active', is_active) ORDER BY lab_id, pc_number), '[]'::jsonb)
    INTO v_computers FROM public.computers;
  RETURN jsonb_build_object('outcome', 'success', 'account_id', auth.uid(), 'server_now', statement_timestamp(),
    'labs', v_labs, 'computers', v_computers);
END;
$$;

CREATE FUNCTION public.get_admin_reservation_ledger(
  p_email TEXT DEFAULT '', p_lab_id UUID DEFAULT NULL, p_computer_id UUID DEFAULT NULL,
  p_date_from DATE DEFAULT NULL, p_date_to DATE DEFAULT NULL, p_status TEXT DEFAULT 'all', p_page INTEGER DEFAULT 1
) RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_email TEXT := lower(btrim(COALESCE(p_email, ''))); v_total INTEGER; v_rows JSONB;
BEGIN
  IF NOT app_private.is_admin() THEN RETURN jsonb_build_object('outcome', 'unauthorized'); END IF;
  IF length(v_email) > 254 OR p_status IS NULL OR p_status NOT IN ('all', 'confirmed', 'cancelled')
    OR p_page IS NULL OR p_page < 1 OR p_page > 10000
    OR (p_date_from IS NOT NULL AND NOT isfinite(p_date_from)) OR (p_date_to IS NOT NULL AND NOT isfinite(p_date_to))
    OR (p_date_from IS NOT NULL AND p_date_to IS NOT NULL AND p_date_from > p_date_to) THEN
    RETURN jsonb_build_object('outcome', 'invalid_request');
  END IF;
  -- Literal case-insensitive substring search: % and _ are not wildcard syntax.
  -- Date bounds select overlaps with inclusive KST calendar dates, not UTC dates.
  SELECT count(*) INTO v_total FROM public.bookings b JOIN public.computers c ON c.id = b.computer_id
    WHERE (v_email = '' OR position(v_email IN lower(b.user_email_snapshot)) > 0)
      AND (p_lab_id IS NULL OR c.lab_id = p_lab_id) AND (p_computer_id IS NULL OR c.id = p_computer_id)
      AND (p_status = 'all' OR b.status = p_status)
      AND (p_date_from IS NULL OR b.end_time > p_date_from::timestamp AT TIME ZONE 'Asia/Seoul')
      AND (p_date_to IS NULL OR b.start_time < (p_date_to + 1)::timestamp AT TIME ZONE 'Asia/Seoul');
  SELECT COALESCE(jsonb_agg(to_jsonb(page_rows) ORDER BY position), '[]'::jsonb) INTO v_rows FROM (
    SELECT b.id, b.user_email_snapshot, (b.user_id IS NULL) AS account_deleted,
      b.computer_id, c.lab_id, l.name AS lab_name, c.pc_number, b.start_time, b.end_time, b.status,
      b.cancelled_at, b.cancelled_by, actor.email AS cancelled_by_email, b.cancellation_reason,
      b.created_at, b.updated_at, row_number() OVER (ORDER BY b.start_time DESC, b.id) AS position
    FROM public.bookings b JOIN public.computers c ON c.id = b.computer_id JOIN public.labs l ON l.id = c.lab_id
      LEFT JOIN public.users actor ON actor.id = b.cancelled_by
    WHERE (v_email = '' OR position(v_email IN lower(b.user_email_snapshot)) > 0)
      AND (p_lab_id IS NULL OR c.lab_id = p_lab_id) AND (p_computer_id IS NULL OR c.id = p_computer_id)
      AND (p_status = 'all' OR b.status = p_status)
      AND (p_date_from IS NULL OR b.end_time > p_date_from::timestamp AT TIME ZONE 'Asia/Seoul')
      AND (p_date_to IS NULL OR b.start_time < (p_date_to + 1)::timestamp AT TIME ZONE 'Asia/Seoul')
    ORDER BY b.start_time DESC, b.id LIMIT 10 OFFSET (p_page - 1) * 10
  ) page_rows;
  SELECT COALESCE(jsonb_agg(item - 'position' ORDER BY ord), '[]'::jsonb) INTO v_rows
    FROM jsonb_array_elements(v_rows) WITH ORDINALITY AS items(item, ord);
  RETURN jsonb_build_object('outcome', 'success', 'account_id', auth.uid(), 'server_now', statement_timestamp(),
    'filters', jsonb_build_object('email', v_email, 'lab_id', p_lab_id, 'computer_id', p_computer_id,
      'date_from', p_date_from, 'date_to', p_date_to, 'status', p_status),
    'page', p_page, 'page_size', 10, 'total', v_total, 'rows', v_rows);
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_inventory(), public.get_admin_reservation_ledger(TEXT, UUID, UUID, DATE, DATE, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_inventory(), public.get_admin_reservation_ledger(TEXT, UUID, UUID, DATE, DATE, TEXT, INTEGER) TO authenticated;
COMMIT;
