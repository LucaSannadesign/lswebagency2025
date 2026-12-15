// LSWA-ACADEMY-010 — real API tests: supabase-js -> Kong -> PostgREST -> Postgres.
// Runs ONLY against a LOCAL Supabase stack (supabase start) with schema 007 applied.
// Skipped unless LSWA_FORMATION_SUPABASE_URL is set; refuses any non-loopback URL,
// so it can never write to a hosted project. Truncates the intake tables.
//
// Required env (local stack values, never production keys):
//   LSWA_FORMATION_SUPABASE_URL, LSWA_FORMATION_SUPABASE_SECRET (sb_secret_...),
//   LSWA_FORMATION_SUPABASE_PUBLISHABLE (sb_publishable_...),
//   LSWA_FORMATION_SUPABASE_JWT_SECRET (JWKS of the local stack), LSWA_FORMATION_SUPABASE_DB_URL
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { handleFormationIntake } from '../src/lib/formationIntake.server.mjs';

const env = process.env;
const URL_ = env.LSWA_FORMATION_SUPABASE_URL;
const local = (u) => { try { return ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(u).hostname); } catch { return false; } };
const skip = !URL_ ? 'LSWA_FORMATION_SUPABASE_URL not set (local Supabase stack required)'
  : !local(URL_) || !local(env.LSWA_FORMATION_SUPABASE_DB_URL) ? 'refusing non-local Supabase URL' : false;

const sql = async (q) => (await promisify(execFile)('psql', ['-X', '-At', '-v', 'ON_ERROR_STOP=1', env.LSWA_FORMATION_SUPABASE_DB_URL, '-c', q])).stdout.trim();
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
// Same construction as src/pages/api/formazione/interesse.ts.
const server = () => createClient(URL_, env.LSWA_FORMATION_SUPABASE_SECRET, opts);
const publishable = () => createClient(URL_, env.LSWA_FORMATION_SUPABASE_PUBLISHABLE, opts);
const store = (db) => async (params) => {
  const { data, error } = await db.rpc('formation_intake_submit', params);
  if (error) throw new Error('intake store unavailable');
  return data;
};

// Signs a token for the `authenticated` role with the stack's own HS256 key,
// to emulate any logged-in end user of the project.
function authenticatedToken() {
  const jwks = JSON.parse(env.LSWA_FORMATION_SUPABASE_JWT_SECRET);
  const key = Buffer.from(jwks.keys.find((k) => k.kty === 'oct').k, 'base64url');
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const body = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ role: 'authenticated', sub: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 600 });
  return body + '.' + createHmac('sha256', key).update(body).digest('base64url');
}

const params = (i, over = {}) => ({ p_rate_key: (i % 16).toString(16).repeat(64), p_course: 'ai-professional', p_email: 'api' + i + '@example.invalid', p_name: 'Demo Test', p_profile: 'professionista', p_organization: '', p_goal: '', p_notice_version: 'demo-v1', ...over });
const tally = (xs) => xs.reduce((a, x) => ({ ...a, [x]: (a[x] || 0) + 1 }), {});
const count = () => sql('SELECT count(*) FROM public.formation_intake');

