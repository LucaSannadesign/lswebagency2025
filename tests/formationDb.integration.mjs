// LSWA-ACADEMY-010 — integration tests against a DISPOSABLE PostgreSQL database.
// Skipped unless LSWA_FORMATION_PGHOST is set. Never point it at a real project:
// the suite truncates the intake tables and refuses any database other than
// lswa_formation_test. Prepare the database with docs/formation/LSWA-ACADEMY-010_run.sh.
//
// Each request runs as PostgREST would: connect as authenticator, one transaction,
// SET LOCAL ROLE service_role, call the RPC with named arguments.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { handleFormationIntake } from '../src/lib/formationIntake.server.mjs';
import { sendFormationNotifications } from '../src/lib/formationNotify.server.mjs';

const run = promisify(execFile);
const HOST = process.env.LSWA_FORMATION_PGHOST;
const PORT = process.env.LSWA_FORMATION_PGPORT || '5432';
const DB = 'lswa_formation_test';
const skip = HOST ? false : 'LSWA_FORMATION_PGHOST not set (disposable database required)';
const BARRIER = 4242;
const PARAMS = ['p_rate_key', 'p_course', 'p_email', 'p_name', 'p_profile', 'p_organization', 'p_goal', 'p_notice_version'];

const psql = (user, args, input) => new Promise((resolve, reject) => {
  const child = spawn('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-h', HOST, '-p', PORT, '-U', user, '-d', DB, ...args]);
  let out = '', err = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { err += d; });
  child.on('close', (code) => (code === 0 ? resolve(out.trim()) : reject(new Error(err.trim() || 'psql exit ' + code))));
  child.stdin.end(input);
});
const admin = (sql) => psql('postgres', ['-c', sql]);

// Named-argument call, the same shape supabase-js .rpc() sends through PostgREST.
// Values travel as psql variables (quoted by psql), never concatenated into SQL.
async function rpc(params, { barrier = false } = {}) {
  const vars = PARAMS.flatMap((k) => ['-v', k + '=' + String(params[k] ?? '')]);
  const call = PARAMS.map((k) => k + " => :'" + k + "'").join(', ');
  return psql('authenticator', vars, [
    'BEGIN;',
    'SET LOCAL ROLE service_role;',
    barrier ? 'SELECT pg_advisory_xact_lock_shared(' + BARRIER + ') \\g /dev/null' : '',
    'SELECT public.formation_intake_submit(' + call + ');',
    'COMMIT;',
  ].join('\n'));
}

// Starts all workers behind one exclusive advisory lock, waits until every
// session is blocked on it, then releases them at once.
async function contended(n, makeWork) {
  const holder = spawn('psql', ['-X', '-q', '-At', '-h', HOST, '-p', PORT, '-U', 'postgres', '-d', DB]);
  const exited = new Promise((resolve) => holder.on('close', resolve));
  holder.stdin.write('SELECT pg_advisory_lock(' + BARRIER + ');\n');
  await waitFor(async () => (await admin("SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND objid=" + BARRIER + ' AND granted')) === '1');
  const work = Array.from({ length: n }, (_, i) => makeWork(i));
  await waitFor(async () => Number(await admin("SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND objid=" + BARRIER + ' AND NOT granted')) === n);
  holder.stdin.end('SELECT pg_advisory_unlock(' + BARRIER + ');\n');
  await exited;
  return Promise.all(work);
}
async function waitFor(check, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await check()) return; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('timeout waiting for sessions');
}
const tally = (results) => results.reduce((acc, r) => ({ ...acc, [r]: (acc[r] || 0) + 1 }), {});
const base = (i) => ({ p_course: 'ai-professional', p_name: 'Demo Test', p_profile: 'professionista', p_organization: '', p_goal: '', p_notice_version: 'demo-v1', p_email: 'c' + i + '@example.invalid', p_rate_key: (i % 16).toString(16).repeat(64) });

