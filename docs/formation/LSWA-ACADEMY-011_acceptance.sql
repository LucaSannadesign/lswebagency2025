\set ON_ERROR_STOP on
-- LSWA-ACADEMY-011 — acceptance tests on a DISPOSABLE database.
-- Prerequisites: 010 bootstrap, 008 (schema 007), 010 acceptance, then
-- LSWA-ACADEMY-011_crm-migration.sql. Same PostgREST emulation as 010:
-- authenticator → SET LOCAL ROLE <api role>, one transaction per request.
DO $guard$
BEGIN
  IF current_database() <> 'lswa_formation_test' THEN RAISE EXCEPTION 'Refusing to run outside lswa_formation_test'; END IF;
  IF (SELECT count(*) FROM public.formation_intake) <> 0 THEN RAISE EXCEPTION 'Expected empty intake table'; END IF;
END
$guard$;

-- 011-01. Definitions and privileges, read from the catalog.
DO $definition$
DECLARE f record; role_name text; fn regprocedure;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.formation_intake_admin_update(uuid,text,text,text)'::regprocedure,
    'public.formation_intake_record_notification(text,text,text,text,text)'::regprocedure] LOOP
    SELECT prosecdef, proconfig INTO f FROM pg_proc WHERE oid = fn;
    IF f.prosecdef THEN RAISE EXCEPTION '% must be SECURITY INVOKER', fn; END IF;
    IF NOT ('search_path=""' = ANY (f.proconfig)) THEN RAISE EXCEPTION '% must pin search_path', fn; END IF;
    IF NOT has_function_privilege('service_role', fn, 'EXECUTE') THEN RAISE EXCEPTION 'service_role cannot execute %', fn; END IF;
  END LOOP;
  SELECT prosecdef, proconfig INTO f FROM pg_proc WHERE oid = 'public.formation_intake_purge()'::regprocedure;
  IF NOT f.prosecdef OR NOT ('search_path=""' = ANY (f.proconfig)) THEN RAISE EXCEPTION 'purge must be SECURITY DEFINER with pinned search_path'; END IF;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_function_privilege(role_name, 'public.formation_intake_purge()', 'EXECUTE') THEN RAISE EXCEPTION '% can execute purge', role_name; END IF;
  END LOOP;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    IF has_function_privilege(role_name, 'public.formation_intake_admin_update(uuid,text,text,text)', 'EXECUTE')
       OR has_function_privilege(role_name, 'public.formation_intake_record_notification(text,text,text,text,text)', 'EXECUTE')
       OR has_table_privilege(role_name, 'public.formation_intake_events', 'SELECT,INSERT,UPDATE,DELETE')
       OR has_any_column_privilege(role_name, 'public.formation_intake', 'SELECT,INSERT,UPDATE') THEN
      RAISE EXCEPTION '% has access to 011 objects', role_name;
    END IF;
  END LOOP;
  -- PUBLIC (grantee 0) must not hold EXECUTE on any 011 function.
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
             WHERE p.proname IN ('formation_intake_admin_update','formation_intake_record_notification','formation_intake_purge')
               AND a.grantee = 0) THEN
    RAISE EXCEPTION 'PUBLIC can execute a 011 function';
  END IF;
  IF has_table_privilege('service_role', 'public.formation_intake', 'DELETE')
     OR has_table_privilege('service_role', 'public.formation_intake_events', 'UPDATE,DELETE')
     OR has_column_privilege('service_role', 'public.formation_intake', 'email', 'UPDATE') THEN
    RAISE EXCEPTION 'service_role privileges wider than designed';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid IN ('public.formation_intake'::regclass, 'public.formation_intake_events'::regclass) AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Unexpected triggers: training requests must not fan out to other tables';
  END IF;
  RAISE NOTICE 'PASS 011-01: hardened definitions; anon/authenticated/PUBLIC excluded; purge not callable by API roles';
END
$definition$;

\connect lswa_formation_test authenticator
-- 011-02. anon and authenticated cannot use any 011 entry point.
BEGIN;
SET LOCAL ROLE anon;
DO $anon$
BEGIN
  BEGIN PERFORM public.formation_intake_admin_update(gen_random_uuid(),'closed','','x'); RAISE EXCEPTION 'anon admin_update';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.formation_intake_record_notification('ai-professional','a@example.invalid','sent','sent',''); RAISE EXCEPTION 'anon record_notification';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.formation_intake_purge(); RAISE EXCEPTION 'anon purge';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM public.formation_intake_events; RAISE EXCEPTION 'anon read events';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$anon$;
