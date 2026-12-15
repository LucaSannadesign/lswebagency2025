-- LSWA-ACADEMY-011 — REVIEW ONLY. Production application requires explicit approval.
-- Target: LS CRM Supabase project (jzluttmlyailndrhmedh), AFTER LSWA-ACADEMY-007.
-- Scope: lifecycle, admin audit trail, notification tracking and retention for the
-- separate training intake queue. Never touches public.leads: a training request
-- must never become eligible for the commercial outreach jobs (first-contact
-- drafts select leads with status nuovo/da_verificare and an email).
-- Rollback: LSWA-ACADEMY-011_rollback.sql.
BEGIN;

-- 1. Lifecycle. 007 shipped pending/reviewed/closed and was never applied in
--    Production; the UPDATE keeps the migration safe on any test copy.
ALTER TABLE public.formation_intake DROP CONSTRAINT formation_intake_status_check;
UPDATE public.formation_intake SET status = 'contacted' WHERE status = 'reviewed';
ALTER TABLE public.formation_intake
  ADD CONSTRAINT formation_intake_status_check
    CHECK (status IN ('pending', 'contacted', 'converted', 'declined', 'closed')),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN admin_note text NOT NULL DEFAULT '' CHECK (char_length(admin_note) <= 1000),
  ADD COLUMN internal_notification text NOT NULL DEFAULT 'pending'
    CHECK (internal_notification IN ('pending', 'sent', 'failed', 'disabled')),
  ADD COLUMN confirmation_notification text NOT NULL DEFAULT 'pending'
    CHECK (confirmation_notification IN ('pending', 'sent', 'failed', 'disabled')),
  -- Error codes only (e.g. RESEND_429), never provider messages or personal data.
  ADD COLUMN notification_error text NOT NULL DEFAULT '' CHECK (notification_error ~ '^[A-Z0-9_]{0,40}$'),
  ADD COLUMN notified_at timestamptz;
CREATE INDEX formation_intake_status_created_idx ON public.formation_intake (status, created_at DESC);

-- 2. Audit trail: who changed what and when. No personal data beyond the actor.
CREATE TABLE public.formation_intake_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  intake_id uuid NOT NULL REFERENCES public.formation_intake (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  actor text NOT NULL CHECK (char_length(actor) BETWEEN 1 AND 254),
  action text NOT NULL CHECK (action IN ('status', 'note', 'notification')),
  from_status text,
  to_status text,
  detail text NOT NULL DEFAULT '' CHECK (char_length(detail) <= 64)
);
CREATE INDEX formation_intake_events_intake_idx ON public.formation_intake_events (intake_id, created_at);
ALTER TABLE public.formation_intake_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.formation_intake_events FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.formation_intake_events TO service_role;

-- 3. service_role (server-side only: website endpoint and authenticated CRM pages)
--    may change lifecycle, note and notification columns. Identity fields
--    (course, email, name, profile, organization, goal, notice_version,
--    created_at) stay immutable. No DELETE for any API role.
GRANT UPDATE (status, admin_note, updated_at, internal_notification,
              confirmation_notification, notification_error, notified_at)
  ON public.formation_intake TO service_role;

-- 4. Admin update with audit event, in one transaction.
CREATE FUNCTION public.formation_intake_admin_update(
  p_id uuid, p_status text, p_note text, p_actor text
) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_status text;
  v_note text;
  v_new_note text := coalesce(p_note, '');
BEGIN
  SELECT status, admin_note INTO v_status, v_note
  FROM public.formation_intake WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF v_status = p_status AND v_note = v_new_note THEN RETURN 'unchanged'; END IF;

  UPDATE public.formation_intake
  SET status = p_status, admin_note = v_new_note, updated_at = now()
  WHERE id = p_id;

  IF v_status <> p_status THEN
    INSERT INTO public.formation_intake_events (intake_id, actor, action, from_status, to_status)
    VALUES (p_id, p_actor, 'status', v_status, p_status);
  END IF;
  IF v_note <> v_new_note THEN
    INSERT INTO public.formation_intake_events (intake_id, actor, action) VALUES (p_id, p_actor, 'note');
  END IF;
  RETURN 'updated';
END;
$$;

-- 5. Notification outcome, recorded once per request (idempotent).
CREATE FUNCTION public.formation_intake_record_notification(
  p_course text, p_email text, p_internal text, p_confirmation text, p_error text
) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE v_id uuid;
BEGIN
  UPDATE public.formation_intake
  SET internal_notification = p_internal,
      confirmation_notification = p_confirmation,
      notification_error = coalesce(p_error, ''),
      notified_at = now(),
      updated_at = now()
  WHERE course = p_course AND email = p_email
    AND internal_notification = 'pending' AND confirmation_notification = 'pending'
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN RETURN 'not_recorded'; END IF;
  INSERT INTO public.formation_intake_events (intake_id, actor, action, detail)
  VALUES (v_id, 'system', 'notification', p_internal || '/' || p_confirmation);
  RETURN 'recorded';
END;
$$;

REVOKE ALL ON FUNCTION public.formation_intake_admin_update(uuid, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.formation_intake_record_notification(text, text, text, text, text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.formation_intake_admin_update(uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.formation_intake_record_notification(text, text, text, text, text) TO service_role;

-- 6. Retention (owner decision 2026-12-15, to be stated in the privacy notice):
--    anti-spam counters 24 hours; requests not converted 90 days from submission.
--    Converted requests are kept: their retention follows the customer relationship
--    and must be defined separately. Not callable through the API.
CREATE FUNCTION public.formation_intake_purge() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE v_rate integer; v_intake integer;
BEGIN
  DELETE FROM public.formation_intake_rate WHERE bucket < now() - interval '24 hours';
  GET DIAGNOSTICS v_rate = ROW_COUNT;
  DELETE FROM public.formation_intake
  WHERE status <> 'converted' AND created_at < now() - interval '90 days';
  GET DIAGNOSTICS v_intake = ROW_COUNT;
  RETURN jsonb_build_object('rate_deleted', v_rate, 'intake_deleted', v_intake);
END;
$$;
REVOKE ALL ON FUNCTION public.formation_intake_purge() FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
-- Scheduling is a separate, explicitly approved step: LSWA-ACADEMY-011_pg-cron.sql.
