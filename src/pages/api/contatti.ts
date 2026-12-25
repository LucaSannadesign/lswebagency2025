import type { APIRoute } from "astro";
import { Resend } from "resend";

export const prerender = false;

const BUILD_FINGERPRINT = "contatti-v4-test-deploy";

/** Rate limit in-memory per IP (vedi limiti su deploy serverless) */
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 8;
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();

function getClientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const cf = request.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  return "unknown";
}

function checkRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const key = ipKey || "unknown";
  const record = rateLimitMap.get(key);
  if (!record || now > record.resetTime) {
    rateLimitMap.set(key, { count: 1, resetTime: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (record.count >= RATE_LIMIT_MAX) return false;
  record.count++;
  return true;
}

/**
 * Legge variabili d'ambiente sia in locale (Astro) sia su Vercel (process.env)
 */
function env(key: string): string | undefined {
  const values: Record<string, string | undefined> = {
    RESEND_API_KEY: import.meta.env.RESEND_API_KEY,
    CONTACT_TO_EMAIL: import.meta.env.CONTACT_TO_EMAIL,
    CONTACT_FROM_EMAIL: import.meta.env.CONTACT_FROM_EMAIL,
    MAIL_TO: import.meta.env.MAIL_TO,
    MAIL_FROM: import.meta.env.MAIL_FROM,
    MAIL_SUBJECT_PREFIX: import.meta.env.MAIL_SUBJECT_PREFIX,
    VERCEL_ENV: import.meta.env.VERCEL_ENV,
    CONTACT_ALLOW_EMAIL_IN_PREVIEW: import.meta.env.CONTACT_ALLOW_EMAIL_IN_PREVIEW,
  };

  return values[key];
}

function isEmail(value: string): boolean {
  // Regex base, affidabile per form contatti (non “perfetta” RFC, ma pratica)
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(value);
}

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

function getContentType(req: Request): string {
  return (req.headers.get("content-type") || "").toLowerCase();
}

const GENERIC_BACKEND_MESSAGE =
  "Servizio temporaneamente non disponibile. Riprova più tardi.";

function maskEmailForLog(value: string): string {
  const trimmed = value.trim();
  const at = trimmed.indexOf("@");
  if (at <= 0 || at >= trimmed.length - 1) return "[redacted]";
  const local = trimmed.slice(0, at);
  const domain = trimmed.slice(at + 1);
  const show = local.slice(0, 2);
  return `${show}***@${domain}`;
}

function payloadSummaryForLog(data: unknown): Record<string, unknown> {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { shape: Array.isArray(data) ? "array" : typeof data };
  }
  const o = data as Record<string, unknown>;
  const nameRaw = o.name ?? o.nome;
  const name = typeof nameRaw === "string" ? nameRaw : "";
  const email = typeof o.email === "string" ? o.email : "";
  const msgRaw = o.message ?? o.messaggio ?? o.body;
  const msg = typeof msgRaw === "string" ? msgRaw : "";
  return {
    keys: Object.keys(o),
    nameLen: name.length,
    emailMasked: email ? maskEmailForLog(email) : "absent",
    messageLen: msg.length,
    privacy: o.privacy === true,
    honeypotFilled:
      typeof o.ref_note === "string" && o.ref_note.trim().length > 0,
  };
}

/**
 * Analizza l'errore Resend e restituisce un codice diagnostico specifico
 */
function diagnoseResendError(error: any): string {
  const message = String(error?.message || "");
  const name = String(error?.name || "");
  const combined = `${message} ${name}`;

  // Unauthorized/Forbidden/API Key issues
  if (/unauthorized|forbidden|api key/i.test(combined)) {
    return "RESEND_UNAUTHORIZED";
  }

  // From domain/sender verification issues
  if (/from.*verif|domain.*verif|sender.*verif/i.test(combined)) {
    return "FROM_NOT_VERIFIED";
  }

  // To/recipient validation issues
  if (/to.*invalid|recipient|address/i.test(combined)) {
    return "TO_INVALID";
  }

  // Rate limiting
  if (/rate limit|429/i.test(combined)) {
    return "RESEND_RATE_LIMIT";
  }

  // Fallback
  return "EMAIL_PROVIDER_ERROR";
}

type CrmLeadInput = {
  name: string;
  email: string;
  phone: string;
  service: string;
  message: string;
  requestedServizioLabel: string;
  requestedServizioSlug: string;
  requestedPacchettoLabel: string;
  requestedPacchettoSlug: string;
  /** true se la richiesta arriva dalle pagine inglesi. */
  english?: boolean;
};

/**
 * Stati ammessi dal vincolo `leads_status_check`, per i soli valori scritti da
 * questo endpoint. L'ampliamento con 'scartato_honeypot' è in
 * src/pages/api/_leads-status.sql e va eseguito a mano prima del deploy.
 */
type LeadStatus = "nuovo" | "scartato_honeypot";

/**
 * Salva il lead nel CRM (public.leads) in modo best-effort.
 * Import dinamico + try/catch: un eventuale problema Supabase (env mancanti,
 * errore di rete o insert) NON deve mai propagarsi né bloccare l'invio email.
 * Ritorna true solo se l'insert è andato a buon fine.
 */
async function saveLeadToCrm(input: CrmLeadInput, status: LeadStatus = "nuovo"): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("../../lib/supabase.server");

    const serviceInterest =
      input.service ||
      input.requestedServizioLabel ||
      input.requestedServizioSlug ||
      input.requestedPacchettoLabel ||
      input.requestedPacchettoSlug ||
      "Contatto generico";

    const isHoneypot = status === "scartato_honeypot";

    const notes = [
      ...(isHoneypot
        ? [
            "SCARTATO DAL HONEYPOT: il campo trappola del form era compilato.",
            "Nessuna email inviata. La riga è conservata per poter distinguere",
            "un bot da un invio legittimo finito nella trappola per errore.",
            "",
          ]
        : []),
      "Lead generato dal form Contatti (sito LS Web Agency).",
      'Origine: form-contatti (mappata su source="altro").',
      ...(input.english ? ["Lingua: EN"] : []),
      "",
      `Nome: ${input.name}`,
      `Email: ${input.email}`,
      `Telefono: ${input.phone || "—"}`,
      `Servizio (form): ${input.service || "—"}`,
      `Servizio richiesto (CTA): ${input.requestedServizioLabel || input.requestedServizioSlug || "—"}`,
      `Pacchetto richiesto (CTA): ${input.requestedPacchettoLabel || input.requestedPacchettoSlug || "—"}`,
      "",
      "Messaggio:",
      input.message,
    ].join("\n");

    const payload = {
      business_name: isHoneypot ? "Invio scartato dal honeypot" : "Richiesta da form contatti",
      contact_name: input.name,
      email: input.email,
      phone: input.phone || null,
      sector: "altro",
      service_interest: serviceInterest,
      status,
      priority: "media",
      source: "altro",
      problem_detected: [] as string[],
      notes,
      estimated_value: 0,
      archived: false,
    };

    const { error } = await supabaseAdmin.from("leads").insert(payload);
    if (error) {
      console.error("[contatti] CRM insert error", { status, message: error.message });
      return false;
    }
    console.log("[contatti] CRM lead salvato", { status });
    return true;
  } catch (e) {
    console.error("[contatti] CRM save eccezione", e instanceof Error ? e.message : String(e));
    return false;
  }
}

