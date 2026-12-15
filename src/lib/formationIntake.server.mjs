import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { prepareTrainingLead } from './formationLead.mjs';

const MAX_BYTES = 8192;
const HOSTS = new Set(['https://www.lswebagency.com', 'https://lswebagency.com']);
const json = (status, data, headers = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers }
});
const accepted = () => json(202, { ok: true, message: 'Richiesta ricevuta. Nessun acquisto effettuato.' });

// Adapter-independent; store must enforce atomic persistent rate limit and dedupe.
// notify (optional) runs only for a NEW request ('accepted'), never for a duplicate;
// its failure never changes the response, so a stored request is never reported lost.
export async function handleFormationIntake(request, { enabled = false, clientIp, secret, noticeVersion, store, notify }) {
  if (!enabled) return json(503, { ok: false, error: 'NOT_AVAILABLE' });
  if (request.method !== 'POST') return json(405, { ok: false, error: 'METHOD' }, { Allow: 'POST' });
  const origin = request.headers.get('origin');
  if (!HOSTS.has(origin) || origin !== new URL(request.url).origin || (request.headers.get('sec-fetch-site') && request.headers.get('sec-fetch-site') !== 'same-origin')) return json(403, { ok: false, error: 'ORIGIN' });
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') return json(415, { ok: false, error: 'CONTENT_TYPE' });
  if (typeof clientIp !== 'string' || !isIP(clientIp) || typeof secret !== 'string' || Buffer.byteLength(secret) < 32 || !noticeVersion || typeof store !== 'function') return json(503, { ok: false, error: 'NOT_AVAILABLE' });
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_BYTES)) return json(413, { ok: false, error: 'TOO_LARGE' });
  let raw;
  try {
    const reader = request.body?.getReader();
    if (!reader) return json(400, { ok: false, error: 'INVALID_JSON' });
    const chunks = []; let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) { await reader.cancel(); return json(413, { ok: false, error: 'TOO_LARGE' }); }
        chunks.push(Buffer.from(value));
      }
    } finally { reader.releaseLock(); }
    raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch { return json(400, { ok: false, error: 'INVALID_JSON' }); }
  if (raw?.privacyNoticeVersion !== noticeVersion) return json(422, { ok: false, error: 'VALIDATION', field: 'privacy' });
  const parsed = prepareTrainingLead(raw);
  if (!parsed.ok) return parsed.field === 'honeypot' ? accepted() : json(422, { ok: false, error: 'VALIDATION', field: parsed.field });
  const { course, profile, goal } = JSON.parse(parsed.lead.notes);
  const rateKey = createHmac('sha256', secret).update('formation-ip:v1:' + clientIp.toLowerCase()).digest('hex');
  try {
    const organization = typeof raw.organization === 'string' ? raw.organization.trim() : '';
    const result = await store({ p_rate_key: rateKey, p_course: course, p_email: parsed.lead.email, p_name: parsed.lead.contact_name, p_profile: profile, p_organization: organization, p_goal: goal, p_notice_version: noticeVersion });
    if (result === 'accepted' && typeof notify === 'function') {
      try { await notify({ course, profile, name: parsed.lead.contact_name, email: parsed.lead.email, organization, goal, noticeVersion }); } catch { /* recorded by notify */ }
    }
    if (result === 'accepted' || result === 'duplicate') return accepted();
    if (result === 'rate_limited') return json(429, { ok: false, error: 'TRY_LATER' }, { 'Retry-After': '600' });
  } catch { /* Fail closed. Never log PII or provider response. */ }
  return json(503, { ok: false, error: 'NOT_AVAILABLE' });
}