ROLLBACK;
BEGIN;
SET LOCAL ROLE authenticated;
DO $auth$
BEGIN
  BEGIN PERFORM public.formation_intake_admin_update(gen_random_uuid(),'closed','','x'); RAISE EXCEPTION 'authenticated admin_update';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.formation_intake_purge(); RAISE EXCEPTION 'authenticated purge';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM public.formation_intake_events; RAISE EXCEPTION 'authenticated read events';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'PASS 011-02: anon and authenticated denied on admin, notification, purge and audit trail';
END
$auth$;
ROLLBACK;

-- 011-03. Admin lifecycle through service_role, with audit trail.
BEGIN; SET LOCAL ROLE service_role;
SELECT public.formation_intake_submit(repeat('a',64),'ai-professional','admin@example.invalid','Admin Demo','azienda','Impresa Demo','Formazione team','demo-v1') \g /dev/null
DO $admin$
DECLARE v_id uuid; v_result text; n integer;
BEGIN
  SELECT id INTO v_id FROM public.formation_intake WHERE email = 'admin@example.invalid';
  v_result := public.formation_intake_admin_update(v_id, 'contacted', 'Richiamata il 15/12', 'operatore@example.invalid');
  IF v_result <> 'updated' THEN RAISE EXCEPTION 'expected updated, got %', v_result; END IF;
  v_result := public.formation_intake_admin_update(v_id, 'contacted', 'Richiamata il 15/12', 'operatore@example.invalid');
  IF v_result <> 'unchanged' THEN RAISE EXCEPTION 'expected unchanged, got %', v_result; END IF;
  v_result := public.formation_intake_admin_update(gen_random_uuid(), 'closed', '', 'operatore@example.invalid');
  IF v_result <> 'not_found' THEN RAISE EXCEPTION 'expected not_found, got %', v_result; END IF;
  BEGIN PERFORM public.formation_intake_admin_update(v_id, 'iscritto', '', 'operatore@example.invalid'); RAISE EXCEPTION 'invalid status accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN PERFORM public.formation_intake_admin_update(v_id, 'closed', repeat('n',1001), 'operatore@example.invalid'); RAISE EXCEPTION 'oversized note accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN PERFORM public.formation_intake_admin_update(v_id, 'closed', '', ''); RAISE EXCEPTION 'empty actor accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  SELECT count(*) INTO n FROM public.formation_intake_events WHERE intake_id = v_id;
  IF n <> 2 THEN RAISE EXCEPTION 'expected 2 audit events (status + note), found %', n; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.formation_intake_events WHERE intake_id = v_id AND action = 'status'
                 AND from_status = 'pending' AND to_status = 'contacted' AND actor = 'operatore@example.invalid') THEN
    RAISE EXCEPTION 'status event not recorded as expected';
  END IF;
  IF (SELECT status FROM public.formation_intake WHERE id = v_id) <> 'contacted' THEN RAISE EXCEPTION 'failed update changed the row'; END IF;
  BEGIN UPDATE public.formation_intake SET email = 'altro@example.invalid'; RAISE EXCEPTION 'service_role changed identity field';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM public.formation_intake; RAISE EXCEPTION 'service_role deleted intake';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM public.formation_intake_events; RAISE EXCEPTION 'service_role deleted audit trail';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'PASS 011-03: status/note changes audited, invalid input rejected atomically, identity fields and history immutable';
END
$admin$;
ROLLBACK;