/**
 * Invia la email di notifica via Resend. Incapsula preview-guard, controllo env
 * e gestione errori, restituendo un esito strutturato SENZA mai lanciare:
 * così l'invio email non può interrompere il flusso né il salvataggio CRM.
 */
async function sendNotificationEmail(
  input: CrmLeadInput
): Promise<{ emailSent: boolean; errorCode?: string; id?: string | null }> {
  // Preview Vercel: niente invio reale senza consenso esplicito (production invariata)
  if (env("VERCEL_ENV") === "preview" && env("CONTACT_ALLOW_EMAIL_IN_PREVIEW") !== "true") {
    console.warn("[contatti] preview: invio email disabilitato senza CONTACT_ALLOW_EMAIL_IN_PREVIEW");
    return { emailSent: false, errorCode: "PREVIEW_EMAIL_DISABLED" };
  }

  const RESEND_API_KEY = env("RESEND_API_KEY");
  const TO = env("CONTACT_TO_EMAIL") || env("MAIL_TO");
  const FROM = env("CONTACT_FROM_EMAIL") || env("MAIL_FROM");
  const MAIL_SUBJECT_PREFIX = env("MAIL_SUBJECT_PREFIX") || "Nuovo contatto dal sito";

  console.log("[contatti] env richieste (presenza, mai valori segreti)", {
    hasResendKey: Boolean(RESEND_API_KEY),
    hasToEmail: Boolean(TO),
    hasFromEmail: Boolean(FROM),
    hasFromExplicit: Boolean(env("CONTACT_FROM_EMAIL") || env("MAIL_FROM")),
    vercelEnv: env("VERCEL_ENV") ?? "(unset)",
  });

  if (!RESEND_API_KEY || !TO || !FROM) {
    console.error("[contatti] SERVER_MISCONFIGURED missing env:", {
      hasResendKey: Boolean(RESEND_API_KEY),
      hasToEmail: Boolean(TO),
    });
    return { emailSent: false, errorCode: "SERVER_MISCONFIGURED" };
  }

  const resend = new Resend(RESEND_API_KEY);
  const subject = `${MAIL_SUBJECT_PREFIX} — ${input.name}`;
  const textLines = [
    "Nuovo messaggio dal sito",
    "",
    `Nome: ${input.name}`,
    `Email: ${input.email}`,
    `Telefono: ${input.phone || "—"}`,
    `Servizio (form): ${input.service || "—"}`,
  ];
  if (input.requestedServizioSlug || input.requestedServizioLabel) {
    textLines.push(`Servizio richiesto (CTA): ${input.requestedServizioLabel || input.requestedServizioSlug}`);
  } else {
    textLines.push("Servizio richiesto (CTA): —");
  }
  if (input.requestedPacchettoSlug || input.requestedPacchettoLabel) {
    textLines.push(`Pacchetto richiesto (CTA): ${input.requestedPacchettoLabel || input.requestedPacchettoSlug}`);
  } else {
    textLines.push("Pacchetto richiesto (CTA): —");
  }
  textLines.push("", "Messaggio:", input.message);
  const text = textLines.join("\n");

  console.log("[contatti] pre-resend: chiamata provider", {
    subjectLen: subject.length,
    textLen: text.length,
    toDomain: TO.includes("@") ? TO.split("@").pop() : "(n/a)",
  });

  try {
    const { data: sent, error } = await resend.emails.send({
      from: FROM,
      to: [TO],
      replyTo: input.email,
      subject,
      text,
    });
    if (error) {
      console.error("[contatti] Resend error (full serialized)", JSON.stringify(error));
      const errorCode = diagnoseResendError(error);
      console.error("[contatti] Resend risposta errore (oggetto error)", {
        code: errorCode,
        name: (error as any)?.name,
        message: String((error as any)?.message || "").slice(0, 200),
      });
      return { emailSent: false, errorCode };
    }
    console.log("[contatti] Resend ok", { id: sent?.id ?? null });
    return { emailSent: true, id: sent?.id ?? null };
  } catch (err: any) {
    const errorCode = diagnoseResendError(err);
    console.error("[contatti] Resend eccezione", {
      code: errorCode,
      name: err?.name,
      message: String(err?.message || "").slice(0, 200),
    });
    return { emailSent: false, errorCode };
  }
}

