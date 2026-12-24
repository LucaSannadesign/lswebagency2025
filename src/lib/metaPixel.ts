// Meta Pixel di LS Web Agency: nessuna richiesta a Meta senza consenso Marketing.
// Agli eventi si passa solo eventID, un codice casuale: i dati dei moduli restano sul sito.

export const META_PIXEL_ID = "1150207104460798";
const CONSENT_KEY = "ls_cookie_consent_v1";
// Versione del consenso da cui il banner nomina Meta: le scelte salvate prima
// riguardavano il solo Google Ads. Deve coincidere con quella di CookieBanner.
export const META_CONSENT_VERSION = 2;

type Fbq = {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[][];
  push: Fbq;
  loaded: boolean;
  version: string;
  disablePushState: boolean;
  allowDuplicatePageViews: boolean;
};
type PixelWindow = Window & { fbq?: Fbq; _fbq?: Fbq; __lsMetaPixel?: boolean };

// Una PageView per pagina: si azzera solo quando ClientRouter cambia pagina.
let pageViewSent = false;

const pixelWindow = () => window as PixelWindow;

function hasConsent(): boolean {
  try {
    const consent = JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
    return consent?.marketing === true && consent.v === META_CONSENT_VERSION;
  } catch {
    return false;
  }
}

// Il Pixel trasmette URL e referrer. I moduli senza JavaScript ripiegano su GET:
// se l'indirizzo contiene dati personali non si invia nulla.
function carriesPersonalData(address: string): boolean {
  if (!address) return false;
  try {
    const url = new URL(address);
    if (/@|%40/i.test(url.search + url.hash)) return true;
    return [...url.searchParams.keys()].some((key) =>
      /^(name|nome|email|mail|phone|telefono|tel|message|messaggio|contactname)$/i.test(
        key,
      ),
    );
  } catch {
    return true;
  }
}

function canSend(): boolean {
  return (
    hasConsent() &&
    !carriesPersonalData(window.location.href) &&
    !carriesPersonalData(document.referrer)
  );
}

function loadPixel(): Fbq {
  const target = pixelWindow();
  if (target.fbq) return target.fbq;

  const fbq = ((...args: unknown[]) => {
    if (fbq.callMethod) fbq.callMethod(...args);
    else fbq.queue.push(args);
  }) as Fbq;
  fbq.queue = [];
  fbq.push = fbq;
  fbq.loaded = true;
  fbq.version = "2.0";
  // Le PageView le registra solo questo modulo: niente doppioni da history.pushState.
  fbq.disablePushState = true;
  fbq.allowDuplicatePageViews = true;
  target.fbq = target._fbq = fbq;

  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);

  // Disattiva la raccolta automatica di clic e metadati di pagina e moduli.
  fbq("set", "autoConfig", false, META_PIXEL_ID);
  fbq("init", META_PIXEL_ID);
  return fbq;
}

function syncMetaPixel(): void {
  try {
    if (!hasConsent()) {
      pixelWindow().fbq?.("consent", "revoke");
      return;
    }
    if (!canSend()) return;
    const fbq = loadPixel();
    fbq("consent", "grant");
    if (pageViewSent) return;
    pageViewSent = true;
    fbq("track", "PageView");
  } catch {
    // Il tracciamento non deve mai rompere la pagina.
  }
}

/** Avviato da MetaPixel.astro, che non viene reso sui deployment Preview. */
export function initMetaPixel(): void {
  const target = pixelWindow();
  if (target.__lsMetaPixel) return;
  target.__lsMetaPixel = true;
  window.addEventListener("ls:cookieconsent", syncMetaPixel);
  // Consenso modificato in un'altra scheda.
  window.addEventListener("storage", (event) => {
    if (event.key === CONSENT_KEY || event.key === null) syncMetaPixel();
  });
  document.addEventListener("astro:after-swap", () => {
    pageViewSent = false;
  });
  document.addEventListener("astro:page-load", syncMetaPixel);
  syncMetaPixel();
}

/** Evento standard Lead: solo dopo il salvataggio nel CRM, con il transaction_id di ls_lead_submit. */
export function trackMetaLead(transactionId: string): void {
  try {
    if (
      typeof window === "undefined" ||
      !pixelWindow().__lsMetaPixel ||
      !canSend()
    )
      return;
    const fbq = loadPixel();
    fbq("consent", "grant");
    fbq("track", "Lead", {}, { eventID: transactionId });
  } catch {
    // Un errore di tracciamento non trasforma un lead ricevuto in un errore del modulo.
  }
}
