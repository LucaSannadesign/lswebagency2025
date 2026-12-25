import type { Locale } from './config';
import { patternsOf } from './client';
import { localeFromPath, localizeHref } from './routes';

/*
 * Traduzione dei testi di pagine e componenti.
 *
 * L'italiano resta scritto nel sorgente ed è la chiave; l'inglese sta in
 * src/i18n/en/<percorso del file>.json. I testi usati da più file (dati condivisi,
 * catalogo servizi) stanno in src/i18n/en/shared/*.json.
 * Le chiavi con {} valgono per testi composti: «Pagina {} di {}» → «Page {} of {}».
 * Una chiave senza traduzione resta in italiano e in sviluppo compare in console.
 */
type Dict = Record<string, string>;
const files = import.meta.glob<Dict>('./en/**/*.json', { eager: true, import: 'default' });
const shared: Dict = Object.assign(
  {},
  ...Object.entries(files)
    .filter(([path]) => path.startsWith('./en/shared/'))
    .map(([, dict]) => dict)
);

const ORIGIN = /^https:\/\/(www\.)?lswebagency\.com(?=\/|$)/;
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

const sharedPatterns = patternsOf(shared);
const reported = new Set<string>();
const translated = new Set(Object.values(files).flatMap((dict) => Object.values(dict)));

/** «1.000–2.000 €» → «€1,000–€2,000». */
const PRICE = /^\d[\d.]*(\s?[–-]\s?\d[\d.]*)?\s?€$/;
const enPrice = (s: string) => s.replace(/\s?€$/, '').replace(/\d[\d.]*/g, (n) => '€' + n.replace(/\./g, ','));

/** Dizionario da passare a un'isola React o agli script di pagina; assente in italiano. */
export const clientDict = (name: string, locale: Locale): Dict | undefined =>
  locale === 'it' ? undefined : files[`./en/client/${name}.json`];

export function useT(url: URL, file: string) {
  const locale: Locale = localeFromPath(url.pathname);
  const own = files[`./en/${file}.json`] ?? {};
  const patterns = locale === 'it' ? [] : [...patternsOf(own), ...sharedPatterns];

  /** Un link interno italiano, relativo o assoluto, nella lingua della pagina. */
  const h = <T extends string | undefined>(href: T): T => {
    if (locale === 'it' || !href) return href;
    const site = href.match(ORIGIN)?.[0];
    if (site) {
      const path = href.slice(site.length);
      // «…com/#organization» identifica l'attività nei dati strutturati: è lo stesso in tutte le lingue.
      return (path.startsWith('/#') ? href : site + localizeHref(path || '/', locale)) as T;
    }
    return localizeHref(href, locale) as T;
  };

  /** Un testo. */
  const t = <T extends string | undefined | null>(text: T): T => {
    if (locale === 'it' || !text) return text;
    const key = squash(text);
    const hit = own[key] ?? shared[key];
    if (hit !== undefined) return hit as T;
    if (PRICE.test(key)) return enPrice(key) as T;
    if (/^(\/|https?:)/.test(key)) return h(text as string) as T;
    for (const [re, value] of patterns) {
      const m = key.match(re);
      if (m) return value.replace(/\{\}/g, () => t(m.splice(1, 1)[0]) ?? '') as T;
    }
    if (import.meta.env.DEV && /\p{L}{2}/u.test(key) && !translated.has(key) && !/\bdark:/.test(key) && !reported.has(file + key)) {
      reported.add(file + key);
      console.warn('[i18n]', JSON.stringify([file, key]));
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
