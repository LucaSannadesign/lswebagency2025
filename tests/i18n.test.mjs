import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { DEFAULT_LOCALE, EN_PUBLISHED, LOCALES } from '../src/i18n/config.ts';
import {
  ROUTES,
  alternatesFor,
  equivalentPath,
  isIndexable,
  localeFromPath,
  localizeHref,
} from '../src/i18n/routes.ts';
import { NAV_EN, getUi } from '../src/i18n/ui.ts';

const read = (path) => readFileSync(path, 'utf8');
const pageFile = (path) => [`src/pages${path}.astro`, `src/pages${path}/index.astro`].find((f) => existsSync(f));

test('astro.config dichiara le stesse lingue e nessun prefisso per l’italiano', () => {
  const config = read('astro.config.ts');
  assert.match(config, new RegExp(`locales: \\['${LOCALES.join("', '")}'\\]`));
  assert.match(config, new RegExp(`defaultLocale: '${DEFAULT_LOCALE}'`));
  assert.match(config, /prefixDefaultLocale: false/);
  assert.doesNotMatch(config, /fallback:/);
});

test('mappa route: URL unici, italiano senza prefisso, inglese sotto /en', () => {
  for (const key of ['it', 'en']) {
    const all = ROUTES.map((r) => r[key]);
    assert.equal(new Set(all).size, all.length, `URL ${key} duplicati`);
  }
  for (const r of ROUTES) {
    assert.equal(localeFromPath(r.it), 'it', r.it);
    assert.equal(localeFromPath(r.en), 'en', r.en);
    assert.match(r.en, /^\/en(\/[a-z0-9-]+)*$/, r.en);
  }
});

test('ogni pagina inglese pronta esiste e ogni pagina inglese esistente è nella mappa', () => {
  const ready = ROUTES.filter((r) => r.ready).map((r) => r.en);
  const files = readdirSync('src/pages/en', { recursive: true })
    .filter((f) => f.endsWith('.astro') && !f.includes('['))
    .map((f) => ('/en/' + f.replace(/\.astro$/, '')).replace(/\/index$/, ''));
  // Blog, portfolio e città nascono da route dinamiche: li verifica il test sulle raccolte.
  for (const path of ready.filter((p) => !/^\/en\/(blog$|(blog|work|local)\/.)/.test(p))) {
    assert.ok(pageFile(path), `manca la pagina per ${path}`);
  }
  for (const path of files) assert.ok(ready.includes(path), `${path} non è "ready" in routes.ts`);
});

test('localizeHref: conserva query e ancora, non porta mai a pagine mancanti', () => {
  assert.equal(localizeHref('/grazie?x=1#y', 'en'), '/en/thank-you?x=1#y');
  assert.equal(localizeHref('/grazie', 'it'), '/grazie');
  assert.equal(localizeHref('https://example.com/grazie', 'en'), 'https://example.com/grazie');
  assert.equal(localizeHref('//example.com', 'en'), '//example.com');
  for (const r of ROUTES) assert.equal(localizeHref(r.it, 'en'), r.ready ? r.en : r.it);
});

test('selettore: pagina equivalente in entrambe le direzioni', () => {
  assert.equal(equivalentPath('/grazie/', 'en'), '/en/thank-you');
  assert.equal(equivalentPath('/en/thank-you', 'it'), '/grazie');
  assert.equal(equivalentPath('/grazie', 'it'), '/grazie');
  const homeReady = ROUTES.find((r) => r.it === '/').ready;
  assert.equal(equivalentPath('/pagina-inesistente', 'en'), homeReady ? '/en' : undefined);
});

test('hreflang: reciproci, solo per pagine pubblicate e indicizzabili', () => {
  for (const r of ROUTES) {
    const it = alternatesFor(r.it, true);
    assert.deepEqual(it, alternatesFor(r.en, true), r.it);
    assert.equal(it.length, r.ready && !r.noindex ? 3 : 0, r.it);
    assert.deepEqual(alternatesFor(r.it, false), []);
  }
});

test('prima della pubblicazione l’inglese è noindex e l’italiano non cambia', () => {
  for (const r of ROUTES) {
    assert.equal(isIndexable(r.it, false), true);
    assert.equal(isIndexable(r.en, false), false);
    assert.equal(isIndexable(r.en, true), !r.noindex);
  }
  // Interruttore: passare a true è una decisione di pubblicazione, da approvare.
  assert.equal(EN_PUBLISHED, false);
});

