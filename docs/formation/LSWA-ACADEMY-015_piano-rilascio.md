# LSWA-ACADEMY-015 — Piano di rilascio e di rollback

Piano operativo per portare in produzione la piattaforma formativa (MVP, corso «AI Professional»).
**Ogni passo marcato GATE richiede l'approvazione esplicita di Luca prima di essere eseguito.**
Un solo cambiamento significativo per volta; si passa al successivo solo dopo la verifica del precedente.

## 0. Prerequisiti (già soddisfatti al 2026-12-15)

| Verifica | Esito |
| --- | --- |
| Test unitari sito (`npm run test:unit`) | 157/157 |
| Test formazione (`node --test tests/formation*.test.mjs`) | 47/47 |
| Suite database (PostgreSQL 17, cluster usa e getta) — 008, 010, 011, rollback, check 015 | tutti PASS, integrazione 10/10 |
| Mutation test 011 (M1–M6) | 6/6 rilevate |
| `npm run build` | exit 0 |
| `npx astro check` | 2 errori preesistenti, estranei (`mappa-del-sito.astro:21`, `ion-flow.ts:94`) |
| Branch sito vs `main` | 0 commit indietro, merge senza conflitti |
| LS CRM PR #109: test, Vercel, GitGuardian | pass. Il build Cloudflare `mail-hub-imap-tls-probe` fallisce su tutte le PR recenti (#102–#109): preesistente, non toccato da questa PR |

## 1. Ordine di rilascio

L'ordine è scelto in modo che **ogni passo, da solo, non esponga nulla di rotto**: il modulo resta spento finché il database non è pronto, le email restano spente finché il modulo non è verificato.

| # | Passo | Chi | Effetto visibile | Verifica | Rollback del passo |
| --- | --- | --- | --- | --- | --- |
| 1 | **FATTO 2026-12-15** — snapshot pre-change (registro 015 §7). Piano Supabase Free: nessun backup automatico. **Prima del passo 2, dump logico** con `supabase db dump` (schema e dati) fuori dal repository | Claude in lettura; dump: Luca | nessuno | ID annotati nel registro; file di dump presenti | — |
| 2 | **GATE** — applicare su `jzluttmlyailndrhmedh`: `LSWA-ACADEMY-007_intake-review.sql`, poi `LSWA-ACADEMY-011_crm-migration.sql` | Luca (SQL editor) o Claude dopo approvazione | nessuno: nessun codice in produzione le usa ancora | `LSWA-ACADEMY-015_post-migration-check.sql` → 11 righe `ok = true`; `get_advisors` sicurezza senza nuovi avvisi sulle tabelle formazione | `LSWA-ACADEMY-011_rollback.sql`, poi drop di 007 |
| 3 | **GATE** — `LSWA-ACADEMY-011_pg-cron.sql` (abilita `pg_cron`, pianifica la purge alle 03:17 UTC) | Luca | nessuno | query `cron.job` in coda al check 015: un job attivo; il giorno dopo `cron.job_run_details` con `succeeded` | `SELECT cron.unschedule('lswa-formation-purge');` |
| 4 | **GATE** — merge della PR #109 di ls-crm su `main` e deploy di produzione del CRM | Luca | voce «Formazione» nel CRM, dietro login e allowlist | `/crm/formazione` con login: elenco vuoto, nessun messaggio «Sezione predisposta» | revert del merge; il database non cambia |
| 5 | **GATE** — impostare in Production del sito: `FORMATION_SUPABASE_URL`, `FORMATION_SUPABASE_SERVER_KEY`, `FORMATION_RATE_SECRET` (nuovo segreto ≥ 32 byte casuali), `FORMATION_NOTIFY_TO`, `FORMATION_REPLY_TO`, `FORMATION_CRM_URL`. **Non** ancora i due flag | Luca, direttamente su Vercel | nessuno | elenco nomi env su Vercel; nessun valore in chat o nei log | rimuovere le variabili |
| 6 | **GATE — pubblicazione** — merge di `feature/lswa-academy-005-formazione` su `main` e deploy di produzione del sito | Luca | pagina `/formazione` indicizzabile, link in menu, footer e sitemap; informativa `/privacy#formazione` online; modulo **non** visibile («Modulo non disponibile») | smoke test §2.A | `Instant Rollback` di Vercel al deployment annotato al passo 1, oppure `git revert` del merge |
| 7 | **GATE** — `FORMATION_INTAKE_ENABLED=true` + redeploy | Luca | modulo attivo, nessuna email | smoke test §2.B con una richiesta di prova di Luca | togliere il flag + redeploy: il modulo torna «non disponibile», i dati restano |
| 8 | **GATE — invio reale** — `FORMATION_NOTIFICATIONS_ENABLED=true` + redeploy, poi **una** richiesta canary con un indirizzo di Luca | Luca | email di conferma all'utente e avviso interno | smoke test §2.C | togliere il flag + redeploy |
| 9 | Chiusura: registro 015 aggiornato con ID dei deployment, esito dei test e data | Claude | — | registro su Drive | — |

