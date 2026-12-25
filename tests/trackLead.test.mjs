import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { transformSync } from 'esbuild';
import { createLeadTracker, leadServiceSlug } from '../src/lib/trackLead.ts';

const PII = 'Nome Test qa@example.com +390123456789 messaggio privato';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertEvent(event, formId, service) {
  assert.deepEqual(Object.keys(event).sort(), ['event', 'form_id', 'lead_service', 'transaction_id']);
  assert.equal(event.event, 'ls_lead_submit');
  assert.equal(event.form_id, formId);
  assert.equal(event.lead_service, service);
  assert.match(event.transaction_id, UUID);
  assert.ok(!JSON.stringify(event).includes(PII));
}

test('helper: schema fisso, allowlist, UUID e dedup per tentativo (non per sessione)', (t) => {
  globalThis.window = { crypto: { randomUUID } };
  t.after(() => delete globalThis.window);
  const trackLead = createLeadTracker();
  trackLead('home', PII);
  trackLead('home', 'sito-web');
  assert.equal(window.dataLayer.length, 1);
  assertEvent(window.dataLayer[0], 'home', 'non-specificato');
  createLeadTracker()('home', 'Ho già un sito da migliorare');
  assert.equal(window.dataLayer.length, 2);
  assertEvent(window.dataLayer[1], 'home', 'sito-web');
  assert.notEqual(window.dataLayer[0].transaction_id, window.dataLayer[1].transaction_id);
  for (const value of ['constructor', '__proto__', 'nome-cognome', PII, null, {}, 'https://x.test']) {
    assert.equal(leadServiceSlug(value), 'non-specificato');
  }
  assert.equal(leadServiceSlug('assistenza'), 'manutenzione');
  assert.equal(leadServiceSlug('Sito web strategico'), 'sito-web');
  createLeadTracker()(PII, 'sito-web');
  assert.equal(window.dataLayer.length, 2);
});

test('helper: SSR e tracking indisponibile non bloccano il form; push reentrante non duplica', (t) => {
  assert.doesNotThrow(() => createLeadTracker()('home', 'altro'));
  globalThis.window = { crypto: { randomUUID }, dataLayer: [] };
  t.after(() => delete globalThis.window);
  const trackLead = createLeadTracker();
  let calls = 0;
  window.dataLayer.push = () => {
    calls++;
    trackLead('home', 'altro');
    throw new Error('simulated GTM failure');
  };
  assert.doesNotThrow(() => trackLead('home', 'altro'));
  trackLead('home', 'altro');
  assert.equal(calls, 1);
  window.crypto = {};
  assert.doesNotThrow(() => createLeadTracker()('home', 'altro'));
});

