\set ON_ERROR_STOP on
-- LSWA-ACADEMY-010 — acceptance tests on a DISPOSABLE database.
-- Prerequisites: LSWA-ACADEMY-010_supabase-bootstrap.sql, then LSWA-ACADEMY-008_intake-test.sql.
-- Emulates the PostgREST request path: connect as authenticator, then
-- SET LOCAL ROLE <jwt role> with request.jwt.claims, exactly one transaction per request.
-- This is an emulation of the Supabase API layer, not a test against Supabase itself.
DO $guard$
BEGIN
  IF current_database() <> 'lswa_formation_test' THEN RAISE EXCEPTION 'Refusing to run outside lswa_formation_test'; END IF;
  IF (SELECT count(*) FROM public.formation_intake) <> 0 OR (SELECT count(*) FROM public.formation_intake_rate) <> 0 THEN
    RAISE EXCEPTION 'Expected empty intake tables';
  END IF;
END
$guard$;

-- 1. Function definition hardening.
DO $definition$
DECLARE f record;
BEGIN
  SELECT p.prosecdef, p.proconfig, p.provolatile INTO f
  FROM pg_proc p WHERE p.oid = 'public.formation_intake_submit(text,text,text,text,text,text,text,text)'::regprocedure;
  IF f.prosecdef THEN RAISE EXCEPTION 'RPC must be SECURITY INVOKER'; END IF;
  IF f.proconfig IS NULL OR NOT ('search_path=""' = ANY (f.proconfig)) THEN RAISE EXCEPTION 'RPC must pin search_path: %', f.proconfig; END IF;
  IF f.provolatile <> 'v' THEN RAISE EXCEPTION 'RPC must be VOLATILE'; END IF;
  IF EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid IN ('public.formation_intake'::regclass, 'public.formation_intake_rate'::regclass) AND NOT tgisinternal) THEN
    RAISE EXCEPTION 'Unexpected triggers on intake tables';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policy WHERE polrelid IN ('public.formation_intake'::regclass, 'public.formation_intake_rate'::regclass)) THEN
    RAISE EXCEPTION 'Unexpected RLS policies: tables must stay closed to API roles';
  END IF;
  -- Two independent barriers: the RPC grant itself, and table grants behind SECURITY INVOKER.
  -- Checked on the catalog so a stray GRANT EXECUTE is caught even while table grants still block it.
  IF has_function_privilege('anon', 'public.formation_intake_submit(text,text,text,text,text,text,text,text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.formation_intake_submit(text,text,text,text,text,text,text,text)', 'EXECUTE')
     OR EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a
                WHERE p.oid = 'public.formation_intake_submit(text,text,text,text,text,text,text,text)'::regprocedure AND a.grantee = 0) THEN
    RAISE EXCEPTION 'RPC executable by anon, authenticated or PUBLIC';
  END IF;
  RAISE NOTICE 'PASS 010-01: SECURITY INVOKER, search_path pinned, VOLATILE, no triggers, no policies, RPC not granted to anon/authenticated/PUBLIC';
END
$definition$;

-- 2. API role matrix through the PostgREST path.
\connect lswa_formation_test authenticator
DO $direct$
BEGIN
  BEGIN PERFORM 1 FROM public.formation_intake; RAISE EXCEPTION 'authenticator read intake';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'PASS 010-02: authenticator itself has no table access (NOINHERIT)';
END
$direct$;

BEGIN;
SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims', '{"role":"anon"}', true) \g /dev/null
DO $anon$
BEGIN
  BEGIN PERFORM public.formation_intake_submit(repeat('c',64),'ai-professional','anon@example.invalid','Demo Test','privato','','','demo-v1');
    RAISE EXCEPTION 'anon executed RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM public.formation_intake; RAISE EXCEPTION 'anon read intake';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.formation_intake(course,email,contact_name,profile,notice_version) VALUES ('ai-professional','x@example.invalid','Demo','privato','demo-v1');
    RAISE EXCEPTION 'anon inserted intake';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM public.formation_intake_rate; RAISE EXCEPTION 'anon read rate';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'PASS 010-03: anon cannot execute RPC, read or write tables';
END
$anon$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000000"}', true) \g /dev/null
DO $auth$
BEGIN
  BEGIN PERFORM public.formation_intake_submit(repeat('d',64),'ai-professional','auth@example.invalid','Demo Test','privato','','','demo-v1');
    RAISE EXCEPTION 'authenticated executed RPC';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM 1 FROM public.formation_intake; RAISE EXCEPTION 'authenticated read intake';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'PASS 010-04: authenticated users (any logged-in account) have no access';
END
$auth$;
ROLLBACK;

-- 3. Database-side validation (defence in depth behind formationLead.mjs).
BEGIN;
SET LOCAL ROLE service_role;
DO $validation$
DECLARE
  bad record;
  n integer := 0;
