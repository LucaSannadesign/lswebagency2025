\set ON_ERROR_STOP on
-- LSWA-ACADEMY-010 — Supabase role model emulation for a DISPOSABLE database.
-- Run ONLY against lswa_formation_test, before LSWA-ACADEMY-008_intake-test.sql.
-- Mirrors the parts of a Supabase project that matter for the intake RPC:
--   * API roles anon / authenticated / service_role (BYPASSRLS);
--   * authenticator (LOGIN NOINHERIT), the role PostgREST connects as and
--     then SET ROLE to the JWT role;
--   * default privileges that grant new public objects to the API roles,
--     so the REVOKE statements of 007 are tested against a hostile default.
DO $guard$
BEGIN
  IF current_database() <> 'lswa_formation_test' THEN
    RAISE EXCEPTION 'Refusing to run outside lswa_formation_test';
  END IF;
  IF to_regclass('public.formation_intake') IS NOT NULL THEN
    RAISE EXCEPTION 'Use a fresh disposable database';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN NOINHERIT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN CREATE ROLE authenticator LOGIN NOINHERIT; END IF;
END
$guard$;
GRANT anon, authenticated, service_role TO authenticator;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
-- Supabase grants every new object in public to the API roles by default.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
