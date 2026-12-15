// LSWA-ACADEMY-011 — transactional notifications for a NEW training request.
// Called only after the store returned 'accepted': a duplicate or a retried
// request never sends again. Plain text only. Never throws, never logs personal
// data or provider responses. The outcome is recorded once per request
// (formation_intake_record_notification), with error codes only.
import { createHash } from 'node:crypto';

const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 8000;
const COURSES = {
  'ai-professional': 'AI Professional',
  'ai-automation': 'AI Automation',
  'ai-web-design': 'AI Web Design',
  collaborazioni: 'Docenze e collaborazioni',
};
const PROFILES = { professionista: 'Professionista', privato: 'Privato', azienda: 'Azienda', ente: 'Ente pubblico' };
const PRIVACY_URL = 'https://www.lswebagency.com/privacy';

const oneLine = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
const block = (v) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();

/** Stable per-request key: Resend keeps it 24 h and never re-sends the same message. */
export function notificationKey(course, email, kind) {
  const digest = createHash('sha256').update(`${course}\n${email}`).digest('hex').slice(0, 32);
  return `lswa-formation/${course}/${digest}/${kind}`;
}

export function buildFormationNotifications(req, { crmUrl } = {}) {
  const course = COURSES[req.course] ?? oneLine(req.course);
  const profile = PROFILES[req.profile] ?? oneLine(req.profile);
  const internal = {
    subject: oneLine(`[Formazione] Nuova richiesta · ${course} · ${profile}`),
    text: [
      'Nuova manifestazione di interesse da /formazione.',
      '',
      `Corso: ${course}`,
      `Profilo: ${profile}`,
      `Nome: ${oneLine(req.name)}`,
      `Email: ${oneLine(req.email)}`,
      `Organizzazione: ${oneLine(req.organization) || '—'}`,
      `Obiettivo: ${block(req.goal) || '—'}`,
      `Informativa privacy: versione ${oneLine(req.noticeVersion)}`,
      'Consenso marketing: NO (non richiesto dal modulo)',
      '',
      'Questa richiesta NON è un lead commerciale: non entra nelle sequenze di outreach.',
      crmUrl ? `Gestiscila in LS CRM → Formazione: ${crmUrl}` : 'Gestiscila in LS CRM → Formazione.',
    ].join('\n'),
  };
  // Confirmation to the requester: no free text from the form (name, goal,
  // organization), so the form cannot be used to relay arbitrary content.
  const confirmation = {
    subject: `Richiesta ricevuta · ${course} · LSWA Academy`,
    text: [
      'Ciao,',
      '',
      `abbiamo ricevuto la tua manifestazione di interesse per «${course}».`,
      '',
      'Non è un’iscrizione e non è un acquisto: non devi pagare nulla.',
      'Ti scriveremo a questo indirizzo quando saranno disponibili date, programma e condizioni.',
      '',
      'Se non hai inviato tu questa richiesta puoi ignorare questo messaggio: non riceverai comunicazioni promozionali.',
      `Come trattiamo i dati: ${PRIVACY_URL}`,
      '',
      'LS Web Agency · LSWA Academy',
    ].join('\n'),
  };
  return { internal, confirmation };
}

async function deliver(fetchImpl, apiKey, message, key) {
  try {
    const response = await fetchImpl(RESEND_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return { state: 'failed', error: `RESEND_${response.status}` };
    const body = await response.json().catch(() => null);
    return typeof body?.id === 'string' && body.id ? { state: 'sent', error: '' } : { state: 'failed', error: 'RESEND_NO_ID' };
  } catch {
    return { state: 'failed', error: 'NETWORK' };
  }
}

/**
 * Sends the internal notice and the confirmation, then records the outcome.
 * Configuration is all-or-nothing: with notifications off or misconfigured
 * nothing is sent and the request is still stored (the 202 never depends on mail).
 */
export async function sendFormationNotifications(req, config) {
  const { enabled = false, apiKey, from, internalTo, replyTo, crmUrl, fetchImpl = fetch, record } = config ?? {};
  let internal = { state: 'disabled', error: '' };
  let confirmation = { state: 'disabled', error: '' };
  if (enabled) {
    if (!apiKey || !from || !internalTo) {
      internal = confirmation = { state: 'failed', error: 'SERVER_MISCONFIGURED' };
    } else {
      const messages = buildFormationNotifications(req, { crmUrl });
      internal = await deliver(fetchImpl, apiKey, {
        from, to: [internalTo], reply_to: oneLine(req.email), ...messages.internal,
        tags: [{ name: 'category', value: 'formation_internal' }],
      }, notificationKey(req.course, req.email, 'internal'));
      confirmation = await deliver(fetchImpl, apiKey, {
        from, to: [oneLine(req.email)], ...(replyTo ? { reply_to: replyTo } : {}), ...messages.confirmation,
        tags: [{ name: 'category', value: 'formation_confirmation' }],
      }, notificationKey(req.course, req.email, 'confirmation'));
    }
  }
  const error = internal.error || confirmation.error;
  if (typeof record === 'function') {
    try { await record(internal.state, confirmation.state, error); } catch { /* outcome stays 'pending'; visible in the CRM */ }
  }
  return { internal: internal.state, confirmation: confirmation.state, error };
}
