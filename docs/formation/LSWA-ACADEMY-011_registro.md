# LSWA-ACADEMY-011 — CRM e notifiche

| Campo | Valore |
| --- | --- |
| Attività | LSWA-ACADEMY-011 — CRM e notifiche |
| Data | 2026-12-15 |
| Branch sito | `feature/lswa-academy-005-formazione` — commit `4d65d767` (migrazione, review-only) e `6ac646e3` (form e notifiche) |
| Branch CRM | `LucaSannadesign/ls-crm` · `feat/lswa-academy-011-formazione` — commit `10b1ecc`, Draft PR #109 |
| Database di produzione | **non toccato**. Solo lettura dei metadati: elenco estensioni di `jzluttmlyailndrhmedh` (`pg_cron` disponibile, non installato) |
| Email reali | **nessuna**. Resend sempre simulato nei test |
| Stato di accettazione | **ACCETTATO (collaudo locale) — ATTIVAZIONE BLOCCATA DA GATE UMANI** (§8) |

## 1. Analisi iniziale

- **LS CRM** è un repository separato (`ls-crm`, Astro 6 + React 19 + supabase-js) sullo stesso progetto Supabase `jzluttmlyailndrhmedh`. Regole lette in `AGENTS.md`.
  - Autenticazione reale: sessione Supabase in cookie httpOnly + allowlist fail-closed `CRM_ALLOWED_USER_IDS` / `CRM_ALLOWED_EMAILS`, applicata dal middleware a tutto `/crm`.
  - Protezione CSRF sulle mutazioni con `isTrustedMutationRequest`.
- **Rischio principale individuato.** Il job `first-contact-drafts` (cron 08:00, giorni feriali) seleziona da `public.leads` le righe con `status in ('nuovo','da_verificare')`, `archived=false` ed email presente. Da quelle genera bozze `origin='auto'` che l'invio automatico (09:15) può spedire.
  - `prepareTrainingLead()` (006) produce un oggetto `leads` con `status: 'nuovo'`: se venisse inserito in `public.leads`, una persona che chiede informazioni su un corso riceverebbe una email commerciale automatica.
  - **Decisione:** la sezione Formazione lavora solo su `public.formation_intake`. Non tocca `leads`, `activities`, `followup_drafts`, `outbound_messages` né Resend. Un test statico lo verifica.
- **Resend sul sito.** `contatti.ts` usa `MAIL_FROM` e `MAIL_TO` e risponde `SERVER_MISCONFIGURED` se mancano. Il nuovo modulo applica la stessa regola: senza configurazione non c'è nessun mittente di ripiego.
- **Lacune 007/010 chiuse in 011:**
  - `service_role` non poteva cambiare stato → RPC admin auditata;
  - mancava la conservazione → funzione di purge;
  - le notifiche non erano tracciate → colonne di esito.

## 2. Decisioni approvate applicate

| Decisione del titolare | Attuazione |
| --- | --- |
| Progetto Supabase `jzluttmlyailndrhmedh` | migrazioni scritte per quel progetto, **non applicate** |
| Tabella formativa separata | nessuna scrittura su `public.leads`; nessun trigger |
| Sezione Formazione in LS CRM, nessun nuovo gestionale | `/crm/formazione` nel CRM esistente, stessa autenticazione |
| Conservazione: 90 giorni per le richieste non convertite, 24 h per i dati antispam | `formation_intake_purge()`; job `pg_cron` in un file separato |
| Notifiche transazionali via Resend | `formationNotify.server.mjs`, attivabile con un secondo interruttore |
| Nessun nuovo costo | `pg_cron` incluso nel piano; Resend esistente; nessuna dipendenza nuova |

### Conferma definitiva del titolare (2026-12-15, dopo il collaudo)

Politica di conservazione per l'MVP **confermata come implementata**: richieste non convertite 90 giorni; dati antispam 24 ore; corsisti iscritti secondo le finalità contrattuali e amministrative. L'indicazione di 180 giorni arrivata da un'altra sessione è stata **respinta dal titolare** e non è stata applicata.

## 3. File modificati e commit

**Sito — `4d65d767`**

