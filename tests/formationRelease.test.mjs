// LSWA-ACADEMY-013 — release wiring of /formazione: one notice version for page,
// API and privacy text; discoverable in navigation, footer and sitemaps; noindex
// kept for previews. Static checks on source, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FORMATION_NOTICE_VERSION } from '../src/lib/formationNotice.mjs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('notice version: one constant shared by form, API and privacy page', () => {
  assert.match(FORMATION_NOTICE_VERSION, /^[a-z0-9-]{1,100}$/);
  for (const f of ['src/pages/formazione.astro', 'src/pages/api/formazione/interesse.ts', 'src/pages/privacy.astro']) {
    assert.match(read(f), /import \{ FORMATION_NOTICE_VERSION \} from '[^']*formationNotice\.mjs'/, f);
  }
  assert.doesNotMatch(read('src/pages/api/formazione/interesse.ts'), /env\.FORMATION_NOTICE_VERSION/);
});

test('privacy page has the training section the form links to', () => {
  const privacy = read('src/pages/privacy.astro');
  assert.match(privacy, /id="formazione"/);
  assert.match(privacy, /90 giorni/);
  assert.match(privacy, /24 ore/);
  assert.match(privacy, /Nessun marketing/);
  assert.match(read('src/pages/formazione.astro'), /href="\/privacy#formazione"/);
});

test('discoverable: header, footer, XML sitemap and HTML sitemap', () => {
  assert.equal((read('src/navigation.ts').match(/href: '\/formazione'/g) ?? []).length, 2);
  assert.match(read('src/components/c3/C3Footer.astro'), /href: '\/formazione'/);
  assert.match(read('src/pages/sitemap.xml.ts'), /'\/formazione'/);
  assert.match(read('src/pages/mappa-del-sito.astro'), /url: '\/formazione'/);
});

test('robots: indexable only outside previews; canonical fixed', () => {
  const page = read('src/pages/formazione.astro');
  assert.match(page, /robots: demoMode \? \{ index: false, follow: false \} : \{ index: true, follow: true \}/);
  assert.match(page, /canonical: '\/formazione'/);
  assert.match(read('vercel.json'), /"source": "\/formazione\/\(\.\*\)\\\\\.pdf"[\s\S]*?"noindex, nofollow"/);
});
