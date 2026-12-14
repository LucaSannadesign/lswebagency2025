// Eseguire con: node --experimental-strip-types --test tests/tourismInquiry.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseTourismInquiry } from '../src/lib/tourismInquiry.ts';

function validForm(overrides = {}) {
  const values = {
    nome: 'Mario Rossi',
    struttura: 'Casa Marina',
    sito: 'https://example.org/alloggi',
    citta: 'Alghero',
    email: 'Mario.Rossi@Example.org',
    telefono: '+39 300 0000000',
    obiettivo: 'aumentare-richieste-dirette',
    messaggio: 'Vorrei migliorare le richieste dirette.',
    privacy: 'on',
    ...overrides,
  };
  const form = new FormData();
  for (const [key, value] of Object.entries(values)) {
    if (value !== null) form.set(key, value);
  }
  return form;
}

test('richiesta valida: campi strutturati e normalizzati', () => {
  const result = parseTourismInquiry(validForm());
  assert.deepEqual(result.errors, []);
  assert.equal(result.honeypot, false);
  assert.equal(result.inquiry?.email, 'mario.rossi@example.org');
  assert.equal(result.inquiry?.struttura, 'Casa Marina');
  assert.equal(result.inquiry?.sito, 'https://example.org/alloggi');
});

test('privacy: informativa non confermata blocca la richiesta', () => {
  const result = parseTourismInquiry(validForm({ privacy: null }));
  assert.equal(result.inquiry, null);
  assert.match(result.errors.join(' '), /privacy/);
});

test('url: vieta protocolli e credenziali non sicuri', () => {
  for (const site of ['javascript:alert(1)', 'file:///etc/passwd', 'https://user:pass@example.org']) {
    const result = parseTourismInquiry(validForm({ sito: site }));
    assert.equal(result.inquiry, null, site);
    assert.match(result.errors.join(' '), /sito valido/);
  }
});

test('obiettivo: impedisce valori fuori dalla lista', () => {
  const result = parseTourismInquiry(validForm({ obiettivo: 'altro-valore' }));
  assert.equal(result.inquiry, null);
  assert.match(result.errors.join(' '), /obiettivo/);
});

test('messaggio eccessivo: rifiutato senza troncare silenziosamente', () => {
  const result = parseTourismInquiry(validForm({ messaggio: 'x'.repeat(4001) }));
  assert.equal(result.inquiry, null);
  assert.match(result.errors.join(' '), /lungo/);
});

test('honeypot: non produce lead né segnalazioni', () => {
  const result = parseTourismInquiry(validForm({ website_confirm: 'spam.example' }));
  assert.equal(result.honeypot, true);
  assert.equal(result.inquiry, null);
});

test('normalizza controllo e mantiene testo multilinea', () => {
  const result = parseTourismInquiry(validForm({
    nome: ' Mario\r\n Rossi ',
    messaggio: 'Prima riga\r\nSeconda riga',
  }));
  assert.equal(result.inquiry?.nome, 'Mario Rossi');
  assert.equal(result.inquiry?.messaggio, 'Prima riga\nSeconda riga');
});

test('binding landing: endpoint, honeypot e privacy obbligatoria', () => {
  const page = readFileSync(new URL('../src/pages/transizione-digitale-turismo.astro', import.meta.url), 'utf8');
  assert.match(page, /method="POST" action="\/api\/richieste-dirette"/);
  assert.match(page, /name="website_confirm"/);
  assert.match(page, /name="privacy"[^>]*required/);
  assert.match(page, /href="\/privacy"/);
});

