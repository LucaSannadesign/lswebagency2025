-- LSWA-ACADEMY-011 — rollback. REVIEW ONLY; same approval gate as the migration.
-- Removes the 011 additions and restores the 007 contract. Lifecycle data
-- (statuses beyond pending/closed, notes, notification outcomes, events) is lost:
-- export it first if needed.
BEGIN;
-- Dynamic SQL: a static reference to cron.job fails to parse where pg_cron is absent.
DO $unschedule$
BEGIN
  IF to_regclass('cron.job') IS NOT NULL THEN
    EXECUTE $q$SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'lswa-formation-purge'$q$;
  END IF;
END
$unschedule$;
DROP FUNCTION IF EXISTS public.formation_intake_purge();
DROP FUNCTION IF EXISTS public.formation_intake_record_notification(text, text, text, text, text);
DROP FUNCTION IF EXISTS public.formation_intake_admin_update(uuid, text, text, text);
REVOKE UPDATE ON public.formation_intake FROM service_role;
DROP TABLE IF EXISTS public.formation_intake_events;
DROP INDEX IF EXISTS public.formation_intake_status_created_idx;
ALTER TABLE public.formation_intake
  DROP CONSTRAINT formation_intake_status_check,
  DROP COLUMN updated_at, DROP COLUMN admin_note, DROP COLUMN internal_notification,
  DROP COLUMN confirmation_notification, DROP COLUMN notification_error, DROP COLUMN notified_at;
UPDATE public.formation_intake SET status = CASE WHEN status = 'pending' THEN 'pending' WHEN status = 'contacted' THEN 'reviewed' ELSE 'closed' END;
ALTER TABLE public.formation_intake
  ADD CONSTRAINT formation_intake_status_check CHECK (status IN ('pending', 'reviewed', 'closed'));
COMMIT;