test('ogni voce di header e footer ha un testo inglese', () => {
  const footer = read('src/components/c3/C3Footer.astro').split('const SOCIAL')[0];
  const nav = read('src/navigation.ts').split('export const footerData')[0];
  const hrefs = [...(nav + footer).matchAll(/href:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.ok(hrefs.length > 15);
  for (const href of hrefs) assert.ok(NAV_EN[href]?.text, `manca la traduzione di ${href}`);
});

test('dizionario condiviso: stesse chiavi e nessun testo inglese vuoto', () => {
  const walk = (a, b, path = '') => {
    assert.deepEqual(Object.keys(a).sort(), Object.keys(b).sort(), path);
    for (const key of Object.keys(a)) {
      if (typeof a[key] === 'object') walk(a[key], b[key], `${path}.${key}`);
      else assert.ok(b[key].trim(), `${path}.${key} vuoto`);
    }
  };
  walk(getUi('it'), getUi('en'));
});

const slugs = (dir) =>
  readdirSync(dir)
    .filter((f) => /\.mdx?$/.test(f))
    .map((f) => [f, read(`${dir}/${f}`).match(/^slug:\s*['"]?([^'"\n]+?)['"]?\s*$/m)?.[1] ?? f.replace(/\.mdx?$/, '')]);

test('articoli e progetti: ogni originale ha la sua versione inglese, con lo slug della mappa', () => {
  for (const [dir, base] of [
    ['post', '/en/blog/'],
    ['portfolio', '/en/work/'],
  ]) {
    const en = slugs(`src/content/data/${dir}-en`).map(([, slug]) => base + slug);
    const expected = ROUTES.filter((r) => r.en.startsWith(base)).map((r) => r.en);
    assert.deepEqual(en.sort(), expected.sort());
    assert.equal(en.length, slugs(`src/content/data/${dir}`).length, dir);
  }
});

test('ogni testo passato a t() nelle pagine e nei componenti ha una traduzione inglese', () => {
  const load = (file) => (existsSync(file) ? JSON.parse(read(file)) : {});
  const shared = Object.assign({}, ...readdirSync('src/i18n/en/shared').map((f) => load(`src/i18n/en/shared/${f}`)));
  const missing = [];
  for (const root of ['src/pages', 'src/components']) {
    for (const f of readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.astro') && !f.startsWith('en/'))) {
      const source = read(`${root}/${f}`);
      const name = source.match(/useT\(Astro\.url, '([^']+)'\)/)?.[1];
      if (!name) continue;
      const own = load(`src/i18n/en/${name}.json`);
      for (const [, single, double] of source.matchAll(/\bt\((?:'((?:[^'\\\n]|\\.)+)'|"((?:[^"\\\n]|\\.)+)")\)/g)) {
        const key = (single ?? double).replace(/\\(.)/g, '$1').replace(/\s+/g, ' ').trim();
        if (!(key in own) && !(key in shared) && /\p{L}{2}/u.test(key)) missing.push(`${name}: ${key}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test("testi che sfuggono a t(): prezzi scritti a mano e valori predefiniti delle proprietà", () => {
  const found = [];
  for (const root of ["src/pages", "src/components"]) {
    for (const f of readdirSync(root, { recursive: true }).filter(
      (f) => f.endsWith(".astro") && !f.startsWith("en/"),
    )) {
      // Gli elenchi passati a tr() sono già tradotti per intero.
      const source = read(`${root}/${f}`).replace(
        /\btr\(\[[\s\S]*?\n\]\)/g,
        "",
      );
      if (!/useT\(Astro\.url, /.test(source)) continue;
      // Prezzo come testo di un elemento, o in un campo/costante mostrati così come sono.
      const raw = [
        ...source.matchAll(/>\s*((?:da )?\d[\d.]*\s?€)\s*</g),
        ...source.matchAll(/\bprice: '([^']*€[^']*)'/g),
        ...source.matchAll(/\bPRICE\w* = '([^']*€[^']*)'/g),
      ];
      // Testo italiano come valore predefinito: chi non passa la proprietà lo mostrerebbe anche in inglese.
      const props = source.match(/const \{([^}]*)\} = Astro\.props/)?.[1] ?? "";
      raw.push(
        ...props.matchAll(
          /\b(?:title|kicker|lead|label|text|heading|subtitle|description)\s*=\s*['"]([^'"]*\p{L}{2}[^'"]*)['"]/gu,
        ),
      );
      for (const [, text] of raw)
        if (text !== "Blog") found.push(`${f}: ${text}`);
    }
  }
  assert.deepEqual(found, []);
});

test("«Base» è un pacchetto, tranne nella pagina Chi siamo dove indica la sede", () => {
  assert.equal(
    JSON.parse(read("src/i18n/en/shared/common.json")).Base,
    "Basic",
  );
  assert.equal(
    JSON.parse(read("src/i18n/en/pages/chi-siamo.json")).Base,
    "Based in",
  );
});

test('telefono nella pagina Contact inglese con prefisso internazionale', () => {
  assert.match(read('src/pages/contatti.astro'), /phoneHuman: t\('340 322 3494'\)/);
  assert.equal(JSON.parse(read('src/i18n/en/pages/contatti.json'))['340 322 3494'], '+39 340 322 3494');
});