test.describe('LSWA-ACADEMY-010 database integration', { skip, concurrency: false }, () => {
  test.before(async () => {
    assert.equal(await admin('SELECT current_database()'), DB);
    const { stdout } = await run('psql', ['-X', '-At', '-h', HOST, '-p', PORT, '-U', 'postgres', '-d', DB, '-c', "SELECT to_regprocedure('public.formation_intake_submit(text,text,text,text,text,text,text,text)') IS NOT NULL"]);
    assert.equal(stdout.trim(), 't', 'run LSWA-ACADEMY-010_run.sh first');
  });
  // CASCADE also empties the 011 audit trail (formation_intake_events) when present.
  const RESET = 'TRUNCATE public.formation_intake, public.formation_intake_rate CASCADE';
  test.beforeEach(() => admin(RESET));
  test.after(() => admin(RESET));

  test('concurrency: 25 simultaneous sessions, one IP -> exactly 5 accepted', async () => {
    const results = await contended(25, (i) => rpc({ ...base(i), p_rate_key: 'a'.repeat(64) }, { barrier: true }));
    assert.deepEqual(tally(results), { accepted: 5, rate_limited: 20 });
    assert.equal(await admin('SELECT count(*) FROM public.formation_intake'), '5');
    assert.equal(await admin('SELECT string_agg(hits::text, \',\') FROM public.formation_intake_rate'), '5');
  });

  test('concurrency: 25 simultaneous sessions, same course and email -> exactly 1 row', async () => {
    const results = await contended(25, (i) => rpc({ ...base(i), p_email: 'same@example.invalid', p_rate_key: i.toString(16).padStart(64, '0') }, { barrier: true }));
    assert.deepEqual(tally(results), { accepted: 1, duplicate: 24 });
    assert.equal(await admin('SELECT count(*) FROM public.formation_intake'), '1');
  });

  test('concurrency: same IP and same email -> 1 accepted, 4 duplicate, 20 limited', async () => {
    const results = await contended(25, (i) => rpc({ ...base(i), p_email: 'same@example.invalid', p_rate_key: 'b'.repeat(64) }, { barrier: true }));
    assert.deepEqual(tally(results), { accepted: 1, duplicate: 4, rate_limited: 20 });
  });

  // Handler wired to the real database: validation, mapping, dedupe and rate limit end to end.
  const url = 'https://www.lswebagency.com/api/formazione/interesse';
  const request = (body) => new Request(url, { method: 'POST', headers: { origin: 'https://www.lswebagency.com', 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' }, body: JSON.stringify(body) });
  const options = (ip = '198.51.100.7') => ({ enabled: true, clientIp: ip, secret: 's'.repeat(32), noticeVersion: 'demo-v1', store: (p) => rpc(p) });
  const person = { course: 'ai-professional', profile: 'professionista', name: '  Test Demo ', email: ' Demo@Example.INVALID ', goal: 'Usare l’AI in studio', privacyNoticeAcknowledged: true, privacyNoticeVersion: 'demo-v1', website: '' };

  test('handler -> DB: accepted, normalised, no raw IP stored', async () => {
    const r = await handleFormationIntake(request(person), options());
    assert.equal(r.status, 202);
    const row = await admin("SELECT email || '|' || contact_name || '|' || profile || '|' || goal FROM public.formation_intake");
    assert.equal(row, 'demo@example.invalid|Test Demo|professionista|Usare l’AI in studio');
    const dump = await admin("SELECT row_to_json(r)::text FROM public.formation_intake_rate r");
    assert.ok(!dump.includes('198.51.100.7'));
    assert.match(await admin('SELECT rate_key FROM public.formation_intake_rate'), /^[0-9a-f]{64}$/);
  });

  test('handler -> DB: duplicate answer identical to accepted, single row', async () => {
    const a = await handleFormationIntake(request(person), options('198.51.100.8'));
    const b = await handleFormationIntake(request({ ...person, email: 'demo@example.invalid' }), options('198.51.100.9'));
    assert.equal(a.status, 202); assert.equal(b.status, 202);
    assert.deepEqual(await a.json(), await b.json());
    assert.equal(await admin('SELECT count(*) FROM public.formation_intake'), '1');
  });

  test('handler -> DB: organisations stored separately from individuals', async () => {
    const ente = { ...person, course: 'collaborazioni', profile: 'ente', organization: 'Istituto Demo', email: 'ente@example.invalid' };
    assert.equal((await handleFormationIntake(request(ente), options())).status, 202);
    assert.equal((await handleFormationIntake(request({ ...ente, profile: 'privato' }), options('198.51.100.10'))).status, 422);
    assert.equal(await admin("SELECT profile || '|' || organization FROM public.formation_intake WHERE course='collaborazioni'"), 'ente|Istituto Demo');
  });

  test('handler -> DB: honeypot and invalid payload never reach the database', async () => {
    assert.equal((await handleFormationIntake(request({ ...person, website: 'http://spam.invalid' }), options())).status, 202);
    assert.equal((await handleFormationIntake(request({ ...person, course: 'constructor' }), options())).status, 422);
    assert.equal(await admin('SELECT count(*) FROM public.formation_intake'), '0');
    assert.equal(await admin('SELECT count(*) FROM public.formation_intake_rate'), '0');
  });

  test('handler -> DB: 10 parallel requests from one IP -> 5 accepted, 5 x 429', async () => {
    const responses = await Promise.all(Array.from({ length: 10 }, (_, i) => handleFormationIntake(request({ ...person, email: 'p' + i + '@example.invalid' }), options('203.0.113.5'))));
    assert.deepEqual(tally(responses.map((r) => r.status)), { 202: 5, 429: 5 });
    assert.equal(responses.find((r) => r.status === 429).headers.get('retry-after'), '600');
    assert.equal(await admin('SELECT count(*) FROM public.formation_intake'), '5');
  });

  test('handler -> DB: database failure fails closed without leaking details', async () => {
    const r = await handleFormationIntake(request(person), { ...options(), store: (p) => rpc({ ...p, p_notice_version: '' }) });
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { ok: false, error: 'NOT_AVAILABLE' });
  });

  // LSWA-ACADEMY-011: notification outcome recorded in the database, once, with Resend mocked.
  test('handler -> DB -> notify: one send pair per new request, outcome recorded once (011)', async (t) => {
    if (await admin("SELECT to_regprocedure('public.formation_intake_record_notification(text,text,text,text,text)') IS NULL") === 't') {
      t.skip('011 migration not applied'); return;
    }
    const sent = [];
    const fetchImpl = async (_url, init) => { sent.push(JSON.parse(init.body).to[0]); return new Response('{"id":"msg_test"}', { status: 200 }); };
    const record = (req) => (internal, confirmation, error) => psql('authenticator', [
      '-v', 'c=' + req.course, '-v', 'e=' + req.email, '-v', 'i=' + internal, '-v', 'k=' + confirmation, '-v', 'x=' + error,
    ], "BEGIN;\nSET LOCAL ROLE service_role;\nSELECT public.formation_intake_record_notification(:'c', :'e', :'i', :'k', :'x');\nCOMMIT;");
    const notify = (req) => sendFormationNotifications(req, { enabled: true, apiKey: 're_test_dummy', from: 'test@example.invalid', internalTo: 'interno@example.invalid', fetchImpl, record: record(req) });
    const first = await handleFormationIntake(request(person), { ...options('198.51.100.20'), notify });
    const again = await handleFormationIntake(request(person), { ...options('198.51.100.21'), notify });
    assert.equal(first.status, 202); assert.equal(again.status, 202);
    assert.deepEqual(sent, ['interno@example.invalid', 'demo@example.invalid']);
    assert.equal(await admin("SELECT internal_notification || '|' || confirmation_notification || '|' || notification_error || '|' || (notified_at IS NOT NULL) FROM public.formation_intake"), 'sent|sent||true');
    assert.equal(await admin("SELECT count(*) FROM public.formation_intake_events WHERE action = 'notification'"), '1');
  });
});