BEGIN
  FOR bad IN SELECT * FROM (VALUES
    ('course',        repeat('e',64), 'corso-inesistente', 'v@example.invalid', 'Demo Test', 'privato',      '', '', 'demo-v1'),
    ('profile',       repeat('e',64), 'ai-professional',  'v@example.invalid', 'Demo Test', 'studente',     '', '', 'demo-v1'),
    ('email case',    repeat('e',64), 'ai-professional',  'V@Example.invalid', 'Demo Test', 'privato',      '', '', 'demo-v1'),
    ('email spaces',  repeat('e',64), 'ai-professional',  ' v@example.invalid','Demo Test', 'privato',      '', '', 'demo-v1'),
    ('email length',  repeat('e',64), 'ai-professional',  repeat('v',250)||'@x.it', 'Demo Test', 'privato', '', '', 'demo-v1'),
    ('name short',    repeat('e',64), 'ai-professional',  'v@example.invalid', 'D',         'privato',      '', '', 'demo-v1'),
    ('name long',     repeat('e',64), 'ai-professional',  'v@example.invalid', repeat('n',101), 'privato',  '', '', 'demo-v1'),
    ('organization',  repeat('e',64), 'ai-professional',  'v@example.invalid', 'Demo Test', 'azienda', repeat('o',151), '', 'demo-v1'),
    ('goal',          repeat('e',64), 'ai-professional',  'v@example.invalid', 'Demo Test', 'privato',      '', repeat('g',501), 'demo-v1'),
    ('notice empty',  repeat('e',64), 'ai-professional',  'v@example.invalid', 'Demo Test', 'privato',      '', '', ''),
    ('rate key',      'not-a-hmac',   'ai-professional',  'v@example.invalid', 'Demo Test', 'privato',      '', '', 'demo-v1'),
    ('b2b private',   repeat('e',64), 'collaborazioni',   'v@example.invalid', 'Demo Test', 'privato', 'Ente Demo', '', 'demo-v1')
  ) AS t(label, k, course, email, name, profile, org, goal, notice)
  LOOP
    BEGIN
      PERFORM public.formation_intake_submit(bad.k, bad.course, bad.email, bad.name, bad.profile, bad.org, bad.goal, bad.notice);
      RAISE EXCEPTION 'accepted invalid input: %', bad.label;
    EXCEPTION WHEN check_violation THEN n := n + 1;
    END;
  END LOOP;
  BEGIN
    PERFORM public.formation_intake_submit(repeat('e',64), NULL, 'v@example.invalid', 'Demo Test', 'privato', '', '', 'demo-v1');
    RAISE EXCEPTION 'accepted NULL course';
  EXCEPTION WHEN not_null_violation THEN n := n + 1;
  END;
  IF EXISTS (SELECT 1 FROM public.formation_intake) OR EXISTS (SELECT 1 FROM public.formation_intake_rate) THEN
    RAISE EXCEPTION 'rejected input left rows behind (rate counter not rolled back)';
  END IF;
  RAISE NOTICE 'PASS 010-05: % invalid inputs rejected by constraints, no partial writes', n;
END
$validation$;

-- 4. service_role is limited to SELECT/INSERT: no update, delete or truncate of the queue.
DO $service_limits$
BEGIN
  BEGIN UPDATE public.formation_intake SET status = 'closed'; RAISE EXCEPTION 'service_role updated intake';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM public.formation_intake; RAISE EXCEPTION 'service_role deleted intake';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM public.formation_intake_rate; RAISE EXCEPTION 'service_role deleted rate';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'PASS 010-06: service_role cannot update or delete queue and rate rows';
END
$service_limits$;
ROLLBACK;

-- 5. Persistence: committed requests survive the session; one transaction per request.
BEGIN; SET LOCAL ROLE service_role;
SELECT public.formation_intake_submit(repeat('f',64),'ai-professional','persist@example.invalid','Persistenza Demo','professionista','','Obiettivo demo','demo-v1') AS r1 \gset
COMMIT;
BEGIN; SET LOCAL ROLE service_role;
SELECT public.formation_intake_submit(repeat('f',64),'collaborazioni','ente@example.invalid','Referente Demo','ente','Ente Demo','Laboratorio','demo-v1') AS r2 \gset
COMMIT;
\connect lswa_formation_test postgres
-- psql does not interpolate variables inside dollar quotes: pass them as session settings.
SELECT set_config('lswa.r1', :'r1', false), set_config('lswa.r2', :'r2', false) \g /dev/null
DO $persist$
DECLARE row_count integer; b2b record;
BEGIN
  IF current_setting('lswa.r1') <> 'accepted' OR current_setting('lswa.r2') <> 'accepted' THEN
    RAISE EXCEPTION 'persistence submit failed: % %', current_setting('lswa.r1'), current_setting('lswa.r2');
  END IF;
  SELECT count(*) INTO row_count FROM public.formation_intake;
  IF row_count <> 2 THEN RAISE EXCEPTION 'expected 2 persisted rows, found %', row_count; END IF;
  SELECT * INTO b2b FROM public.formation_intake WHERE course = 'collaborazioni';
  IF b2b.profile <> 'ente' OR b2b.organization <> 'Ente Demo' OR b2b.status <> 'pending' OR b2b.notice_version <> 'demo-v1' THEN
    RAISE EXCEPTION 'B2B row not persisted as sent';
  END IF;
  IF (SELECT hits FROM public.formation_intake_rate WHERE rate_key = repeat('f',64)) <> 2 THEN RAISE EXCEPTION 'rate counter not persisted'; END IF;
  RAISE NOTICE 'PASS 010-07: rows and rate counter persisted across sessions; individuals and organisations stored with their profile';
END
$persist$;
TRUNCATE public.formation_intake, public.formation_intake_rate;
-- Tables are left empty for the Node integration tests.
