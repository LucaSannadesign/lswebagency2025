// src/pages/api/mini-analisi.ts
// Riceve i dati della Mini‑Analisi / Assistente guidato e salva un lead nel CRM (tabella public.leads).
// La service role NON è mai esposta al client: l'insert avviene solo qui, lato server.
// SICUREZZA: profilo, summary, fascia e pacchetto NON sono mai presi dal client; vengono
// ri‑derivati lato server dalle sole risposte sanitizzate, da valori ammessi e controllati.
import type { APIRoute } from 'astro';
import { Resend } from 'resend';
import { supabaseAdmin } from '../../lib/supabase.server';
import { validateSiteRescueUrl } from '../../lib/siteRescueUrl';
import { serializeStructuredNotes } from '../../lib/structuredNotes';
import { linkLeadToAudit, type AuditLinkOutcome } from '../../lib/leadAuditLink';
import computeProfile, { type Answers } from '../../utils/mini-analisi/computeProfile';
import buildSummary, { type Summary } from '../../utils/mini-analisi/buildSummary';
import { intentLabelById } from '../../utils/mini-analisi/assistantFlow';

export const prerender = false;

const MAX_BODY_BYTES = 20_000; // payload ragionevole per una mini‑analisi
const MAX_FIELD_LEN = 300; // limite per i singoli valori di testo libero
const MAX_ANSWER_KEYS = 40; // limite difensivo sul numero di chiavi in answers
const ALLOWED_SOURCES = new Set(['mini_analisi', 'assistente_ai']);

// Esito dell'accodamento nella coda dell'analisi tecnica (best-effort, mai bloccante).
// Le etichette finiscono nel corpo dell'email: portano il nome del servizio in uso,
// non quello ritirato. Nomi di file, variabili e tabelle restano invece invariati.
type AuditOutcome = 'accodato' | 'duplicato' | 'non_accodato' | 'non_richiesto';
const AUDIT_OUTCOME_LABEL: Record<AuditOutcome, string> = {
  accodato: 'Audit del sito: accodato',
  duplicato: 'Audit del sito: già presente in coda',
  non_accodato: 'Audit del sito: non accodato',
  non_richiesto: 'Audit del sito: non richiesto',
};

// Esito interno del collegamento lead↔audit in lead_site_audits (best-effort,
// mai bloccante). Mostrato in email solo come etichetta, mai con ID tecnici.
const AUDIT_LINK_OUTCOME_LABEL: Record<AuditLinkOutcome, string> = {
  collegato: 'Collegamento CRM: collegato',
  gia_collegato: 'Collegamento CRM: già collegato',
  non_collegato: 'Collegamento CRM: non collegato',
  non_applicabile: 'Collegamento CRM: non applicabile',
};

// Maschera indirizzi email e tronca un errore prima di loggarlo (mai segreti, mai PII completa).
function sanitizeLogMessage(err: unknown): string {
  return (err instanceof Error ? err.message : String(err))
    .replace(/[^\s@]+@[^\s@]+/g, '[email]')
    .slice(0, 200);
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

// 254 caratteri: lunghezza massima pratica di un indirizzo (RFC 5321). Evita di
// salvare nel CRM o usare come replyTo stringhe arbitrariamente lunghe.
const isEmail = (v: unknown): v is string =>
  typeof v === 'string' && v.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

// Tronca una stringa client a un limite ragionevole; restituisce undefined se vuota.
function clampStr(v: unknown, max: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t ? t.slice(0, max) : undefined;
}

// Normalizza un URL facoltativo: accetta domini senza protocollo (→ https://), accetta
// http/https espliciti, RIFIUTA altri schemi (ftp, javascript, mailto…) e input non validi
// (ritorna null). Limite di lunghezza. Va nelle note CRM (nessuna nuova colonna).
function normalizeWebsiteUrl(raw: unknown): string | null {
  const v = (typeof raw === 'string' ? raw : '').trim().slice(0, 200);
  if (!v) return null;
  // Se è presente uno schema esplicito, deve essere http/https.
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^https?:\/\//i.test(v)) return null;
  const withProto = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    if (!u.hostname.includes('.')) return null;
    return u.toString().slice(0, 300);
  } catch {
    return null;
  }
}

