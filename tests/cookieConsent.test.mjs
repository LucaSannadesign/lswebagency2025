import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync, readdirSync } from "node:fs";

const KEY = "ls_cookie_consent_v1";
const AD_SIGNALS = ["ad_storage", "ad_user_data", "ad_personalization"];
const banner = readFileSync("src/components/CookieBanner.astro", "utf8");
const layout = readFileSync("src/layouts/Layout.astro", "utf8");
const bannerScript = banner.match(/<script is:inline>([\s\S]*?)<\/script>/)[1];
const bootstrapScript = layout.match(
  /<script is:inline>\s*(\(function \(\) \{[\s\S]*?'consent', 'default'[\s\S]*?)<\/script>/,
)[1];

// DOM minimo: solo ciò che lo script del banner usa davvero.
function page({
  saved,
  cookies = {},
  hostname = "www.lswebagency.com",
  storage = {},
} = {}) {
  const store = { ...storage };
  if (saved !== undefined)
    store[KEY] = typeof saved === "string" ? saved : JSON.stringify(saved);
  const localStorage = new Proxy(store, {
    get: (target, key) =>
      ({
        getItem: (k) => target[k] ?? null,
        setItem: (k, v) => {
          target[k] = String(v);
        },
        removeItem: (k) => {
          delete target[k];
        },
      })[key] ?? target[key],
  });
  const jar = { ...cookies };
  const deletions = [];
  const elements = {};
  for (const id of [
    "banner",
    "modal",
    "accept",
    "reject",
    "prefs",
    "close",
    "save",
    "analytics",
    "marketing",
  ]) {
    const classes = new Set(["hidden"]);
    const listeners = {};
    elements["cookie-" + id] = {
      dataset: {},
      checked: false,
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
      },
      addEventListener: (type, fn) => {
        listeners[type] = fn;
      },
      click: () => listeners.click({}),
      focus() {},
    };
  }
  const document = {
    activeElement: null,
    getElementById: (id) => elements[id] ?? null,
    addEventListener() {},
    get cookie() {
      return Object.entries(jar)
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
    },
    set cookie(text) {
      const [name] = text.split("=");
      if (!/Max-Age=0/.test(text)) {
        jar[name] = "set";
        return;
      }
      deletions.push(text);
      delete jar[name];
    },
  };
  const window = { dispatchEvent() {} };
  const context = vm.createContext({
    window,
    document,
    localStorage,
    location: { hostname },
    CustomEvent: class {},
    Date,
    JSON,
  });
  // Come nel browser: window.dataLayer e dataLayer sono lo stesso oggetto.
  Object.defineProperty(context, "dataLayer", { get: () => window.dataLayer });
  const calls = (type) =>
    (window.dataLayer ?? [])
      .filter((x) => x[0] === "consent" && x[1] === type)
      .map((x) => ({ ...x[2] }));
  return {
    jar,
    deletions,
    store,
    el: (id) => elements["cookie-" + id],
    run: (code) => vm.runInContext(code, context),
    calls,
    last: () => calls("update").at(-1),
    saved: () => JSON.parse(store[KEY]),
  };
}
const signals = (analytics, marketing) => ({
  analytics_storage: analytics,
  ...Object.fromEntries(AD_SIGNALS.map((k) => [k, marketing])),
});

test("prima visita: default tutto negato, nessuna spunta e nessun aggiornamento", () => {
  const p = page();
  p.run(bootstrapScript);
  p.run(bannerScript);
  const [defaults] = p.calls("default");
  for (const key of [...AD_SIGNALS, "analytics_storage"])
    assert.equal(defaults[key], "denied");
  assert.equal(p.calls("update").length, 0);
  p.el("prefs").click();
  assert.equal(p.el("analytics").checked, false);
  assert.equal(p.el("marketing").checked, false);
  assert.doesNotMatch(banner, /id="cookie-marketing"[^>]*\bchecked\b/);
});

test("Accetta tutti, Rifiuta e scelta per singola categoria", () => {
  const p = page();
  p.run(bannerScript);
  p.el("accept").click();
  assert.deepEqual(p.last(), signals("granted", "granted"));
  p.el("reject").click();
  assert.deepEqual(p.last(), signals("denied", "denied"));
  assert.equal(p.saved().marketing, false);

  p.el("analytics").checked = true;
  p.el("marketing").checked = false;
  p.el("save").click();
  assert.deepEqual(p.last(), signals("granted", "denied"));

  p.el("analytics").checked = false;
  p.el("marketing").checked = true;
  p.el("save").click();
  assert.deepEqual(p.last(), signals("denied", "granted"));
  assert.equal(p.saved().marketing, true);
});

test("revoca: elimina solo i cookie della categoria revocata", () => {
  const cookies = {
    _ga: "1",
    _ga_FX8HDJJM7B: "1",
    _gcl_au: "1",
    _gcl_aw: "1",
    _fbp: "1",
    _fbc: "1",
    _gallery: "1",
    altro: "1",
  };
  const p = page({
    saved: { analytics: true, marketing: true, v: 2 },
    cookies,
    storage: { _gcl_ls: "x", lastExternalReferrer: "x", theme: "dark" },
  });
  p.run(bannerScript);
  p.el("prefs").click();
  assert.equal(
    p.el("marketing").checked,
    true,
    "il pannello mostra la scelta salvata",
  );

  p.el("marketing").checked = false;
  p.el("save").click();
  assert.deepEqual(p.last(), signals("granted", "denied"));
  assert.deepEqual(Object.keys(p.jar).sort(), [
    "_ga",
    "_ga_FX8HDJJM7B",
    "_gallery",
    "altro",
    "ls_cookie_consent",
  ]);
  assert.equal(p.store._gcl_ls, undefined);
  assert.equal(p.store.lastExternalReferrer, undefined);
  assert.equal(p.store.theme, "dark");
  assert.ok(p.deletions.some((d) => d.includes("Domain=.lswebagency.com")));
  assert.ok(!p.deletions.some((d) => /Domain=\.com(;|$)/.test(d)));

  p.el("reject").click();
  assert.deepEqual(Object.keys(p.jar).sort(), [
    "_gallery",
    "altro",
    "ls_cookie_consent",
  ]);
});

test("visita successiva: ripristina solo le categorie concesse in modo esplicito", () => {
  const restored = (saved) => {
    const p = page({ saved });
    p.run(bootstrapScript);
    return Object.assign({}, ...p.calls("update"));
  };
  assert.deepEqual(
    restored({ analytics: true, marketing: true }),
    signals("granted", "granted"),
  );
  // Consensi salvati prima della categoria Marketing: restano solo statistici.
  assert.deepEqual(restored({ analytics: true, marketing: false }), {
    analytics_storage: "granted",
  });
  assert.deepEqual(restored({ analytics: true }), {
    analytics_storage: "granted",
  });
  for (const value of [
    { marketing: "true" },
    { marketing: 1 },
    "non-json",
    null,
  ])
    assert.deepEqual(restored(value), {});
});

test("consenso Marketing precedente a Meta: il banner torna, senza spunta preimpostata", () => {
  const legacy = page({ saved: { analytics: true, marketing: true } });
  legacy.run(bannerScript);
  assert.equal(legacy.el("banner").classList.contains("hidden"), false);
  legacy.el("prefs").click();
  assert.equal(legacy.el("marketing").checked, false);
  legacy.el("accept").click();
  assert.equal(legacy.saved().v, 2);

  for (const saved of [
    { analytics: true, marketing: false },
    { analytics: true, marketing: true, v: 2 },
  ]) {
    const p = page({ saved });
    p.run(bannerScript);
    assert.equal(p.el("banner").classList.contains("hidden"), true);
  }
});

test("un solo evento lead nel codice: nessun nome alternativo che duplichi la conversione", () => {
  const alternatives =
    /lswa_mini_analisi_received|contact_submit|mini_analisi_complete|generate_lead/;
  const files = readdirSync("src", { recursive: true }).filter((f) =>
    /\.(astro|tsx?|m?js)$/.test(f),
  );
  const offenders = files.filter((f) =>
    alternatives.test(readFileSync(`src/${f}`, "utf8")),
  );
  assert.deepEqual(offenders, []);
  const emitters = files.filter((f) =>
    readFileSync(`src/${f}`, "utf8").includes("event: 'ls_lead_submit'"),
  );
  assert.deepEqual(emitters, ["lib/trackLead.ts"]);
});
