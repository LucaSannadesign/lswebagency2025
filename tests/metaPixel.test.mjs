import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { META_CONSENT_VERSION, META_PIXEL_ID } from "../src/lib/metaPixel.ts";

const KEY = "ls_cookie_consent_v1";
const GRANTED = { analytics: false, marketing: true, v: META_CONSENT_VERSION };
const LEAD = ["Lead", {}, { eventID: "tx-1" }];
let instance = 0;

// DOM minimo; ogni pagina ricarica il modulo, come una navigazione completa.
async function page({
  saved,
  href = "https://www.lswebagency.com/mini-analisi",
  referrer = "",
} = {}) {
  const store = {};
  const listeners = {};
  const scripts = [];
  const on = (type, fn) => (listeners[type] ??= []).push(fn);
  const emit = (type, event = {}) =>
    (listeners[type] ?? []).forEach((fn) => fn(event));
  const save = (consent) => (store[KEY] = JSON.stringify(consent));
  if (saved) save(saved);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k) => store[k] ?? null },
  });
  globalThis.window = { location: { href }, addEventListener: on };
  globalThis.document = {
    referrer,
    addEventListener: on,
    createElement: () => ({}),
    head: { appendChild: (node) => scripts.push(node) },
  };
  const pixel = await import(`../src/lib/metaPixel.ts?page=${++instance}`);
  return {
    pixel,
    scripts,
    emit,
    calls: () => window.fbq?.queue ?? [],
    tracked: () =>
      (window.fbq?.queue ?? [])
        .filter(([cmd]) => cmd === "track")
        .map((c) => c.slice(1)),
    decide: (consent) => {
      save(consent);
      emit("ls:cookieconsent");
    },
  };
}

test("senza consenso: nessuna richiesta a Meta e nessun evento", async () => {
  for (const saved of [
    undefined,
    { analytics: true, marketing: false, v: META_CONSENT_VERSION },
    // Consenso Marketing precedente all'introduzione di Meta.
    { analytics: true, marketing: true },
    { marketing: "true", v: META_CONSENT_VERSION },
  ]) {
    const p = await page({ saved });
    p.pixel.initMetaPixel();
    p.emit("astro:page-load");
    p.pixel.trackMetaLead("tx-1");
    assert.equal(p.scripts.length, 0);
    assert.equal(window.fbq, undefined);
  }
});

test("dopo il consenso: un solo script, autoConfig spento prima di init, una PageView per pagina", async () => {
  const p = await page();
  p.pixel.initMetaPixel();
  p.decide(GRANTED);
  p.decide(GRANTED);
  p.emit("astro:page-load");
  p.emit("storage", { key: KEY });
  assert.deepEqual(
    p.scripts.map((s) => s.src),
    ["https://connect.facebook.net/en_US/fbevents.js"],
  );
  assert.deepEqual(p.calls().slice(0, 2), [
    ["set", "autoConfig", false, META_PIXEL_ID],
    ["init", META_PIXEL_ID],
  ]);
  assert.equal(window.fbq.disablePushState, true);
  assert.deepEqual(p.tracked(), [["PageView"]]);

  p.pixel.initMetaPixel();
  p.emit("astro:after-swap");
  p.emit("astro:page-load");
  assert.deepEqual(p.tracked(), [["PageView"], ["PageView"]]);
  assert.equal(p.scripts.length, 1);
});

test("Lead standard con il solo eventID; la revoca ferma tutto e il riconsenso non duplica", async () => {
  const p = await page({ saved: GRANTED });
  p.pixel.initMetaPixel();
  p.pixel.trackMetaLead("tx-1");
  assert.deepEqual(p.tracked(), [["PageView"], LEAD]);

  p.decide({ marketing: false, v: META_CONSENT_VERSION });
  assert.deepEqual(p.calls().at(-1), ["consent", "revoke"]);
  p.pixel.trackMetaLead("tx-1");
  p.emit("astro:after-swap");
  p.emit("astro:page-load");
  // Nulla in coda durante la revoca: niente può essere inviato al riconsenso.
  assert.equal(p.tracked().length, 2);

  p.decide(GRANTED);
  p.decide(GRANTED);
  assert.deepEqual(p.tracked(), [["PageView"], LEAD, ["PageView"]]);
});

test("dati personali in URL o referrer: non si invia nulla", async () => {
  for (const options of [
    { href: "https://www.lswebagency.com/?name=Mario&service=x" },
    { href: "https://www.lswebagency.com/contatti?x=qa%40example.com" },
    { referrer: "https://www.lswebagency.com/?email=qa@example.com" },
  ]) {
    const p = await page({ saved: GRANTED, ...options });
    p.pixel.initMetaPixel();
    p.pixel.trackMetaLead("tx-1");
    assert.equal(window.fbq, undefined);
  }
});

test("nel codice: nessun fallback noscript, un solo caricatore, banner allineato", () => {
  const files = readdirSync("src", { recursive: true }).filter((f) =>
    /\.(astro|tsx?|m?js)$/.test(f),
  );
  const read = (f) => readFileSync(`src/${f}`, "utf8");
  assert.deepEqual(
    files.filter((f) => read(f).includes("facebook.com/tr")),
    [],
  );
  assert.deepEqual(
    files.filter((f) => read(f).includes("fbevents.js")),
    ["lib/metaPixel.ts"],
  );
  assert.match(
    read("layouts/Layout.astro"),
    /\{!isPreview && <MetaPixel \/>\}/,
  );
  assert.match(
    read("components/CookieBanner.astro"),
    new RegExp(`var VERSION = ${META_CONSENT_VERSION};`),
  );
});