// Sanitizza answers ricevute dal client: solo valori stringa, troncati, numero di chiavi limitato.
function sanitizeAnswers(raw: unknown): Answers {
  const out: Record<string, string> = {};
  if (raw && typeof raw === 'object') {
    let count = 0;
    for (const [k, val] of Object.entries(raw as Record<string, unknown>)) {
      if (count >= MAX_ANSWER_KEYS) break;
      if (typeof val === 'string') {
        const t = val.trim().slice(0, MAX_FIELD_LEN);
        if (t) {
          out[k] = t;
          count++;
        }
      }
    }
  }
  return out as Answers;
}

// Priority CRM derivata SOLO dall'urgenza dichiarata (non dal profilo client).
function derivePriorityFromAnswers(answers: Answers): 'alta' | 'media' | 'bassa' {
  switch (answers.urgency) {
    case 'Entro 1 mese':
      return 'alta';
    case '3–6 mesi':
    case 'Non c’è scadenza':
      return 'bassa';
    default:
      return 'media';
  }
}

// problem_detected SOLO con valori enum esistenti nel CRM (nessun valore inventato).
function deriveProblems(answers: Answers): string[] {
  const set = new Set<string>();
  switch (answers.siteStatus) {
    case 'Parto da zero':
    case 'Solo presenza social':
      set.add('sito_assente');
      break;
  }
  switch (answers.primaryNeed) {
    case 'Audit rapido / SEO locale':
      set.add('google_debole');
      break;
    case 'Landing page':
      set.add('serve_landing');
      break;
    case 'Restyling del sito':
      set.add('sito_vecchio');
      break;
  }
  switch (answers.mainGoal) {
    case 'Essere trovato su Google':
      set.add('google_debole');
      break;
    case 'Ricevere più richieste':
      set.add('pochi_contatti');
      break;
    case 'Migliorare immagine e fiducia':
      set.add('immagine_non_professionale');
      break;
    case 'Vendere online':
      set.add('serve_ecommerce');
      break;
  }
  return [...set];
}

function buildNotes(opts: {
  answers: Answers;
  summary: Summary;
  message?: string;
  origin: string;
  flowPath?: string | null;
  websiteUrl?: string | null;
  context?: string | null;
  auditConsent?: boolean;
  english?: boolean;
}): string {
  const { answers, summary, message, origin, flowPath, websiteUrl, context, auditConsent, english } = opts;
  const priorita = (summary.topPriorities ?? []).map((p) => `- ${p.label} (${p.score})`).join('\n') || '- (nessuna priorità dominante)';
  const reason = summary.reason ? `\nMotivazione: ${summary.reason}` : '';
  const msg = message?.trim() ? `Messaggio utente:\n${message.trim()}` : 'Messaggio utente: (nessuno)';
  const structuredData = serializeStructuredNotes(answers, summary);

  // Intestazione dipendente dall'origine reale del lead (entrambe mappate su source="altro").
  const isAssistant = origin === 'assistente_ai';
  const header = isAssistant
    ? [
        'Lead generato dall’Assistente commerciale guidato (sito LS Web Agency).',
        'Origine: assistente_ai (mappata su source="altro").',
        `Percorso scelto: ${flowPath || '—'}`,
        ...(context ? [`Contesto: ${context}`] : []),
      ]
    : [
        'Lead generato dalla Mini‑Analisi Guidata (sito LS Web Agency).',
        'Origine: mini_analisi (mappata su source="altro").',
      ];

  return [
    ...header,
    ...(english ? ['Lingua: EN'] : []),
    `Sito segnalato: ${websiteUrl || '—'}`,
    ...(auditConsent ? ['Consenso all’analisi tecnica: sì'] : []),
    '',
    `Servizio consigliato: ${summary.service ?? '—'}${reason}`,
    `Fascia/Livello: ${summary.level ?? '—'}`,
    '',
    'Priorità emerse:',
    priorita,
    '',
    'Risposte:',
    `- Stato sito: ${answers.siteStatus ?? '—'}`,
    `- Tipo attività: ${answers.businessType ?? '—'}`,
    `- Obiettivo: ${answers.mainGoal ?? '—'}`,
    `- Bisogno percepito: ${answers.primaryNeed ?? '—'}`,
    `- Contenuti: ${answers.assets ?? '—'}`,
    `- Gestione richieste: ${answers.contactMethod ?? '—'}`,
    `- Urgenza: ${answers.urgency ?? '—'}`,
    '',
    msg,
    // JSON sempre valido: degrada da {answers, summary} a {answers}; se anche
    // la versione ridotta supera il limite, il blocco viene omesso del tutto
    // (il blocco testuale "Risposte:" sopra resta comunque).
    ...(structuredData ? ['', 'Dati strutturati:', structuredData] : []),
  ].join('\n');
}

