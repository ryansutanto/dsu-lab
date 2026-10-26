BEGIN;

-- Supabase soft deletion keeps auth.users and email_confirmed_at populated.
-- Existing access JWTs can remain cryptographically valid until expiry, so every
-- RLS/helper/RPC authorization check must also reject the stored deletion flag.
CREATE OR REPLACE FUNCTION app_private.is_verified_user() RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users a
    WHERE a.id = auth.uid()
      AND a.email_confirmed_at IS NOT NULL
      AND a.deleted_at IS NULL
      AND (a.banned_until IS NULL OR a.banned_until <= statement_timestamp())
  );
$$;

REVOKE ALL ON FUNCTION app_private.is_verified_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION app_private.is_verified_user() TO authenticated;

COMMIT;
