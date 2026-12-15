-- LSWA-ACADEMY-007 — REVIEW ONLY. Do not execute in production.
-- Separate intake queue; no triggers or inserts on public.leads.
BEGIN;
CREATE TABLE public.formation_intake (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  course text NOT NULL CHECK (course IN ('ai-professional','ai-automation','ai-web-design','collaborazioni')),
  email text NOT NULL CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  contact_name text NOT NULL CHECK (char_length(contact_name) BETWEEN 2 AND 100),
  profile text NOT NULL CHECK (profile IN ('professionista','privato','azienda','ente')),
  organization text NOT NULL DEFAULT '' CHECK (char_length(organization) <= 150),
  goal text NOT NULL DEFAULT '' CHECK (char_length(goal) <= 500),
  notice_version text NOT NULL CHECK (char_length(notice_version) BETWEEN 1 AND 100),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewed','closed')),
  CONSTRAINT formation_intake_dedupe UNIQUE (course,email),
  CHECK (course <> 'collaborazioni' OR (profile IN ('azienda','ente') AND char_length(organization) >= 2))
);
CREATE TABLE public.formation_intake_rate (
  rate_key text NOT NULL CHECK (rate_key ~ '^[0-9a-f]{64}$'),
  bucket timestamptz NOT NULL,
  hits integer NOT NULL CHECK (hits BETWEEN 1 AND 5),
  PRIMARY KEY (rate_key,bucket)
);
CREATE INDEX formation_intake_created_idx ON public.formation_intake(created_at);
CREATE INDEX formation_rate_bucket_idx ON public.formation_intake_rate(bucket);
ALTER TABLE public.formation_intake ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.formation_intake_rate ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.formation_intake, public.formation_intake_rate FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON public.formation_intake TO service_role;
GRANT SELECT, INSERT, UPDATE ON public.formation_intake_rate TO service_role;

CREATE FUNCTION public.formation_intake_submit(
  p_rate_key text, p_course text, p_email text, p_name text,
  p_profile text, p_organization text, p_goal text, p_notice_version text
) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_bucket timestamptz := pg_catalog.date_bin('10 minutes', statement_timestamp(), '2000-01-01 00:00:00+00'::timestamptz);
  v_hits integer;
  v_id uuid;
BEGIN
  -- PostgreSQL row lock serializes concurrent increments for the same key/bucket.
  INSERT INTO public.formation_intake_rate AS r (rate_key,bucket,hits)
  VALUES (p_rate_key,v_bucket,1)
  ON CONFLICT (rate_key,bucket) DO UPDATE SET hits = r.hits + 1 WHERE r.hits < 5
  RETURNING hits INTO v_hits;
  IF v_hits IS NULL THEN RETURN 'rate_limited'; END IF;

  INSERT INTO public.formation_intake(course,email,contact_name,profile,organization,goal,notice_version)
  VALUES(p_course,p_email,p_name,p_profile,p_organization,p_goal,p_notice_version)
  ON CONFLICT ON CONSTRAINT formation_intake_dedupe DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN RETURN 'duplicate'; END IF;
  RETURN 'accepted';
END;
$$;
REVOKE ALL ON FUNCTION public.formation_intake_submit(text,text,text,text,text,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.formation_intake_submit(text,text,text,text,text,text,text,text) TO service_role;
COMMIT;

-- Before any activation: test in a disposable Supabase/PostgreSQL environment.
-- Retention proposal: purge throttle buckets after 24h and review/delete intake
-- records after 90 days; confirm policy and implement separate privileged job.
-- Unique (course,email) covers the initial interest campaign; a later edition
-- must introduce an edition/campaign dimension or explicitly reset the policy.