// Notifica amministrativa via Resend. Best‑effort: non lancia mai e non blocca il flusso.
// Riusa le stesse variabili ambiente del form contatti. Nessuna email automatica al cliente.
async function sendMiniAnalisiNotification(input: {
  contactName: string;
  email: string;
  phone: string;
  businessName: string;
  summary: Summary;
  answers: Answers;
  priority: string;
  message: string;
  websiteUrl?: string | null;
  origin: string;
  flowPath?: string | null;
  auditOutcome: AuditOutcome;
  auditLinkOutcome: AuditLinkOutcome;
  /**
   * true quando l'insert nel CRM è fallito: la notifica parte comunque, con
   * oggetto prefissato, perché è l'unica copia rimasta della richiesta.
   */
  crmFailed?: boolean;
}): Promise<boolean> {
  try {
    // Preview Vercel: nessun invio reale senza consenso esplicito (production invariata).
    if (
      import.meta.env.VERCEL_ENV === 'preview' &&
      import.meta.env.CONTACT_ALLOW_EMAIL_IN_PREVIEW !== 'true'
    ) {
      console.warn('[mini-analisi] preview: invio email disabilitato (CONTACT_ALLOW_EMAIL_IN_PREVIEW non attivo)');
      return false;
    }

    const RESEND_API_KEY = import.meta.env.RESEND_API_KEY;
    const TO = import.meta.env.CONTACT_TO_EMAIL || import.meta.env.MAIL_TO;
    const FROM = import.meta.env.CONTACT_FROM_EMAIL || import.meta.env.MAIL_FROM;

    // Log di sola presenza: mai chiavi, valori env completi o indirizzi email.
    if (!RESEND_API_KEY || !TO || !FROM) {
      console.error('[mini-analisi] email non inviata: configurazione mancante', {
        hasResendKey: Boolean(RESEND_API_KEY),
        hasToEmail: Boolean(TO),
        hasFromEmail: Boolean(FROM),
      });
      return false;
    }

    const service = input.summary.service ?? '—';
    const level = input.summary.level ?? '—';
    const urgency = input.answers.urgency ?? '—';
    const priorities =
      (input.summary.topPriorities ?? []).map((p) => `- ${p.label} (${p.score})`).join('\n') ||
      '- (nessuna priorità dominante)';
    const userMessage = input.message.trim() ? input.message.trim() : '(nessuno)';

    const isAssistant = input.origin === 'assistente_ai';

    // Il nome arriva dal form: CR/LF e separatori di riga Unicode non devono
    // finire nell'oggetto (header). Corpo email e CRM restano invariati.
    const subjectName = input.contactName.replace(/\s*[\r\n\u2028\u2029]+\s*/g, ' ');
    const baseSubject = isAssistant
      ? `Nuova richiesta assistente AI — ${subjectName}`
      : `Nuova mini-analisi LS Web Agency — ${subjectName}`;
    const subject = input.crmFailed ? `[CRM KO] ${baseSubject}` : baseSubject;
    const text = [
      ...(input.crmFailed
        ? [
            'ATTENZIONE: il salvataggio nel CRM è fallito.',
            'Questa email è l’unica copia della richiesta: registrala a mano.',
            '',
          ]
        : []),
      isAssistant
        ? 'Nuova richiesta dall’Assistente commerciale guidato (sito LS Web Agency).'
        : 'Nuova mini‑analisi guidata dal sito LS Web Agency.',
      ...(isAssistant ? [`Percorso scelto: ${input.flowPath || '—'}`] : []),
      '',
      `Nome contatto: ${input.contactName}`,
      `Email: ${input.email}`,
      `Telefono: ${input.phone || '—'}`,
      `Attività: ${input.businessName || '—'}`,
      `Sito segnalato: ${input.websiteUrl || '—'}`,
      '',
      `Servizio consigliato: ${service}`,
      `Livello/Fascia: ${level}`,
      `Priorità: ${input.priority}`,
      `Urgenza: ${urgency}`,
      AUDIT_OUTCOME_LABEL[input.auditOutcome],
      AUDIT_LINK_OUTCOME_LABEL[input.auditLinkOutcome],
      '',
      'Principali priorità emerse:',
      priorities,
      '',
      'Messaggio utente:',
      userMessage,
    ].join('\n');

    const resend = new Resend(RESEND_API_KEY);
    const { error } = await resend.emails.send({
      from: FROM,
      to: [TO],
      replyTo: input.email,
      subject,
      text,
    });

    if (error) {
      // Maschera eventuali indirizzi email nel messaggio prima di loggarlo.
      console.error('[mini-analisi] Resend error', {
        name: (error as any)?.name,
        message: String((error as any)?.message || '').replace(/[^\s@]+@[^\s@]+/g, '[email]').slice(0, 200),
      });
      return false;
    }

    console.log('[mini-analisi] notifica email inviata', {
      toDomain: TO.includes('@') ? TO.split('@').pop() : '(n/a)',
    });
    return true;
  } catch (err) {
    const detail = (err instanceof Error ? err.message : String(err))
      .replace(/[^\s@]+@[^\s@]+/g, '[email]')
      .slice(0, 200);
    console.error('[mini-analisi] eccezione invio email', detail);
    return false;
  }
}

