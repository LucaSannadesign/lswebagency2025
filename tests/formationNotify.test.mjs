// LSWA-ACADEMY-011 — notification tests. Resend is always mocked: no network, no real email.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sendFormationNotifications, buildFormationNotifications, notificationKey } from '../src/lib/formationNotify.server.mjs';
import { handleFormationIntake } from '../src/lib/formationIntake.server.mjs';

const req = { course: 'ai-professional', profile: 'azienda', name: 'Mario Demo', email: 'mario@example.invalid', organization: 'Impresa Demo', goal: 'Formare il team\nsu AI', noticeVersion: 'demo-v1' };
const base = { enabled: true, apiKey: 're_test_dummy', from: 'LS Web Agency <info@example.invalid>', internalTo: 'interno@example.invalid' };
function mockFetch(responder = () => new Response(JSON.stringify({ id: 'msg_1' }), { status: 200 })) {
  const calls = [];
  const fn = async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return responder(calls.length); };
  return { fn, calls };
}
const recorder = () => { const rows = []; return { rows, record: async (...a) => { rows.push(a); } }; };

test('disabled: nothing sent, outcome recorded as disabled', async () => {
  const f = mockFetch(); const r = recorder();
  const out = await sendFormationNotifications(req, { ...base, enabled: false, fetchImpl: f.fn, record: r.record });
  assert.equal(f.calls.length, 0);
  assert.deepEqual(r.rows, [['disabled', 'disabled', '']]);
  assert.equal(out.internal, 'disabled');
});

test('misconfigured: no send, explicit error code, no fallback sender', async () => {
  for (const missing of ['apiKey', 'from', 'internalTo']) {
    const f = mockFetch(); const r = recorder();
    await sendFormationNotifications(req, { ...base, [missing]: '', fetchImpl: f.fn, record: r.record });
    assert.equal(f.calls.length, 0, missing);
    assert.deepEqual(r.rows, [['failed', 'failed', 'SERVER_MISCONFIGURED']]);
  }
});

test('sends internal notice and confirmation with stable idempotency keys', async () => {
  const f = mockFetch(); const r = recorder();
  const out = await sendFormationNotifications(req, { ...base, fetchImpl: f.fn, record: r.record });
  assert.equal(f.calls.length, 2);
  const [internal, confirmation] = f.calls;
  assert.equal(internal.url, 'https://api.resend.com/emails');
  assert.deepEqual(internal.body.to, ['interno@example.invalid']);
  assert.equal(internal.body.reply_to, 'mario@example.invalid');
  assert.deepEqual(confirmation.body.to, ['mario@example.invalid']);
  assert.equal(internal.body.from, base.from); assert.equal(confirmation.body.from, base.from);
  assert.equal(internal.init.headers['Idempotency-Key'], notificationKey('ai-professional', 'mario@example.invalid', 'internal'));
  assert.equal(confirmation.init.headers['Idempotency-Key'], notificationKey('ai-professional', 'mario@example.invalid', 'confirmation'));
  assert.equal(notificationKey('ai-professional', 'mario@example.invalid', 'internal'), notificationKey('ai-professional', 'mario@example.invalid', 'internal'));
  assert.ok(!internal.init.headers['Idempotency-Key'].includes('mario'), 'email must not appear in the key');
  assert.deepEqual(r.rows, [['sent', 'sent', '']]);
  assert.deepEqual(out, { internal: 'sent', confirmation: 'sent', error: '' });
});

test('confirmation carries no free text from the form', () => {
  const evil = { ...req, name: 'Visita http://spam.invalid', organization: 'Compra ora', goal: 'clicca http://spam.invalid' };
  const { confirmation, internal } = buildFormationNotifications(evil);
  for (const text of [confirmation.subject, confirmation.text]) {
    assert.ok(!text.includes('spam.invalid') && !text.includes('Compra'), text);
  }
  assert.ok(internal.text.includes('Consenso marketing: NO'));
  assert.ok(internal.text.includes('NON è un lead commerciale'));
  assert.ok(!/\n/.test(internal.subject));
});

test('provider failure and network error are recorded as codes, never thrown', async () => {
  const f = mockFetch((n) => n === 1 ? new Response('{"message":"mario@example.invalid rejected"}', { status: 429 }) : Promise.reject(new Error('boom mario@example.invalid')));
  const r = recorder();
  const out = await sendFormationNotifications(req, { ...base, fetchImpl: f.fn, record: r.record });
  assert.deepEqual(r.rows, [['failed', 'failed', 'RESEND_429']]);
  assert.equal(out.confirmation, 'failed');
  assert.ok(!JSON.stringify(r.rows).includes('mario'));
});

test('2xx without id is not treated as sent', async () => {
  const f = mockFetch(() => new Response('{}', { status: 200 })); const r = recorder();
  await sendFormationNotifications(req, { ...base, fetchImpl: f.fn, record: r.record });
  assert.deepEqual(r.rows, [['failed', 'failed', 'RESEND_NO_ID']]);
});

test('record failure does not throw', async () => {
  const f = mockFetch();
  await assert.doesNotReject(sendFormationNotifications(req, { ...base, fetchImpl: f.fn, record: async () => { throw new Error('db down'); } }));
});

// Handler integration: notify only for a NEW request; response never depends on mail.
const url = 'https://www.lswebagency.com/api/formazione/interesse';
const body = { course: 'ai-professional', profile: 'azienda', name: 'Mario Demo', email: 'Mario@example.invalid', organization: 'Impresa Demo', goal: 'Team', privacyNoticeAcknowledged: true, privacyNoticeVersion: 'demo-v1' };
const make = (b = body) => new Request(url, { method: 'POST', headers: { origin: 'https://www.lswebagency.com', 'content-type': 'application/json' }, body: JSON.stringify(b) });
const opts = (result, notify) => ({ enabled: true, clientIp: '192.0.2.1', secret: 'x'.repeat(32), noticeVersion: 'demo-v1', store: async () => result, notify });

test('handler notifies once for accepted, never for duplicate, rate-limited or honeypot', async () => {
  const seen = [];
  const notify = async (r) => { seen.push(r); };
  assert.equal((await handleFormationIntake(make(), opts('accepted', notify))).status, 202);
  assert.equal((await handleFormationIntake(make(), opts('duplicate', notify))).status, 202);
  assert.equal((await handleFormationIntake(make(), opts('rate_limited', notify))).status, 429);
  assert.equal((await handleFormationIntake(make({ ...body, website: 'x' }), opts('accepted', notify))).status, 202);
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0], { course: 'ai-professional', profile: 'azienda', name: 'Mario Demo', email: 'mario@example.invalid', organization: 'Impresa Demo', goal: 'Team', noticeVersion: 'demo-v1' });
});

test('handler response is identical when notification throws', async () => {
  const ok = await handleFormationIntake(make(), opts('accepted', async () => {}));
  const ko = await handleFormationIntake(make(), opts('accepted', async () => { throw new Error('resend down'); }));
  assert.equal(ok.status, ko.status);
  assert.deepEqual(await ok.json(), await ko.json());
});
