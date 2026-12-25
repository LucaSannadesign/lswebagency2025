import { SERVICES } from '../config/services.ts';

const FORM_IDS = ['contatti', 'assistenza', 'home', 'form_component', 'mini_analisi'] as const;
type LeadFormId = (typeof FORM_IDS)[number];

// Solo valori predefiniti: nessuna slugificazione di input arbitrari, query o PII.
// Gli alias del catalogo confluiscono nel primo slug CTA (quello dei form).
const serviceSlugs = new Map<string, string>([
  ['non-specificato', 'non-specificato'],
  ['Ho già un sito da migliorare', 'sito-web'],
  ['Devo creare un sito da zero', 'sito-web'],
  ['Voglio più visibilità locale', 'seo-locale'],
  ['Vorrei un audit o una valutazione iniziale', 'audit-rapido'],
  ['Altro', 'altro'],
  ...['altro', 'ux-ai', 'ai-automazioni', 'ai-blog-engine', 'checklist-ux-sito', 'mini-valutazione-ux'].map(
    (slug): [string, string] => [slug, slug]
  ),
]);
for (const service of Object.values(SERVICES)) {
  const slug = service.ctaSlugs[0] ?? service.key;
  for (const value of [service.key, service.name, ...service.ctaSlugs]) {
    serviceSlugs.set(value, slug);
  }
}

export function leadServiceSlug(value: unknown): string {
  return typeof value === 'string' ? serviceSlugs.get(value) ?? 'non-specificato' : 'non-specificato';
}

// Una istanza per tentativo effettivo di invio, non per pagina o sessione:
// una nuova richiesta riuscita deve poter generare una nuova conversione.
// Il flag resta privato al singolo handler e non memorizza alcun dato utente.
export function createLeadTracker() {
  let tracked = false;

  // Restituisce il transaction_id solo quando ls_lead_submit è stato emesso.
  return function trackLead(formId: LeadFormId, service: unknown): string | undefined {
    if (tracked || typeof window === 'undefined' || !FORM_IDS.includes(formId)) return;

    try {
      const target = window as Window & { dataLayer?: unknown[] };
      const transactionId = window.crypto.randomUUID();
      target.dataLayer ??= [];
      // Marca prima della push: anche un callback GTM reentrante o un errore
      // dopo la push non deve duplicare l'evento. Il tracking è best effort.
      tracked = true;
      target.dataLayer.push({
        event: 'ls_lead_submit',
        form_id: formId,
        lead_service: leadServiceSlug(service),
        transaction_id: transactionId,
      });
      return transactionId;
    } catch {
      // Analytics non deve trasformare un lead ricevuto in un errore del form.
    }
  };
}
