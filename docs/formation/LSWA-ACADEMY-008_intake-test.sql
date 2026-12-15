\set ON_ERROR_STOP on
-- Run ONLY against a fresh disposable local PostgreSQL database
-- named lswa_formation_test, as its local administrative user.
-- Example: psql -X -h 127.0.0.1 -d lswa_formation_test -f docs/formation/LSWA-ACADEMY-008_intake-test.sql
DO $guard$
BEGIN
 IF current_database() <> 'lswa_formation_test' THEN
   RAISE EXCEPTION 'Refusing to run outside lswa_formation_test';
 END IF;
 IF to_regclass('public.formation_intake') IS NOT NULL
    OR to_regclass('public.formation_intake_rate') IS NOT NULL
    OR to_regprocedure('public.formation_intake_submit(text,text,text,text,text,text,text,text)') IS NOT NULL THEN
   RAISE EXCEPTION 'Use a fresh disposable database';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END
$guard$;
\ir LSWA-ACADEMY-007_intake-review.sql
BEGIN;
DO $privileges$
DECLARE sig text := 'public.formation_intake_submit(text,text,text,text,text,text,text,text)';
BEGIN
 IF has_table_privilege('anon','public.formation_intake','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated','public.formation_intake','SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'intake privilege leak'; END IF;
 IF has_table_privilege('anon','public.formation_intake_rate','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege('authenticated','public.formation_intake_rate','SELECT,INSERT,UPDATE,DELETE') THEN RAISE EXCEPTION 'rate privilege leak'; END IF;
 IF has_function_privilege('anon',sig,'EXECUTE') OR has_function_privilege('authenticated',sig,'EXECUTE') OR NOT has_function_privilege('service_role',sig,'EXECUTE') THEN RAISE EXCEPTION 'RPC privilege error'; END IF;
 IF (SELECT count(*) FROM pg_class WHERE oid IN ('public.formation_intake'::regclass,'public.formation_intake_rate'::regclass) AND relrowsecurity) <> 2 THEN RAISE EXCEPTION 'RLS missing'; END IF;
 RAISE NOTICE 'PASS: RLS and permissions';
END
$privileges$;
SET LOCAL ROLE service_role;
DO $cases$
DECLARE
 k text := repeat('a',64);
 v text;
BEGIN
 v := public.formation_intake_submit(k,'ai-professional','test@example.invalid','Demo Test','professionista','','Esempio','demo-v1');
 IF v IS DISTINCT FROM 'accepted' THEN RAISE EXCEPTION 'first: %',v; END IF;
 v := public.formation_intake_submit(k,'ai-professional','test@example.invalid','Demo Test','professionista','','Esempio','demo-v1');
 IF v IS DISTINCT FROM 'duplicate' THEN RAISE EXCEPTION 'duplicate: %',v; END IF;
 v := public.formation_intake_submit(k,'ai-automation','test@example.invalid','Demo Test','professionista','','Esempio','demo-v1');
 IF v IS DISTINCT FROM 'accepted' THEN RAISE EXCEPTION 'other course: %',v; END IF;
 v := public.formation_intake_submit(k,'ai-professional','second@example.invalid','Demo Test','professionista','','Esempio','demo-v1');
 IF v IS DISTINCT FROM 'accepted' THEN RAISE EXCEPTION 'fourth: %',v; END IF;
 v := public.formation_intake_submit(k,'ai-professional','third@example.invalid','Demo Test','professionista','','Esempio','demo-v1');
 IF v IS DISTINCT FROM 'accepted' THEN RAISE EXCEPTION 'fifth: %',v; END IF;
 v := public.formation_intake_submit(k,'ai-professional','blocked@example.invalid','Demo Test','professionista','','Esempio','demo-v1');
 IF v IS DISTINCT FROM 'rate_limited' THEN RAISE EXCEPTION 'sixth: %',v; END IF;
 IF (SELECT count(*) FROM public.formation_intake) <> 4 THEN RAISE EXCEPTION 'incorrect deduplication'; END IF;
 IF (SELECT hits FROM public.formation_intake_rate WHERE rate_key=k) IS DISTINCT FROM 5 THEN RAISE EXCEPTION 'incorrect rate count'; END IF;
 BEGIN
  PERFORM public.formation_intake_submit(repeat('b',64),'collaborazioni','b2b@example.invalid','Demo Test','ente','','Esempio','demo-v1');
  RAISE EXCEPTION 'invalid B2B accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 IF EXISTS (SELECT 1 FROM public.formation_intake_rate WHERE rate_key=repeat('b',64)) THEN RAISE EXCEPTION 'failed insert did not roll back rate'; END IF;
 RAISE NOTICE 'PASS: accepted, duplicate, cross-course, limit, count, B2B and rollback';
END
$cases$;
RESET ROLE;
ROLLBACK;
-- Tables remain in the disposable database; no test records remain.
-- Separate multi-session concurrency and live Supabase API tests are still required.