| File | Contenuto |
| --- | --- |
| `docs/formation/LSWA-ACADEMY-011_crm-migration.sql` | Stati `pending/contacted/converted/declined/closed`; colonne `admin_note`, `updated_at` e notifiche; tabella `formation_intake_events` (audit); RPC `formation_intake_admin_update` e `formation_intake_record_notification` (solo `service_role`); `formation_intake_purge()` (`SECURITY DEFINER`, nessun ruolo API) |
| `docs/formation/LSWA-ACADEMY-011_pg-cron.sql` | `CREATE EXTENSION pg_cron` + job giornaliero 03:17 UTC (gate separato) |
| `docs/formation/LSWA-ACADEMY-011_rollback.sql` | Ripristino del contratto 007 |
| `docs/formation/LSWA-ACADEMY-011_acceptance.sql`, `LSWA-ACADEMY-011_run.sh` | Collaudo su PostgreSQL 17 usa-e-getta |
| `tests/formationDb.integration.mjs` | Reset con `CASCADE`; nuovo test di registrazione delle notifiche, saltato se 011 è assente |

**Sito — `6ac646e3`**

| File | Contenuto |
| --- | --- |
| `src/pages/formazione.astro` | Form reale con i campi percorso, profilo, organizzazione (azienda o ente), nome, email, obiettivo facoltativo, presa visione dell'informativa e honeypot. Validazione accessibile. In anteprima i dati di prova sono precompilati e la scrittura viene intercettata. In produzione il form compare solo con `FORMATION_INTAKE_ENABLED=true` |
| `src/lib/formationNotify.server.mjs` | Avviso interno + conferma al richiedente; idempotenza per richiesta; solo testo semplice; codici errore |
| `src/lib/formationIntake.server.mjs` | `notify` facoltativo, eseguito solo su `accepted`; la risposta 202 non dipende dall'email |
| `src/lib/formationLead.mjs` | Aziende ed enti devono indicare l'organizzazione |
| `src/pages/api/formazione/interesse.ts` | Notifiche cablate con `FORMATION_NOTIFICATIONS_ENABLED`; esito registrato via RPC |
| `tests/formationNotify.test.mjs`, `tests/formationLead.test.mjs` | Test con Resend simulato |
| `.env.example` | Solo i nomi delle nuove variabili |

