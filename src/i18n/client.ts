/*
 * Traduzione dei testi mostrati dal browser (isole React e script di pagina).
 *
 * Come nelle pagine, l'italiano resta nel sorgente ed è la chiave. Il dizionario arriva
 * dal server solo sulle pagine inglesi (isole: prop `dict`; script: JSON #i18n-client),
 * quindi le pagine italiane non scaricano nulla in più.
 */
export type ClientDict = Record<string, string>;
type Translate = <T extends string | null | undefined>(text: T) => T;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Le chiavi con {} valgono per testi composti: «Priorità {}» → «Priority {}». */
export const patternsOf = (dict: ClientDict) =>
  Object.entries(dict)
    .filter(([key]) => key.includes('{}'))
    .map(([key, value]) => [new RegExp(`^${key.split('{}').map(escapeRe).join('([\\s\\S]+?)')}$`), value] as const);

export function translator(dict?: ClientDict | null): Translate {
  if (!dict) return (text) => text;
  const patterns = patternsOf(dict);
  const t: Translate = (text) => {
    if (!text) return text;
    if (Object.hasOwn(dict, text)) return dict[text] as typeof text;
    for (const [re, value] of patterns) {
      const parts = text.match(re)?.slice(1);
      if (parts) return value.replace(/\{\}/g, () => t(parts.shift()) ?? '') as typeof text;
    }
    return text;
  };
  return t;
}

let source: string | null = null;
let current: Translate = translator();

/** Testo per gli script di pagina: rilegge il dizionario quando ClientRouter cambia pagina. */
export const tc: Translate = (text) => {
  const next = document.getElementById('i18n-client')?.textContent ?? null;
  if (next !== source) {
    source = next;
    current = translator(next ? (JSON.parse(next) as ClientDict) : null);
  }
  return current(text);
};
