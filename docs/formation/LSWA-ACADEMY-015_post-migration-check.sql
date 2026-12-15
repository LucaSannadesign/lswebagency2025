-- LSWA-ACADEMY-015 — READ-ONLY verification after applying 007 + 011 (+ pg_cron)
-- on the LS CRM project. Safe in Production: catalog queries only, no writes,
-- no personal data selected. Every row must show ok = true.
SELECT check_name, ok FROM (VALUES
  ('tables exist',
     to_regclass('public.formation_intake') IS NOT NULL
     AND to_regclass('public.formation_intake_rate') IS NOT NULL
     AND to_regclass('public.formation_intake_events') IS NOT NULL),
  ('RLS enabled on all three tables',
     (SELECT bool_and(relrowsecurity) FROM pg_class
      WHERE oid IN ('public.formation_intake'::regclass, 'public.formation_intake_rate'::regclass, 'public.formation_intake_events'::regclass))),
  ('no RLS policies (closed to API roles)',
     NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid IN ('public.formation_intake'::regclass, 'public.formation_intake_rate'::regclass, 'public.formation_intake_events'::regclass))),
  ('no user triggers (no fan-out to leads)',
     NOT EXISTS (SELECT 1 FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN ('public.formation_intake'::regclass, 'public.formation_intake_events'::regclass))),
  ('anon/authenticated: no table access',
     NOT has_any_column_privilege('anon', 'public.formation_intake', 'SELECT,INSERT,UPDATE')
     AND NOT has_any_column_privilege('authenticated', 'public.formation_intake', 'SELECT,INSERT,UPDATE')
     AND NOT has_table_privilege('anon', 'public.formation_intake_events', 'SELECT,INSERT')
     AND NOT has_table_privilege('authenticated', 'public.formation_intake_events', 'SELECT,INSERT')
     AND NOT has_table_privilege('anon', 'public.formation_intake_rate', 'SELECT,INSERT,UPDATE')),
  ('anon/authenticated: no RPC execute',
     NOT has_function_privilege('anon', 'public.formation_intake_submit(text,text,text,text,text,text,text,text)', 'EXECUTE')
     AND NOT has_function_privilege('authenticated', 'public.formation_intake_submit(text,text,text,text,text,text,text,text)', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'public.formation_intake_admin_update(uuid,text,text,text)', 'EXECUTE')
     AND NOT has_function_privilege('authenticated', 'public.formation_intake_admin_update(uuid,text,text,text)', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'public.formation_intake_record_notification(text,text,text,text,text)', 'EXECUTE')),
  ('service_role: submit, admin, notification RPCs',
     has_function_privilege('service_role', 'public.formation_intake_submit(text,text,text,text,text,text,text,text)', 'EXECUTE')
     AND has_function_privilege('service_role', 'public.formation_intake_admin_update(uuid,text,text,text)', 'EXECUTE')
     AND has_function_privilege('service_role', 'public.formation_intake_record_notification(text,text,text,text,text)', 'EXECUTE')),
  ('purge not callable by any API role',
     NOT has_function_privilege('service_role', 'public.formation_intake_purge()', 'EXECUTE')
     AND NOT has_function_privilege('anon', 'public.formation_intake_purge()', 'EXECUTE')
     AND NOT has_function_privilege('authenticated', 'public.formation_intake_purge()', 'EXECUTE')),
  ('service_role cannot delete or rewrite identity fields',
     NOT has_table_privilege('service_role', 'public.formation_intake', 'DELETE')
     AND NOT has_column_privilege('service_role', 'public.formation_intake', 'email', 'UPDATE')
     AND NOT has_table_privilege('service_role', 'public.formation_intake_events', 'UPDATE,DELETE')),
  ('011 status contract in place',
     (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'formation_intake_status_check') LIKE '%converted%'),
  ('leads untouched: no formation objects reference public.leads',
     NOT EXISTS (SELECT 1 FROM pg_constraint WHERE confrelid = to_regclass('public.leads')
                 AND conrelid IN ('public.formation_intake'::regclass, 'public.formation_intake_events'::regclass)))
) AS t(check_name, ok);

-- After LSWA-ACADEMY-011_pg-cron.sql only (expects exactly one active job):
-- SELECT jobname, schedule, active FROM cron.job WHERE jobname = 'lswa-formation-purge';
-- Later, to confirm the purge ran (no personal data):
-- SELECT status, return_message, start_time FROM cron.job_run_details
--   WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'lswa-formation-purge')
--   ORDER BY start_time DESC LIMIT 5;