-- 011-04. Notification outcome is recorded exactly once.
BEGIN; SET LOCAL ROLE service_role;
SELECT public.formation_intake_submit(repeat('b',64),'ai-automation','notify@example.invalid','Notifica Demo','privato','','','demo-v1') \g /dev/null
DO $notify$
DECLARE v_result text; r record;
BEGIN
  v_result := public.formation_intake_record_notification('ai-automation','notify@example.invalid','sent','failed','RESEND_429');
  IF v_result <> 'recorded' THEN RAISE EXCEPTION 'first record: %', v_result; END IF;
  v_result := public.formation_intake_record_notification('ai-automation','notify@example.invalid','sent','sent','');
  IF v_result <> 'not_recorded' THEN RAISE EXCEPTION 'second record must be ignored: %', v_result; END IF;
  SELECT * INTO r FROM public.formation_intake WHERE email = 'notify@example.invalid';
  IF r.internal_notification <> 'sent' OR r.confirmation_notification <> 'failed' OR r.notification_error <> 'RESEND_429' OR r.notified_at IS NULL THEN
    RAISE EXCEPTION 'first outcome overwritten or not stored';
  END IF;
  BEGIN PERFORM public.formation_intake_record_notification('ai-web-design','other@example.invalid','sent','sent','provider said: mario@example.invalid');
  EXCEPTION WHEN check_violation THEN RAISE EXCEPTION 'unexpected check on missing row'; END;
  PERFORM public.formation_intake_submit(repeat('b',64),'ai-web-design','other@example.invalid','Notifica Demo','privato','','','demo-v1');
  BEGIN PERFORM public.formation_intake_record_notification('ai-web-design','other@example.invalid','sent','sent','provider said: mario@example.invalid');
    RAISE EXCEPTION 'free-text error stored';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN PERFORM public.formation_intake_record_notification('ai-web-design','other@example.invalid','maybe','sent','');
    RAISE EXCEPTION 'invalid notification state stored';
  EXCEPTION WHEN check_violation THEN NULL; END;
  RAISE NOTICE 'PASS 011-04: notification outcome stored once, error codes only, invalid states rejected';
END
$notify$;
ROLLBACK;

-- 011-05. Retention: 24 h for anti-spam counters, 90 days for requests not converted.
\connect lswa_formation_test postgres
BEGIN;
INSERT INTO public.formation_intake (created_at, course, email, contact_name, profile, notice_version, status) VALUES
  (now() - interval '91 days', 'ai-professional', 'old-pending@example.invalid',   'Vecchia Demo', 'privato', 'demo-v1', 'pending'),
  (now() - interval '91 days', 'ai-professional', 'old-declined@example.invalid',  'Vecchia Demo', 'privato', 'demo-v1', 'declined'),
  (now() - interval '91 days', 'ai-professional', 'old-converted@example.invalid', 'Cliente Demo', 'privato', 'demo-v1', 'converted'),
  (now() - interval '89 days', 'ai-professional', 'recent@example.invalid',        'Recente Demo', 'privato', 'demo-v1', 'pending');
INSERT INTO public.formation_intake_events (intake_id, actor, action, from_status, to_status)
  SELECT id, 'system', 'status', 'pending', status FROM public.formation_intake WHERE email = 'old-declined@example.invalid';
INSERT INTO public.formation_intake_rate (rate_key, bucket, hits) VALUES
  (repeat('1',64), now() - interval '25 hours', 1),
  (repeat('2',64), now() - interval '23 hours', 1);
SELECT public.formation_intake_purge()::text AS purge_result \gset
SELECT set_config('lswa.purge', :'purge_result', false) \g /dev/null
DO $retention$
DECLARE kept text[];
BEGIN
  IF current_setting('lswa.purge')::jsonb <> '{"rate_deleted": 1, "intake_deleted": 2}'::jsonb THEN
    RAISE EXCEPTION 'unexpected purge counts: %', current_setting('lswa.purge');
  END IF;
  SELECT array_agg(email ORDER BY email) INTO kept FROM public.formation_intake;
  IF kept <> ARRAY['old-converted@example.invalid','recent@example.invalid'] THEN RAISE EXCEPTION 'wrong rows kept: %', kept; END IF;
  IF EXISTS (SELECT 1 FROM public.formation_intake_events) THEN RAISE EXCEPTION 'audit events of purged requests left behind'; END IF;
  IF (SELECT array_agg(rate_key) FROM public.formation_intake_rate) <> ARRAY[repeat('2',64)] THEN RAISE EXCEPTION 'wrong rate rows kept'; END IF;
  RAISE NOTICE 'PASS 011-05: purge removes counters > 24 h and unconverted requests > 90 days with their history; keeps converted and recent rows';
END
$retention$;
ROLLBACK;