test('middleware: guardia origine/UA applicata anche al form turismo', () => {
  const middleware = readFileSync(new URL('../src/middleware.ts', import.meta.url), 'utf8');
  assert.match(middleware, /GUARDED_POST_PATHS = new Set\(\[[^\]]*'\/api\/richieste-dirette'/);
  assert.match(middleware, /GUARDED_POST_PATHS\.has\(url\.pathname\)/);
});

test('solo notifica interna e mai email in anteprima', () => {
  const endpoint = readFileSync(new URL('../src/pages/api/richieste-dirette.ts', import.meta.url), 'utf8');
  assert.match(endpoint, /env\("VERCEL_ENV"\) !== "production"/);
  assert.match(endpoint, /to: \["info@lswebagency.com"\]/);
  assert.match(endpoint, /status: "nuovo"/);
  assert.match(endpoint, /return new Response\(null, \{ status: 303/);
});

test('isolamento runtime: POST valido non raggiunge CRM o Resend fuori produzione', async () => {
  // Carica il vero handler, con parser reale e soli servizi esterni sostituiti.
  // Il processo è simulato nel modulo: nessuna variabile o rete reale.
  const { stripTypeScriptTypes } = await import('node:module');
  const source = readFileSync(new URL('../src/pages/api/richieste-dirette.ts', import.meta.url), 'utf8');
  const parserUrl = new URL('../src/lib/tourismInquiry.ts', import.meta.url).href;
  const resendImport = 'import { Resend } from "resend";';
  const crmImport = 'await import("../../lib/supabase.server")';
  assert.equal(source.split(resendImport).length, 2);
  assert.equal(source.split(crmImport).length, 2);
  const stubbed = source
    .replace(resendImport, 'class Resend { constructor() { calls.resend++; throw new Error("Unexpected real notification"); } }')
    .replace('"../../lib/tourismInquiry"', JSON.stringify(parserUrl))
    .replace(crmImport, 'loadCrm()');
  for (const runtime of ['preview', 'development', undefined, 'staging']) {
    const prelude = 'export const calls = { crm: 0, resend: 0 };\n'
      + 'const process = { env: ' + JSON.stringify({ VERCEL_ENV: runtime, NODE_ENV: 'production', SUPABASE_URL: 'https://example.invalid', SUPABASE_SERVICE_ROLE: 'fixture', RESEND_API_KEY: 'fixture' }) + ' };\n'
      + 'function loadCrm() { calls.crm++; throw new Error("Unexpected CRM access"); }\n';
    const js = stripTypeScriptTypes(prelude + stubbed, { mode: 'strip' });
    const { POST, calls } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));
    const request = (form, accept = 'application/json') => new Request('https://preview.example.invalid/api/richieste-dirette', { method: 'POST', body: form, headers: { accept } });
    const valid = await POST({ request: request(validForm()) });
    assert.equal(valid.status, 503, String(runtime));
    assert.equal((await valid.json()).code, 'PREVIEW_DELIVERY_DISABLED', String(runtime));
    const html = await POST({ request: request(validForm(), 'text/html') });
    assert.equal(html.status, 503);
    assert.match(await html.text(), /non è stata registrata né inviata/);
    const invalid = await POST({ request: request(validForm({ privacy: null })) });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).code, 'VALIDATION_ERROR');
    const spam = await POST({ request: request(validForm({ website_confirm: 'bot' })) });
    assert.equal(spam.status, 200);
    assert.deepEqual(calls, { crm: 0, resend: 0 }, String(runtime));
  }
});

test('gate di consegna: precede qualsiasi chiamata CRM e notifica', () => {
  const source = readFileSync(new URL('../src/pages/api/richieste-dirette.ts', import.meta.url), 'utf8');
  const post = source.slice(source.indexOf('export const POST:'));
  assert.match(post, /if \(process\.env\.VERCEL_ENV !== "production"\)\s*\{\s*return respond\(request, 503, "PREVIEW_DELIVERY_DISABLED"/);
  const gate = post.indexOf('if (process.env.VERCEL_ENV !== "production")');
  assert.ok(gate >= 0 && gate < post.indexOf('await saveToCrm(inquiry)') && gate < post.indexOf('await notifyInternally(inquiry)'));
});