**CRM — `10b1ecc`, [PR #109](https://github.com/LucaSannadesign/ls-crm/pull/109), in bozza**

| File | Contenuto |
| --- | --- |
| `src/pages/crm/formazione.astro` | Elenco con filtri per stato e corso. Mostra: esito delle notifiche, giorni alla cancellazione, cambio stato e nota |
| `src/pages/api/formazione/update.ts` | Controllo CSRF → `requireUser` → validazione → RPC auditata |
| `src/lib/formation.ts` | Funzioni pure testabili |
| `src/layouts/CRMLayout.astro` | Voce di menu «Formazione» |
| `tests/formation.test.ts` | 9 test, compreso l'isolamento dai flussi commerciali |

## 4. Test e risultati

| Verifica | Esito |
| --- | --- |
| Suite 010 sul cluster PG 17.11 usa-e-getta (contratto pre-011) | PASS 010-01…07; integrazione 9 pass, 1 skip atteso |
| Suite 011: migrazione, 011-01…05, rollback (011-06), riapplicazione, integrazione | PASS; integrazione 10/10 |
| Mutazioni 011 (purge eseguibile da `service_role`, UPDATE su `email`, EXECUTE ad `authenticated`, DELETE sull'audit, notifica registrabile due volte, purge che cancella le convertite) | **6/6 rilevate** |
| Test unitari formazione del sito | 43/43 |
| `npm run test:unit` (sito) | 157/157 |
| `npm run build` (sito) | exit 0 |
| `npx astro check` (sito) | 2 errori **preesistenti** fuori perimetro (`mappa-del-sito.astro:21`, `ion-flow.ts:94`), nessuno nuovo |
| Form in locale (`PREVIEW_SANDBOX=1`) | Validazione e messaggi per campo; focus sul primo errore; profili B2B esclusi per «collaborazioni»; invio intercettato (`preview:true`) |
| Responsive | Nessuno scroll orizzontale a 390, 430, 768, 1024 e 1440 px |
| Contrasto | Bordo di errore 9,50:1; testo di errore 13,70:1; testo secondario 6,82:1; campi e pulsante alti 52 px |
| LS CRM `npm test` | 949/949 |
| LS CRM `npm run check` | 0 errori, 0 warning |
| LS CRM `npm run build` | exit 0 |
| LS CRM in locale senza credenziali | `GET /crm/formazione` → 503 (fail-closed); POST cross-site → 403; POST senza sessione → 302 `/login` |
| Anteprima Vercel sito `dpl_DpkHdE9xqRPPRdgd9PUSjJ4NFRtq` (commit `6ac646e3`, target preview) | READY; `/formazione` 200, `noindex, nofollow`, form reale in modalità anteprima (`data-mode="preview"`, informativa `demo-v1`), ancora `/privacy#formazione`, honeypot presente |
| Anteprima Vercel CRM `dpl_6BsfoE6UNEdzWKeqteKvkbLhF7Rj` (commit `10b1ecc`) | READY; `/crm/formazione` senza sessione → pagina di login (autenticazione applicata) |
| **NOT RUN** | Pagina CRM autenticata (serve un login reale); migrazione e `pg_cron` su Supabase reale (gate); invio Resend reale (gate) |

## 5. Problemi riscontrati e risolti

- Rollback: un riferimento statico a `cron.job` non si analizza dove `pg_cron` manca. Corretto con SQL dinamico.
- Il reset dei test di integrazione falliva per la FK dell'audit. Corretto con `TRUNCATE ... CASCADE`.
- Un errore di invio su `privacy` (versione dell'informativa cambiata) veniva confuso con la casella non spuntata. Ora il messaggio chiede di ricaricare la pagina.
- Il bordo rosso di errore non si applicava per specificità CSS. Corretto e verificato.

## 6. Rischi residui

- **Abuso della conferma.** La conferma va all'indirizzo inserito nel form. Il rischio è limitato da tre fattori:
  - rate limit di 5 richieste ogni 10 minuti per IP;
  - deduplica per corso+email, quindi al massimo 4 conferme per indirizzo;
  - la conferma non contiene testo libero del richiedente.
  
  Valutare Turnstile se emergono abusi (gratuito, ma è una nuova integrazione).
- Il rate limit per IP penalizza le reti con NAT condiviso: 5 richieste ogni 10 minuti.
- `UNIQUE(course,email)` non distingue le edizioni dello stesso corso.
- Le variabili `import.meta.env` lato server vengono incorporate al build. Dopo ogni modifica alle variabili d'ambiente serve un nuovo deploy, come per gli altri endpoint esistenti.
- Richieste convertite (corsisti iscritti): escluse dalla cancellazione automatica; conservazione secondo le finalità contrattuali e amministrative applicabili (decisione del titolare, 2026-12-15).
- La migrazione non è versionata in `ls-crm/db/`: la fonte unica resta `docs/formation/` del sito, per evitare una seconda copia divergente.

## 7. Rollback

- **Codice sito:** `git revert 6ac646e3` (form e notifiche); la migrazione è solo documentazione.
- **Produzione invariata finché non c'è un rilascio:** `FORMATION_INTAKE_ENABLED` e `FORMATION_NOTIFICATIONS_ENABLED` non sono impostate, quindi il form non compare e non parte nessuna email.
- **CRM:** chiudere la Draft PR #109 senza merge. La pagina è visibile solo con login e allowlist.
- **Database, se applicata in futuro:** `LSWA-ACADEMY-011_rollback.sql`, che toglie anche il job `pg_cron` se presente. Collaudato in locale (011-06).

## 8. Gate umani aperti (HUMAN_GATE_REQUIRED)

1. Applicare 007 e poi 011 su `jzluttmlyailndrhmedh` (migrazione Production).
2. Abilitare `pg_cron` e pianificare la purge.
3. Pubblicare l'informativa privacy per la formazione (attività 013) con l'ancora `/privacy#formazione`. Deve indicare la conservazione di 90 giorni e 24 ore e la base giuridica, poi va fissata `FORMATION_NOTICE_VERSION`.
4. Impostare in Production le variabili `FORMATION_*` e attivare `FORMATION_INTAKE_ENABLED`.
5. Attivare `FORMATION_NOTIFICATIONS_ENABLED`, che abilita gli invii reali. Prima serve un invio canary verso un indirizzo di Luca.
6. Merge della PR #109 di ls-crm e del branch del sito; deploy di produzione.