test.describe('LSWA-ACADEMY-010 Supabase API (local stack)', { skip, concurrency: false }, () => {
  test.beforeEach(() => sql('TRUNCATE public.formation_intake, public.formation_intake_rate'));
  test.after(() => sql('TRUNCATE public.formation_intake, public.formation_intake_rate'));

  test('secret key: rpc returns the plain status strings expected by interesse.ts', async () => {
    const db = server();
    const a = await db.rpc('formation_intake_submit', params(1));
    assert.equal(a.error, null); assert.equal(a.data, 'accepted');
    const b = await db.rpc('formation_intake_submit', params(1));
    assert.equal(b.data, 'duplicate');
    assert.equal(await count(), '1');
  });

  test('secret key: 25 concurrent API calls, one IP -> 5 accepted, 20 rate_limited', async () => {
    const db = server();
    const res = await Promise.all(Array.from({ length: 25 }, (_, i) => db.rpc('formation_intake_submit', params(i, { p_rate_key: 'a'.repeat(64) }))));
    assert.ok(res.every((r) => r.error === null));
    assert.deepEqual(tally(res.map((r) => r.data)), { accepted: 5, rate_limited: 20 });
    assert.equal(await count(), '5');
  });

  test('secret key: 25 concurrent API calls, same email -> 1 row', async () => {
    const db = server();
    const res = await Promise.all(Array.from({ length: 25 }, (_, i) => db.rpc('formation_intake_submit', params(i, { p_email: 'same@example.invalid', p_rate_key: i.toString(16).padStart(64, '0') }))));
    assert.deepEqual(tally(res.map((r) => r.data)), { accepted: 1, duplicate: 24 });
    assert.equal(await count(), '1');
  });

  test('publishable key (anon): rpc, read and write denied, nothing stored', async () => {
    const db = publishable();
    const rpc = await db.rpc('formation_intake_submit', params(2));
    assert.equal(rpc.data, null); assert.equal(rpc.error?.code, '42501');
    const read = await db.from('formation_intake').select('*');
    assert.equal(read.error?.code, '42501');
    const write = await db.from('formation_intake').insert({ course: 'ai-professional', email: 'x@example.invalid', contact_name: 'Demo', profile: 'privato', notice_version: 'demo-v1' });
    assert.equal(write.error?.code, '42501');
    const rate = await db.from('formation_intake_rate').select('*');
    assert.equal(rate.error?.code, '42501');
    assert.equal(await count(), '0');
  });

  test('logged-in user token (authenticated): rpc and read denied', async () => {
    const db = createClient(URL_, env.LSWA_FORMATION_SUPABASE_PUBLISHABLE, { ...opts, global: { headers: { Authorization: 'Bearer ' + authenticatedToken() } } });
    const rpc = await db.rpc('formation_intake_submit', params(3));
    assert.equal(rpc.error?.code, '42501');
    const read = await db.from('formation_intake').select('*');
    assert.equal(read.error?.code, '42501');
  });

  test('secret key: queue is append-only over the API (no update, no delete)', async () => {
    const db = server();
    await db.rpc('formation_intake_submit', params(4));
    const upd = await db.from('formation_intake').update({ status: 'closed' }).eq('email', 'api4@example.invalid');
    assert.equal(upd.error?.code, '42501');
    const del = await db.from('formation_intake').delete().eq('email', 'api4@example.invalid');
    assert.equal(del.error?.code, '42501');
    assert.equal(await sql("SELECT status FROM public.formation_intake"), 'pending');
  });

  test('invalid data reaching the API is rejected by constraints (23514) and leaves no rate row', async () => {
    const r = await server().rpc('formation_intake_submit', params(5, { p_course: 'corso-inesistente' }));
    assert.equal(r.error?.code, '23514');
    assert.equal(await sql('SELECT count(*) FROM public.formation_intake_rate'), '0');
  });

  // The production handler wired exactly like interesse.ts.
  const request = (body) => new Request('https://www.lswebagency.com/api/formazione/interesse', { method: 'POST', headers: { origin: 'https://www.lswebagency.com', 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) });
  const person = { course: 'ai-professional', profile: 'professionista', name: 'Test Demo', email: 'Demo@Example.invalid', goal: '', privacyNoticeAcknowledged: true, privacyNoticeVersion: 'demo-v1', website: '' };
  const handler = (body, ip = '198.51.100.20', db = server()) => handleFormationIntake(request(body), { enabled: true, clientIp: ip, secret: 's'.repeat(32), noticeVersion: 'demo-v1', store: store(db) });

  test('handler + supabase-js: accepted, duplicate indistinguishable, organisation stored', async () => {
    const a = await handler(person);
    const b = await handler({ ...person, email: 'demo@example.invalid' }, '198.51.100.21');
    assert.equal(a.status, 202); assert.equal(b.status, 202);
    assert.deepEqual(await a.json(), await b.json());
    assert.equal((await handler({ ...person, course: 'collaborazioni', profile: 'azienda', organization: 'Impresa Demo', email: 'b2b@example.invalid' })).status, 202);
    assert.equal(await sql("SELECT string_agg(profile || ':' || organization, ',' ORDER BY profile) FROM public.formation_intake"), 'azienda:Impresa Demo,professionista:');
    assert.ok(!(await sql('SELECT string_agg(rate_key, \',\') FROM public.formation_intake_rate')).includes('198.51.100'));
  });

  test('handler + supabase-js: 10 parallel requests from one IP -> 5 x 202, 5 x 429', async () => {
    const res = await Promise.all(Array.from({ length: 10 }, (_, i) => handler({ ...person, email: 'h' + i + '@example.invalid' }, '203.0.113.20')));
    assert.deepEqual(tally(res.map((r) => r.status)), { 202: 5, 429: 5 });
  });

  test('handler with a publishable key misconfigured as server key fails closed (503)', async () => {
    const r = await handler(person, '198.51.100.22', publishable());
    assert.equal(r.status, 503);
    assert.equal(await count(), '0');
  });
});
