-- Expose only approved signup domains, never private reservation settings or
-- account data. Uses the same authoritative allowlist as profile provisioning.
BEGIN;
CREATE FUNCTION public.get_signup_email_domains() RETURNS TEXT[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(array_agg(DISTINCT lower(d.domain) ORDER BY lower(d.domain)), '{}'::text[])
  FROM app_private.reservation_settings s,
    unnest(s.allowed_email_domains) AS d(domain)
  WHERE d.domain IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.get_signup_email_domains() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_signup_email_domains() TO anon, authenticated;
COMMIT;