Il passo 6 è la **pubblicazione definitiva**: rende la pagina indicizzabile e pubblica l'informativa. Va fatto solo dopo che il titolare ha approvato il testo della sezione 8 dell'informativa (vedi «Punti da approvare»).

## 2. Smoke test di produzione

**A — dopo il passo 6 (pagina, nessun modulo)**

- `curl -sI https://www.lswebagency.com/formazione` → `200`, **nessun** `X-Robots-Tag: noindex`.
- HTML: `<meta name="robots" content="index, follow">`, `<link rel="canonical" href="https://www.lswebagency.com/formazione">`, testo «Modulo non disponibile».
- `https://www.lswebagency.com/sitemap.xml` contiene `/formazione`; `/mappa-del-sito` la elenca.
- `/privacy#formazione` mostra la sezione 8 con la versione `formazione-2026-12`.
- Il PDF del catalogo risponde `200` con `X-Robots-Tag: noindex, nofollow`.
- Regressione: `/contatti` e `/mini-analisi` rispondono e i loro form funzionano come prima (non toccati da questo branch).

**B — dopo il passo 7 (modulo attivo, email spente)**

- Il modulo compare. Una richiesta reale di Luca → messaggio di conferma a schermo (`202`).
- La stessa richiesta ripetuta → stesso messaggio, **una sola riga** nel database (idempotenza).
- Nel CRM `/crm/formazione` compare la richiesta come «Da gestire», notifiche «disattivate».
- `public.leads`: **nessuna** nuova riga (verifica per conteggio prima/dopo, senza leggere dati personali).
- Cambio di stato e nota dal CRM → evento registrato in `formation_intake_events`.
- Richiesta di prova cancellata a mano dopo il test (GATE: cancellazione su database reale) o lasciata scadere a 90 giorni.

**C — dopo il passo 8 (email reali)**

- Canary: arrivano **una** conferma all'indirizzo di prova e **un** avviso interno, mittente `info@lswebagency.com`, nessun rifiuto DMARC.
- Nel CRM le due notifiche risultano «inviata».
- Dashboard Resend: due invii, stato `delivered`.

## 3. Rollback completo (in ordine inverso)

1. Togliere `FORMATION_NOTIFICATIONS_ENABLED` e `FORMATION_INTAKE_ENABLED` + redeploy → nessun nuovo dato, nessuna email. **È il rollback di emergenza: basta questo per fermare tutto.**
2. Vercel Instant Rollback del sito al deployment annotato al passo 1 (o revert del merge).
3. Revert del merge della PR #109 di ls-crm.
4. `SELECT cron.unschedule('lswa-formation-purge');`
5. Solo se si abbandona il progetto e dopo esportazione eventuale dei dati: `LSWA-ACADEMY-011_rollback.sql` e drop di 007 (**GATE: cancellazione dati**).

## 4. Punti da approvare prima della pubblicazione (non tecnici)

- **Testo dell'informativa, sezione 8** (`/privacy#formazione`): base giuridica (art. 6.1.b e 6.1.f), conservazione 90 giorni / 24 ore, fornitori e trasferimenti extra-UE. È una bozza tecnica coerente con il funzionamento reale, non un parere legale: **EXTERNAL_CHECK_REQUIRED** per una revisione privacy prima del passo 6.
- **Accordi sul trattamento dei dati (DPA)** con Supabase, Vercel e Resend: da verificare che siano accettati sugli account in uso.
- **Registro dei trattamenti**: aggiungere la voce «richieste formazione».
- **Condizioni di vendita del corso** (prezzo, recesso, fatturazione): fuori dall'MVP tecnico, necessarie prima di accettare iscrizioni.
- La sezione 8 dichiara che **nessun dato va a marketing**. Se in futuro si aggiunge una newsletter serve un consenso separato e facoltativo, una nuova versione dell'informativa e un nuovo valore di `FORMATION_NOTICE_VERSION` nel codice.

## 5. Costo

Nessun nuovo servizio né abbonamento: Supabase, Vercel e Resend sono già in uso; `pg_cron` è un'estensione inclusa nel progetto. Costo aggiuntivo previsto: 0 €.