export const GET: APIRoute = async () => {
  return json(200, { ok: true, route: "/api/contatti", build: BUILD_FINGERPRINT });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    console.log("[contatti] POST ingresso", {
      contentType: getContentType(request),
      ip: getClientIp(request),
    });

    // 1) Accetta SOLO JSON
    const ct = getContentType(request);
    if (!ct.includes("application/json")) {
      console.warn("[contatti] rifiutato: content-type non JSON");
      return json(415, {
        ok: false,
        error: "UNSUPPORTED_MEDIA_TYPE",
        build: BUILD_FINGERPRINT,
      });
    }

    // 2) Parse JSON robusto
    let data: any;
    try {
      data = await request.json();
    } catch {
      console.warn("[contatti] parse JSON fallito");
      return json(400, { ok: false, error: "INVALID_JSON", build: BUILD_FINGERPRINT });
    }

    console.log("[contatti] payload (riepilogo non sensibile)", payloadSummaryForLog(data));

    // 3) Honeypot anti-spam (campo "ref_note", nascosto nel form)
    //
    // La risposta resta 200 identica a quella di un invio riuscito: un bot non
    // deve capire di essere stato intercettato, altrimenti riprova cambiando
    // strategia. Lo scarto però non sparisce più in un console.warn: viene
    // registrato in `leads` con status 'scartato_honeypot', così è consultabile
    // e un invio legittimo finito nella trappola per errore resta recuperabile.
    //
    // Il salvataggio è best-effort e non altera in alcun modo la risposta.
    const honeypot = typeof data?.ref_note === "string" ? data.ref_note.trim() : "";
    if (honeypot.length > 0) {
      console.warn("[contatti] honeypot attivato, nessun invio");

      const nameRaw = data?.name ?? data?.nome ?? "";
      const messageRaw = data?.message ?? data?.messaggio ?? data?.body ?? "";
      await saveLeadToCrm(
        {
          name: typeof nameRaw === "string" ? nameRaw.trim().slice(0, 200) : "",
          email: typeof data?.email === "string" ? data.email.trim().slice(0, 200) : "",
          phone: typeof data?.phone === "string" ? data.phone.trim().slice(0, 80) : "",
          service: typeof data?.service === "string" ? data.service.trim().slice(0, 400) : "",
          message: typeof messageRaw === "string" ? messageRaw.trim().slice(0, 4000) : "",
          requestedServizioLabel: "",
          requestedServizioSlug: "",
          requestedPacchettoLabel: "",
          requestedPacchettoSlug: "",
        },
        "scartato_honeypot",
      );

      return json(200, { ok: true, emailSent: false, build: BUILD_FINGERPRINT });
    }

    const clientIp = getClientIp(request);
    if (!checkRateLimit(clientIp)) {
      console.warn("[contatti] rate limit superato", { ip: clientIp });
      return json(429, {
        ok: false,
        error: "RATE_LIMIT_EXCEEDED",
        message: "Troppi invii da questo indirizzo. Riprova tra qualche minuto.",
        build: BUILD_FINGERPRINT,
      });
    }

    // 4) Normalizzazione input (supporta sinonimi: name/nome, message/messaggio/body)
    const nameRaw = data?.name ?? data?.nome ?? "";
    const name = typeof nameRaw === "string" ? nameRaw.trim() : "";
    const email = typeof data?.email === "string" ? data.email.trim() : "";
    const messageRaw = data?.message ?? data?.messaggio ?? data?.body ?? "";
    const message = typeof messageRaw === "string" ? messageRaw.trim() : "";
    const privacy = data?.privacy === true;
    const phone = typeof data?.phone === "string" ? data.phone.trim().slice(0, 80) : "";
    const service = typeof data?.service === "string" ? data.service.trim().slice(0, 400) : "";
    const requestedServizioSlug =
      typeof data?.requestedServizioSlug === "string" ? data.requestedServizioSlug.trim().slice(0, 120) : "";
    const requestedPacchettoSlug =
      typeof data?.requestedPacchettoSlug === "string" ? data.requestedPacchettoSlug.trim().slice(0, 120) : "";
    const requestedServizioLabel =
      typeof data?.requestedServizioLabel === "string" ? data.requestedServizioLabel.trim().slice(0, 200) : "";
    const requestedPacchettoLabel =
      typeof data?.requestedPacchettoLabel === "string" ? data.requestedPacchettoLabel.trim().slice(0, 200) : "";

    // 5) Validazione
    const fields: Record<string, string> = {};
    if (name.length < 2) fields.name = "Nome non valido (min 2 caratteri).";
    if (!isEmail(email)) fields.email = "Email non valida.";
    if (message.length < 10) fields.message = "Messaggio troppo corto (min 10 caratteri).";
    if (!privacy) fields.privacy = "È necessario accettare la Privacy Policy.";

    const fieldKeys = Object.keys(fields);
    if (fieldKeys.length > 0) {
      console.warn("[contatti] validazione fallita", { fieldKeys });
      // `fields` serve al form per evidenziare i singoli campi, `message` serve
      // all'utente: senza di esso il client mostrava solo "Richiesta non
      // riuscita." e la persona non sapeva cosa correggere.
      const detail = Object.values(fields).join(" ");
      const message =
        fieldKeys.length === 1
          ? detail
          : `Controlla i dati inseriti. ${detail}`;
      return json(400, {
        ok: false,
        error: "VALIDATION_ERROR",
        message,
        fields,
        build: BUILD_FINGERPRINT,
      });
    }

    // 6) CRM ed email sono INDIPENDENTI: il salvataggio non dipende dall'esito
    //    dell'email, così una richiesta valida non può andare persa.
    const leadInput: CrmLeadInput = {
      name,
      email,
      phone,
      service,
      message,
      requestedServizioLabel,
      requestedServizioSlug,
      requestedPacchettoLabel,
      requestedPacchettoSlug,
      english: data?.locale === "en",
    };

    // 6a) Salvataggio CRM (prima dell'email, non bloccante)
    const leadSaved = await saveLeadToCrm(leadInput);

    // 6b) Invio email via Resend (non blocca né dipende dal salvataggio)
    const emailResult = await sendNotificationEmail(leadInput);
    const emailSent = emailResult.emailSent;

    // 7) Risposta controllata in base agli esiti combinati
    if (leadSaved && emailSent) {
      return json(200, {
        ok: true,
        received: true,
        leadSaved: true,
        emailSent: true,
        provider: "resend",
        id: emailResult.id ?? null,
        build: BUILD_FINGERPRINT,
      });
    }

    if (leadSaved && !emailSent) {
      // Richiesta registrata nel CRM ma notifica email non partita: NON persa.
      console.warn("[contatti] lead salvato ma email NON inviata", {
        emailError: emailResult.errorCode ?? "UNKNOWN",
      });
      return json(200, {
        ok: true,
        received: true,
        leadSaved: true,
        emailSent: false,
        emailError: emailResult.errorCode ?? "EMAIL_NOT_SENT",
        message:
          "Richiesta ricevuta e registrata correttamente. La notifica email non è stata inviata, ma la tua richiesta è stata salvata e verrai ricontattato.",
        build: BUILD_FINGERPRINT,
      });
    }

    if (!leadSaved && emailSent) {
      // Email inviata ma salvataggio CRM fallito: successo controllato.
      console.warn("[contatti] email inviata ma lead NON salvato nel CRM");
      return json(200, {
        ok: true,
        received: true,
        leadSaved: false,
        emailSent: true,
        provider: "resend",
        id: emailResult.id ?? null,
        build: BUILD_FINGERPRINT,
      });
    }

    // Entrambi falliti: richiesta né salvata né notificata → errore reale.
    console.error("[contatti] FALLIMENTO totale: CRM ed email entrambi falliti", {
      emailError: emailResult.errorCode ?? "UNKNOWN",
    });
    return json(500, {
      ok: false,
      received: false,
      leadSaved: false,
      emailSent: false,
      error: "DELIVERY_FAILED",
      emailError: emailResult.errorCode ?? "EMAIL_NOT_SENT",
      message: GENERIC_BACKEND_MESSAGE,
      build: BUILD_FINGERPRINT,
    });
  } catch (unexpected: unknown) {
    const msg =
      unexpected instanceof Error ? unexpected.message : String(unexpected);
    console.error("[contatti] POST errore non gestito", {
      message: msg.slice(0, 300),
    });
    return json(500, {
      ok: false,
      error: "INTERNAL_ERROR",
      message: GENERIC_BACKEND_MESSAGE,
      build: BUILD_FINGERPRINT,
    });
  }
};