// Esegue gli script reali (transpilati, non una replica delle condizioni) in un
// DOM minimale e con fetch/redirect fittizi. Nessun servizio esterno chiamato.
class FakeElement {
  classList = { add() {}, remove() {}, toggle() {}, contains() { return false; } };
  addEventListener() {}
  scrollIntoView() {}
}
class FakeForm extends FakeElement {
  dataset = {};
  listeners = [];
  constructor(values, serviceSlug) { super(); this.values = values; this.serviceSlug = serviceSlug; }
  addEventListener(name, fn) { if (name === 'submit') this.listeners.push(fn); }
  querySelector(selector) {
    if (selector === 'input[name="service"]:checked' && this.serviceSlug) return { dataset: { serviceSlug: this.serviceSlug } };
    return null;
  }
  querySelectorAll(selector) {
    if (selector === 'input[name="service"]:checked' && this.serviceSlug) return [{ value: PII }];
    return [];
  }
  reset() {}
}
const scripts = {
  home: 'src/pages/index.astro',
  form_component: 'src/components/ui/Form.astro',
  contatti: 'src/pages/contatti.astro',
};
function scriptFor(path) {
  const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const script = [...source.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .find((match) => match[1].includes('createLeadTracker'))?.[1];
  assert.ok(script, path);
  // Sulle pagine italiane tc() restituisce il testo così com'è.
  const body = script
    .replace(/import \{ createLeadTracker \} from '[^']+';/, '')
    .replace(/import \{ tc \} from '[^']+';/, 'const tc = (text) => text;');
  return transformSync(body, { loader: 'ts' }).code;
}

for (const surface of ['home', 'form_component', 'contatti', 'assistenza']) {
  test(`${surface}: handler reale, lifecycle, honeypot, errori, successo e invio concorrente`, async (t) => {
    const expected = surface === 'home' ? 'seo-locale' : surface === 'form_component' ? 'non-specificato' : surface === 'assistenza' ? 'manutenzione' : 'landing-page';
    const slug = surface === 'assistenza' ? 'assistenza' : PII;
    const form = new FakeForm({ name: PII, email: PII, message: PII, phone: PII, service: PII, need: 'Voglio più visibilità locale', requestedServizioSlug: slug }, surface === 'contatti' ? 'landing-page' : undefined);
    const active = surface === 'assistenza' ? 'contatti' : surface;
    const listeners = [];
    const redirects = [];
    const elements = new Map([['feedback', new FakeElement()], ['#submit-btn', new FakeElement()]]);
    const document = {
      documentElement: { lang: 'it' },
      readyState: 'complete',
      querySelector: (q) => q === `form[data-lead-form="${active}"]` ? form : elements.get(q) ?? null,
      querySelectorAll: () => [],
      getElementById: (id) => id === 'form-feedback-content' ? elements.get('feedback') : null,
      addEventListener: (name, fn) => { if (name === 'astro:page-load') listeners.push(fn); },
    };
    globalThis.window = { crypto: { randomUUID }, dataLayer: [], location: { hostname: 'example.test' } };
    t.after(() => delete globalThis.window);
    let next;
    let fetches = 0;
    const fetch = async () => { fetches++; if (next instanceof Error) throw next; return next; };
    for (const path of Object.values(scripts)) {
      new Function('createLeadTracker', 'document', 'HTMLFormElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'FormData', 'fetch', 'setTimeout', scriptFor(path))(
        createLeadTracker, document, FakeForm, FakeElement, FakeElement,
        class { constructor(f) { this.f = f; } get(k) { return this.f.values[k] ?? null; } },
        fetch, (fn) => { redirects.push({ fn, tracked: window.dataLayer.length }); },
      );
    }
    listeners.forEach((fn) => fn());
    assert.equal(form.listeners.length, 1, 'solo il listener del form presente, anche dopo page-load');
    const send = () => form.listeners[0]({ preventDefault() {}, stopPropagation() {} });
    for (const response of [
      { ok: true, json: async () => ({ ok: true, emailSent: false }) }, // honeypot contatti
      { ok: true, json: async () => ({ ok: true, received: false }) },
      { ok: true, json: async () => ({ ok: false, received: true }) },
      { ok: false, json: async () => ({ ok: true, received: true }) },
      { ok: true, json: async () => { throw new Error('invalid JSON'); } },
      new Error('network error'),
    ]) {
      next = response;
      await send();
      assert.equal(window.dataLayer.length, 0);
    }
    next = { ok: true, json: async () => ({ ok: true, received: true, leadSaved: true, emailSent: false }) };
    const before = fetches;
    await Promise.all([send(), send()]);
    assert.equal(fetches - before, 1);
    assert.equal(window.dataLayer.length, 1);
    assertEvent(window.dataLayer[0], surface, expected);
    if (active === 'contatti') assert.equal(redirects.at(-1).tracked, 1, 'push prima del redirect');
    await send();
    assert.equal(window.dataLayer.length, 2);
    assert.notEqual(window.dataLayer[0].transaction_id, window.dataLayer[1].transaction_id);
  });
}
