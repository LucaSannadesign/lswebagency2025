// Component handler regression test with isolated hooks and mocked transport.
// Does not substitute for browser, CRM or notification integration checks.
// Run: node tests/miniAnalisiContact.test.mjs (oppure: npm run test:unit)
import * as esbuild from "esbuild";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
(async () => {
  const result = await esbuild.build({
    entryPoints: ["src/components/MiniAnalisi.tsx"],
    absWorkingDir: fileURLToPath(new URL("../", import.meta.url)),
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    jsx: "transform",
    jsxFactory: "h",
    banner: {
      js: "const h=(type,props,...children)=>({type,props:props||{},children:children.flat(Infinity)});",
    },
    plugins: [
      {
        name: "hooks",
        setup(b) {
          b.onResolve({ filter: /^react$/ }, () => ({
            path: "react",
            namespace: "mock",
          }));
          b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({
            contents:
              "export const useState=(v)=>globalThis.__hooks.state(v); export const useEffect=()=>{}; export const useRef=(v)=>({current:v}); export const useMemo=(f)=>f();",
          }));
        },
      },
    ],
  });
  const mod = { exports: {} };
  new Function("module", "exports", "require", result.outputFiles[0].text)(
    mod,
    mod.exports,
    require,
  );
  const Component = mod.exports.default;
  for (const mode of ["no-site", "audit", "cancel-audit", "server-errors", "honeypot", "email-only", "unconfirmed"]) {
    let states = [],
      cursor = 0,
      payloads = [];
    globalThis.__hooks = {
      state(v) {
        let i = cursor++;
        if (!(i in states)) states[i] = v;
        return [states[i], (n) => (states[i] = n)];
      },
    };
    // Risposte simulate in ordine; esaurita la coda, l'API risponde con successo.
    const responses =
      mode === "server-errors"
        ? [
            {
              ok: false,
              json: async () => ({ ok: false, error: "INVALID_URL" }),
            },
            {
              ok: false,
              json: async () => ({ ok: false, error: "SAVE_ERROR" }),
            },
            new Error("network down"),
          ]
        : [];
    // Consenso Marketing concesso: si registrano le chiamate al Pixel Meta.
    const metaCalls = [];
    globalThis.window = {
      crypto: { randomUUID },
      dataLayer: [],
      location: { href: "https://www.lswebagency.com/mini-analisi" },
      __lsMetaPixel: true,
      fbq: (...args) => metaCalls.push(args),
    };
    globalThis.document = { referrer: "" };
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { getItem: () => JSON.stringify({ marketing: true, v: 2 }) },
    });
    globalThis.fetch = async (url, options) => {
      payloads.push(JSON.parse(options.body));
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return next ?? {
        ok: true,
        json: async () => mode === "honeypot" ? { ok: true }
          : mode === "unconfirmed" ? { ok: true, leadSaved: false, emailSent: false }
          : mode === "email-only" ? { ok: true, leadSaved: false, emailSent: true }
          : { ok: true, leadSaved: true, emailSent: false },
      };
    };
    let tree;
    function render() {
      cursor = 0;
      tree = Component({});
    }
    function nodes(n = tree) {
      if (!n || typeof n !== "object") return [];
      return [n, ...n.children.flatMap(nodes)];
    }
    function txt(n) {
      return typeof n === "string"
        ? n
        : n && typeof n === "object"
          ? n.children.map(txt).join("")
          : "";
    }
    function button(label) {
      return nodes().find(
        (n) => n.type === "button" && txt(n).trim() === label,
      );
    }
    function click(label) {
      const b = button(label);
      assert.ok(b, label);
      b.props.onClick();
      render();
    }
    function field(id, value) {
      nodes()
        .find((n) => n.props.id === id)
        .props.onChange({ target: { value } });
      render();
    }
    function checkbox(pattern, checked) {
      const label = nodes().find(
        (n) => n.type === "label" && pattern.test(txt(n)),
      );
      assert.ok(label);
      nodes(label)
        .find((n) => n.type === "input")
        .props.onChange({ target: { checked } });
      render();
    }
    async function submit() {
      await nodes()
        .find((n) => n.type === "form")
        .props.onSubmit({ preventDefault() {} });
      render();
    }
    render();
    for (const label of [
      "Parto da zero",
      "Professionista",
      "Ricevere più richieste",
      "Sito strategico nuovo",
      "Solo logo",
      "Email",
      "Entro 1 mese",
    ])
      click(label);
    click("Sì, vorrei un approfondimento");
    field("ma-name", "QA");
    field("ma-email", "qa@example.com");
    checkbox(/Accetto la/, true);
    await submit();
    assert.ok(!nodes().find((n) => n.props.id === "ma-website"));
    if (["audit", "cancel-audit", "server-errors"].includes(mode)) {
      checkbox(/Desidero anche/, true);
      await submit();
      assert.equal(payloads.length, 0);
      field("ma-website", "example.com");
      await submit();
      assert.equal(payloads.length, 0);
      checkbox(/Confermo di essere titolare/, true);
      if (mode === "cancel-audit") checkbox(/Desidero anche/, false);
    }
    if (mode === "no-site") {
      // Doppio invio ravvicinato (stesso render): deve partire una sola richiesta.
      const onSubmit = nodes().find((n) => n.type === "form").props.onSubmit;
      await Promise.all([
        onSubmit({ preventDefault() {} }),
        onSubmit({ preventDefault() {} }),
      ]);
      render();
    } else if (mode === "server-errors") {
      // 400 di validazione: messaggio azionabile, non un generico "riprova".
      await submit();
      assert.ok(txt(tree).includes("L’indirizzo del sito non è valido"));
      assert.equal(window.dataLayer.length, 0);
      assert.ok(!txt(tree).includes("Richiesta inviata correttamente"));
      // 500: messaggio generico invariato.
      await submit();
      assert.ok(txt(tree).includes("Invio non riuscito. Riprova tra poco."));
      assert.equal(window.dataLayer.length, 0);
      // Errore di rete: messaggio dedicato, nessun falso successo.
      await submit();
      assert.ok(txt(tree).includes("errore di rete"));
      assert.equal(window.dataLayer.length, 0);
      assert.ok(!txt(tree).includes("Richiesta inviata correttamente"));
      // Nuovo tentativo riuscito: la guardia anti doppio invio si è liberata.
      await submit();
      assert.equal(payloads.length, 4);
      payloads.splice(0, 3);
    } else {
      await submit();
    }
    assert.equal(payloads.length, 1);
    const withAudit = mode === "audit" || mode === "server-errors";
    assert.equal(payloads[0].auditConsent, withAudit);
    assert.equal(payloads[0].websiteUrl, withAudit ? "example.com" : undefined);
    assert.ok(txt(tree).includes("Richiesta inviata correttamente"));
    const expectedEvents = ["honeypot", "unconfirmed"].includes(mode) ? 0 : 1;
    assert.equal(window.dataLayer.length, expectedEvents);
    if (expectedEvents) {
      const event = window.dataLayer[0];
      assert.deepEqual(Object.keys(event).sort(), ["event", "form_id", "lead_service", "transaction_id"]);
      assert.equal(event.event, "ls_lead_submit");
      assert.equal(event.form_id, "mini_analisi");
      assert.equal(event.lead_service, "sito-web");
      assert.match(event.transaction_id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
      assert.ok(!JSON.stringify(event).includes("qa@example.com"));
    }
    // Meta Lead: solo con lead salvato nel CRM, con eventID uguale a transaction_id.
    assert.deepEqual(
      metaCalls.filter(([command]) => command === "track"),
      window.dataLayer
        .filter(({ event }) => event === "ls_lead_submit" && mode !== "email-only")
        .map((e) => ["track", "Lead", {}, { eventID: e.transaction_id }]),
    );
    delete globalThis.window;
    console.log("PASS component handlers:", mode);
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
