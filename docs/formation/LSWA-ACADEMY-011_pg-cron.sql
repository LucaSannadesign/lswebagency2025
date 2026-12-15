-- LSWA-ACADEMY-011 — REVIEW ONLY. Requires explicit approval: enables an extension
-- in the LS CRM Production project. pg_cron is included in every Supabase plan
-- (no added cost); it is available but NOT installed in jzluttmlyailndrhmedh
-- (verified read-only on 2026-12-15).
-- Runs the retention purge daily at 03:17 UTC.
-- Rollback: SELECT cron.unschedule('lswa-formation-purge');
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
SELECT cron.schedule('lswa-formation-purge', '17 3 * * *', $$SELECT public.formation_intake_purge()$$);
