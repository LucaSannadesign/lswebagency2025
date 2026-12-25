import type { Locale } from './config';
import { localeFromPath, localizeHref } from './routes';

/*
 * Traduzione dei testi di pagine e componenti.
 *
 * L'italiano resta scritto nel sorgente ed è la chiave; l'inglese sta in
 * src/i18n/en/<percorso del file>.json. I testi usati da più file (dati condivisi,
 * catalogo servizi) stanno in src/i18n/en/shared/*.json.
 * Una chiave senza traduzione resta in italiano: scripts/i18n-check.mjs la segnala.
 */
type Dict = Record<string, string>;
const files = import.meta.glob<Dict>('./en/**/*.json', { eager: true, import: 'default' });
const shared: Dict = Object.assign(
  {},
  ...Object.entries(files)
    .filter(([path]) => path.startsWith('./en/shared/'))
    .map(([, dict]) => dict)
);

const SITE = 'https://www.lswebagency.com';
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

/** Testi senza traduzione, raccolti solo in sviluppo da scripts/i18n-check.mjs. */
const missing = ((globalThis as { __i18nMissing?: Map<string, Set<string>> }).__i18nMissing ??= new Map());

export function useT(url: URL, file: string) {
  const locale: Locale = localeFromPath(url.pathname);
  const own = files[`./en/${file}.json`] ?? {};

  /** Un link interno italiano, relativo o assoluto, nella lingua della pagina. */
  const h = <T extends string | undefined>(href: T): T => {
    if (locale === 'it' || !href) return href;
    if (href.startsWith(SITE)) return (SITE + localizeHref(href.slice(SITE.length) || '/', locale)) as T;
    return localizeHref(href, locale) as T;
  };

  /** Un testo. */
  const t = <T extends string | undefined | null>(text: T): T => {
    if (locale === 'it' || !text) return text;
    const key = squash(text);
    const hit = own[key] ?? shared[key];
    if (hit !== undefined) return hit as T;
    if (/^(\/|https?:)/.test(key)) return h(text as string) as T;
    if (import.meta.env.DEV && /\p{L}{2}/u.test(key)) {
      if (!missing.has(file)) missing.set(file, new Set());
      missing.get(file)!.add(key);
    }
    return text;
  };

  /** Dati: traduce i testi e i link contenuti in array e oggetti, senza modificare l'originale. */
  const tr = <T>(value: T): T => {
    if (locale === 'it' || value === null || value === undefined) return value;
    if (typeof value === 'string') return t(value) as T;
    if (Array.isArray(value)) return value.map(tr) as T;
    if (typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
      if ('src' in value && 'format' in value) return value; // immagine importata
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, tr(v)])) as T;
    }
    return value;
  };

  return { locale, t, h, tr };
}