/**
 * Ricevuta al cliente, distinta dalla notifica all'amministratore.
 * Nessun invio per default; modalità test con destinatari in allowlist.
 * Non promettere l'arrivo del report finché la pipeline è attiva e il lead
 * è effettivamente collegato all'audit.
 */
async function sendMiniAnalisiClientReceipt(options: {
  leadId: string;
  contactName: string;
  email: string;
  reportExpected: boolean;
  english: boolean;
}): Promise<boolean> {
  if (import.meta.env.MINI_ANALISI_CLIENT_RECEIPT_ENABLED !== 'true') return false;
  const allowed = String(import.meta.env.MINI_ANALISI_CLIENT_RECEIPT_ALLOWED_TO ?? '')
    .split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean);
  const sendAll = import.meta.env.MINI_ANALISI_CLIENT_RECEIPT_SEND_ALL === 'true';
  if (!sendAll && !allowed.includes(options.email.toLowerCase())) return false;

  const apiKey = import.meta.env.MINI_ANALISI_CLIENT_RECEIPT_RESEND_KEY;
  const sender = import.meta.env.MINI_ANALISI_CLIENT_RECEIPT_FROM;
  if (!apiKey || !sender) {
    console.error('[mini-analisi] ricevuta cliente non configurata');
    return false;
  }
  const promiseReport =
    import.meta.env.MINI_ANALISI_CLIENT_REPORTS_ACTIVE === 'true' && options.reportExpected;
  const greeting = options.contactName.trim().split(/\s+/)[0] || '';
  const italianText = [
    greeting ? 'Buongiorno ' + greeting + ',' : 'Buongiorno,',
    '',
    'Grazie per aver richiesto la valutazione iniziale a LS Web Agency.',
    promiseReport
      ? 'La verifica del sito è stata avviata: riceverai il documento riepilogativo via email al termine dell’analisi.'
      : 'Abbiamo ricevuto la richiesta e ti ricontatteremo per i prossimi passi.',
    '',
    'LS Web Agency',
    'https://www.lswebagency.com',
  ].join('\n');
  const englishText = [
    greeting ? 'Hello ' + greeting + ',' : 'Hello,',
    '',
    'Thank you for requesting the free initial review from LS Web Agency.',
    promiseReport
      ? 'The check of your website has started: you will receive the summary document by email when the analysis is complete.'
      : 'We have received your request and will contact you about the next steps.',
    '',
    'LS Web Agency',
    'https://www.lswebagency.com/en',
  ].join('\n');

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'ls-mini-analisi-ack-' + options.leadId,
      },
      body: JSON.stringify({
        from: sender,
        to: [options.email],
        subject: options.english
          ? 'We have received your initial review request — LS Web Agency'
          : 'Abbiamo ricevuto la tua valutazione iniziale — LS Web Agency',
        text: options.english ? englishText : italianText,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) console.error('[mini-analisi] ricevuta cliente HTTP', response.status);
    return response.ok;
  } catch (error: unknown) {
    console.error('[mini-analisi] ricevuta cliente fallita', sanitizeLogMessage(error));
    return false;
  }
}

