/*
 * Lingue del sito. Italiano senza prefisso (URL storici invariati), inglese sotto /en.
 * Per aggiungere una lingua: qui, in `i18n` di astro.config.ts, nei dizionari (ui.ts)
 * e nella mappa delle route (routes.ts).
 *
 * Questi file non usano alias `@/` e importano con estensione: così i test li
 * caricano direttamente con Node.
 */
export const LOCALES = ['it', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'it';

/** Codici per Open Graph e per Intl (date, numeri). */
export const OG_LOCALE: Record<Locale, string> = { it: 'it_IT', en: 'en_GB' };
export const INTL_LOCALE: Record<Locale, string> = { it: 'it-IT', en: 'en-GB' };

/**
 * Interruttore di pubblicazione della versione inglese.
 *
 * false: le pagine /en sono noindex, fuori da sitemap e hreflang, con visibilità del selettore gestita separatamente.
 * true:  attiva tutto insieme. Si cambia solo con l'approvazione di Luca.
 */
export const EN_PUBLISHED: boolean = false;

export const EN_SWITCHER_VISIBLE: boolean = true;
