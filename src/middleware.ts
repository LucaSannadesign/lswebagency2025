import { defineMiddleware } from 'astro:middleware';

const REDIRECTS: Record<string, string> = {
  // Voucher (pagine rimosse)
  '/servizi/voucher-digitali-sassari-2025': '/servizi',
  '/servizi/voucher-digitali-sardegna-2025': '/servizi',

  // Copertura eventuali varianti vecchie
  '/servizi/voucher-digitali-sassari': '/servizi',
  '/servizi/voucher-digitali-sardegna': '/servizi',
};

/**
 * Endpoint pubblici che scrivono nel CRM: tutti passano dalla stessa guardia
 * (origine, Fetch Metadata, user-agent). `/api/richieste-dirette` riceve un
 * form HTML nativo (urlencoded, nessun preflight CORS): senza questa guardia
 * qualunque sito terzo o script potrebbe inserire lead.
 */
const GUARDED_POST_PATHS = new Set(['/api/contatti', '/api/richieste-dirette']);
const MAX_BODY_BYTES = 24 * 1024;

/**
 * Indirizzo alternativo mostrato all'utente quando la guardia blocca l'invio:
 * una richiesta legittima rifiutata dai controlli deve comunque avere una via
 * di contatto, altrimenti il lead viene perso senza che nessuno lo sappia.
 */
const FALLBACK_CONTACT_EMAIL = 'info@lswebagency.com';

const REJECTED_MESSAGE =
  `Non siamo riusciti a inviare il modulo da questo browser. ` +
  `Scrivici direttamente a ${FALLBACK_CONTACT_EMAIL}: leggiamo tutte le richieste e ti rispondiamo.`;

const TOO_LARGE_MESSAGE =
  `Il messaggio è troppo lungo per essere inviato dal modulo. ` +
  `Accorcialo oppure inviacelo per email a ${FALLBACK_CONTACT_EMAIL}.`;

const ALLOWED_PRODUCTION_HOSTS = new Set([
  'lswebagency.com',
  'www.lswebagency.com',
]);

const SUSPICIOUS_UA = [
  'curl',
  'wget',
  'python-requests',
  'python/',
  'scrapy',
  'go-http-client',
  'libwww-perl',
  'httpclient',
  'headlesschrome',
];

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;

  try {
    const originUrl = new URL(origin);
    const requestHost = new URL(request.url).hostname;

    if (originUrl.protocol !== 'https:' && requestHost !== 'localhost') return false;
    if (originUrl.hostname === requestHost) return true;
    if (ALLOWED_PRODUCTION_HOSTS.has(originUrl.hostname)) return true;

    // Consente esclusivamente i Preview Deployment Vercel del progetto.
    return originUrl.hostname.endsWith('-lucasannadesigns-projects.vercel.app');
  } catch {
    return false;
  }
}

function hasValidFetchMetadata(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (!site) return true; // Compatibilità con browser che non inviano Fetch Metadata.
  return site === 'same-origin' || site === 'same-site';
}

function hasSuspiciousUserAgent(request: Request): boolean {
  const ua = (request.headers.get('user-agent') || '').toLowerCase();
  if (!ua) return true;
  return SUSPICIOUS_UA.some((needle) => ua.includes(needle));
}

export const onRequest = defineMiddleware((context, next) => {
  const pathname = context.url.pathname;

  // Normalizza eventuale trailing slash.
  const normalized = pathname.replace(/\/+$/, '') || '/';

  const destination = REDIRECTS[pathname] ?? REDIRECTS[normalized];
  if (destination) {
    return context.redirect(destination, 301);
  }

  const { request, url } = context;

  if (!GUARDED_POST_PATHS.has(url.pathname) || request.method !== 'POST') {
    return next();
  }

  const contentLength = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    console.warn('[contact-guard] payload troppo grande', { contentLength });
    return json(413, {
      ok: false,
      error: 'PAYLOAD_TOO_LARGE',
      message: TOO_LARGE_MESSAGE,
      contactEmail: FALLBACK_CONTACT_EMAIL,
    });
  }

  if (!isAllowedOrigin(request)) {
    console.warn('[contact-guard] origin rifiutata', {
      origin: request.headers.get('origin') || '(missing)',
    });
    return json(403, {
      ok: false,
      error: 'REQUEST_REJECTED',
      message: REJECTED_MESSAGE,
      contactEmail: FALLBACK_CONTACT_EMAIL,
    });
  }

  if (!hasValidFetchMetadata(request)) {
    console.warn('[contact-guard] fetch metadata rifiutata', {
      site: request.headers.get('sec-fetch-site') || '(missing)',
    });
    return json(403, {
      ok: false,
      error: 'REQUEST_REJECTED',
      message: REJECTED_MESSAGE,
      contactEmail: FALLBACK_CONTACT_EMAIL,
    });
  }

  if (hasSuspiciousUserAgent(request)) {
    console.warn('[contact-guard] user-agent rifiutato');
    return json(403, {
      ok: false,
      error: 'REQUEST_REJECTED',
      message: REJECTED_MESSAGE,
      contactEmail: FALLBACK_CONTACT_EMAIL,
    });
  }

  return next();
});