export const POST: APIRoute = async ({ request }) => {
  try {
    // Controllo dimensione payload prima di parse.
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return json({ ok: false, error: 'PAYLOAD_TOO_LARGE' }, 413);
    }

    let body: Record<string, unknown>;
    try {
      body = JSON.parse(raw || '{}');
    } catch {
      return json({ ok: false, error: 'INVALID_JSON' }, 400);
    }

    const contactName = clampStr(body.contactName, 120) ?? '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const phone = clampStr(body.phone, 40) ?? '';
    const businessName = clampStr(body.businessName, 160) ?? '';
    const message = clampStr(body.message, 2000) ?? '';
    const privacyConsent = body.privacyConsent === true;
    const honeypot = typeof body.honeypot === 'string' ? body.honeypot.trim() : '';
    // Lingua della pagina da cui arriva la richiesta: solo nelle note e nella ricevuta.
    const english = body.locale === 'en';

    // Honeypot: se compilato, è un bot → fingi successo senza salvare nulla.
    if (honeypot) {
      return json({ ok: true });
    }

    // Validazioni obbligatorie.
    if (!contactName) return json({ ok: false, error: 'MISSING_CONTACT_NAME' }, 400);
    if (!isEmail(email)) return json({ ok: false, error: 'INVALID_EMAIL' }, 400);
    if (!privacyConsent) return json({ ok: false, error: 'PRIVACY_REQUIRED' }, 400);

    // === Dati derivati SOLO lato server da valori sanitizzati/whitelisted ===
    const answers = sanitizeAnswers(body.answers);
    const profile = computeProfile(answers);
    const summary = buildSummary(answers, profile);

    // Origine: whitelist (mai una source arbitraria dal client).
    const rawSource = typeof body.source === 'string' ? body.source.trim() : '';
    const origin = ALLOWED_SOURCES.has(rawSource) ? rawSource : 'mini_analisi';

    // Intento: whitelist sugli id noti; flowPath derivato server‑side (non dal client).
    const rawIntent = typeof body.initialIntent === 'string' ? body.initialIntent.trim().slice(0, 40) : '';
    const initialIntent = intentLabelById[rawIntent] ? rawIntent : '';
    const flowPath = initialIntent ? intentLabelById[initialIntent] : '';

    const websiteUrl = normalizeWebsiteUrl(body.websiteUrl);
    const assistantContext = clampStr(body.assistantContext, 80) ?? '';

    // Consenso ESPLICITO all'analisi tecnica: accettato solo come booleano true.
    // Separato e indipendente da privacyConsent (che resta obbligatorio come sopra).
    const auditConsent = body.auditConsent === true;
    // URL destinato a Site Rescue: validazione STRETTA (anti-SSRF a monte).
    const siteRescueUrl = auditConsent ? validateSiteRescueUrl(body.websiteUrl) : null;
    // Se l'utente autorizza l'analisi, l'URL deve essere presente e valido.
    if (auditConsent && !siteRescueUrl) return json({ ok: false, error: 'INVALID_URL' }, 400);

    const priority = derivePriorityFromAnswers(answers);

    const payload = {
      business_name: businessName || 'Lead da Mini-Analisi',
      contact_name: contactName,
      email,
      phone: phone || null,
      sector: 'altro',
      service_interest: summary.service ?? null,
      status: 'nuovo',
      priority,
      source: 'altro',
      problem_detected: deriveProblems(answers),
      notes: buildNotes({ answers, summary, message, origin, flowPath, websiteUrl: siteRescueUrl ?? websiteUrl, context: assistantContext, auditConsent, english }),
      estimated_value: 0,
      archived: false,
    };

    // Stessa singola operazione PostgREST di prima, ma con ritorno dell'id
    // (serve SOLO server-side per il collegamento in lead_site_audits:
    // mai nella risposta al browser, mai nell'email).
    const { data: leadRow, error } = await supabaseAdmin.from('leads').insert(payload).select('id').single();
    if (error || !leadRow?.id) {
      console.error('[mini-analisi] supabase insert error', error ? sanitizeLogMessage(error.message) : 'lead id mancante');

      // CRM non disponibile: la richiesta NON va persa. Si tenta comunque la
      // notifica email (oggetto con prefisso [CRM KO]) e si risponde con errore
      // 500 solo se falliscono entrambi i canali.
      const rescueEmailSent = await sendMiniAnalisiNotification({
        contactName,
        email,
        phone,
        businessName,
        summary,
        answers,
        priority,
        message,
        websiteUrl: siteRescueUrl ?? websiteUrl,
        origin,
        flowPath,
        // Con consenso l'audit era richiesto ma non è partito (manca il lead):
        // l'email, unica copia rimasta, deve dirlo per il recupero manuale.
        auditOutcome: auditConsent ? 'non_accodato' : 'non_richiesto',
        auditLinkOutcome: 'non_applicabile',
        crmFailed: true,
      });

      if (!rescueEmailSent) {
        console.error('[mini-analisi] richiesta persa: CRM ed email entrambi falliti');
        return json({ ok: false, error: 'SAVE_ERROR' }, 500);
      }

      console.warn('[mini-analisi] CRM fallito, richiesta salvata solo via email');
      return json({
        ok: true,
        leadSaved: false,
        emailSent: true,
        auditQueued: false,
        auditDuplicate: false,
        auditLinked: false,
        auditLinkDuplicate: false,
      });
    }
    const leadId: string = leadRow.id;

    // === Accodamento LS Site Rescue (best‑effort, MAI bloccante) ===
    // Il lead è già salvato: da qui in poi nessun errore può trasformare la
    // richiesta in un errore utente. Accodiamo un audit solo con consenso esplicito
    // e URL valido, evitando duplicati recenti (queued/running negli ultimi 15 min).
    let auditQueued = false;
    let auditDuplicate = false;
    let auditOutcome: AuditOutcome = 'non_richiesto';
    // Collegamento lead↔audit in lead_site_audits: anch'esso best-effort e
    // interno (l'id del lead e dell'audit non lasciano mai il server).
    let auditLinkOutcome: AuditLinkOutcome = 'non_applicabile';
    let auditId: string | null = null;

    if (auditConsent && siteRescueUrl) {
      try {
        const dedupeSince = new Date(Date.now() - 15 * 60 * 1000).toISOString();
        const { data: existing, error: dedupeError } = await supabaseAdmin
          .from('site_audits')
          .select('id')
          .eq('url', siteRescueUrl)
          .in('status', ['queued', 'running'])
          .gte('created_at', dedupeSince)
          .limit(1);

        // Se il controllo duplicati fallisce: NON accodare alla cieca, NON bloccare il lead.
        if (dedupeError) throw dedupeError;

        if (existing && existing.length > 0) {
          auditDuplicate = true;
          auditOutcome = 'duplicato';
          // Audit già in coda per lo stesso URL: il nuovo lead va comunque
          // collegato all'audit esistente (nessun nuovo audit creato).
          auditId = existing[0]?.id ?? null;
        } else {
          // Payload minimo: solo url/name/email. Tutti gli altri campi ai default del DB
          // (status, max_pages, attempt_count, max_attempts, storage_bucket, timestamp…).
          // L'id torna dalla stessa operazione di insert (nessuna query aggiuntiva).
          const { data: createdAudit, error: insertError } = await supabaseAdmin
            .from('site_audits')
            .insert({ url: siteRescueUrl, name: contactName, email })
            .select('id')
            .single();
          if (insertError) throw insertError;
          auditQueued = true;
          auditOutcome = 'accodato';
          auditId = createdAudit?.id ?? null;
        }
      } catch (auditError) {
        auditOutcome = 'non_accodato';
        console.error('[mini-analisi] site audit enqueue error', sanitizeLogMessage(auditError));
      }

      // Relazione nella tabella ponte: fallire qui non tocca lead né audit
      // e non trasforma mai la risposta in errore. Il conflitto sulla PK
      // composta è gestito come "gia_collegato" dentro linkLeadToAudit.
      if (auditId) {
        const linkResult = await linkLeadToAudit(supabaseAdmin, leadId, auditId);
        auditLinkOutcome = linkResult.outcome;
        if (linkResult.errorMessage) {
          console.error('[mini-analisi] lead-audit link error', sanitizeLogMessage(linkResult.errorMessage));
        }
      } else if (auditOutcome === 'accodato' || auditOutcome === 'duplicato') {
        // Audit disponibile ma senza id recuperato: collegamento non riuscito.
        auditLinkOutcome = 'non_collegato';
      }
    }

    // Lead salvato nel CRM: invio della notifica amministrativa via Resend.
    // Best‑effort: se l'email fallisce, il lead resta salvato e la risposta è comunque ok.
    const emailSent = await sendMiniAnalisiNotification({
      contactName,
      email,
      phone,
      businessName,
      summary,
      answers,
      priority,
      message,
      websiteUrl: siteRescueUrl ?? websiteUrl,
      origin,
      flowPath,
      auditOutcome,
      auditLinkOutcome,
    });

    // Email di cortesia: separata dall'invio del PDF dopo il crawl e
    // disabilitata per default fino al collaudo della pipeline completa.
    const clientReceiptSent = await sendMiniAnalisiClientReceipt({
      leadId,
      contactName,
      email,
      reportExpected: (auditQueued || auditDuplicate) &&
        (auditLinkOutcome === 'collegato' || auditLinkOutcome === 'gia_collegato'),
      english,
    });

    // Solo booleani non sensibili: mai leadId o auditId al browser.
    return json({
      ok: true,
      leadSaved: true,
      emailSent,
      clientReceiptSent,
      clientReportExpected: import.meta.env.MINI_ANALISI_CLIENT_REPORTS_ACTIVE === 'true' &&
        (auditQueued || auditDuplicate) &&
        (auditLinkOutcome === 'collegato' || auditLinkOutcome === 'gia_collegato'),
      auditQueued,
      auditDuplicate,
      auditLinked: auditLinkOutcome === 'collegato',
      auditLinkDuplicate: auditLinkOutcome === 'gia_collegato',
    });
  } catch (err) {
    console.error('[mini-analisi] unexpected', sanitizeLogMessage(err));
    return json({ ok: false, error: 'SERVER_ERROR' }, 500);
  }
};
