# LSWA-ACADEMY-010 — Database e collaudo

| Campo | Valore |
| --- | --- |
| Attività | LSWA-ACADEMY-010 — Database e collaudo |
| Data | 2026-12-15 |
| Branch | `feature/lswa-academy-005-formazione` (base `4f63e800`) |
| Commit | `a8a360ae` (push il 2026-12-15, build di anteprima Vercel `success`) |
| Ambiente | PostgreSQL 17.11 locale, cluster usa-e-getta (solo socket Unix, nessuna porta TCP), eliminato a fine prova |
| Database di produzione | **non toccato** (solo lettura dei metadati di progetto: versione Postgres) |
| Stato di accettazione | **ACCETTATO (collaudo locale)**: database e API Supabase verificati su ambienti usa-e-getta; nessun ambiente remoto coinvolto |

## 1. Analisi iniziale

- Lo schema proposto è in `LSWA-ACADEMY-007_intake-review.sql`. Prevede:
  - una coda `formation_intake` separata da `public.leads` (nessun trigger, nessuna scrittura sul CRM commerciale);
  - un rate limit persistente in `formation_intake_rate`;
  - la RPC `formation_intake_submit`, `SECURITY INVOKER` con `search_path` vuoto;
  - RLS attiva senza policy e privilegi minimi per `service_role`.
- Il test `008` esisteva nel branch, ma non c'era evidenza che fosse mai stato eseguito. Lo stesso file dichiarava ancora da fare i test di concorrenza multi-sessione e quelli sulle API Supabase.
- Il progetto Supabase LS Web Agency (`jzluttmlyailndrhmedh`) gira su **PostgreSQL 17.6.1**. Anche l'altro progetto dell'organizzazione è su PG17. Le funzioni usate (`date_bin`, `gen_random_uuid`, `ON CONFLICT ... DO UPDATE ... WHERE`) sono disponibili da PG14.

## 2. Verifica preventiva delle quote

| Opzione | Costo | Esito |
| --- | --- | --- |
| Cluster locale isolato | 0 € | **scelto**: PostgreSQL 17 già installato, nessun download |
| GitHub Actions | 0 € per repository pubblici su runner standard (documentazione GitHub; billing dell'account non verificato) | non usato: richiede push, soggetto ad approvazione |
| Nuovo progetto Supabase di test | piano Free: limite di 2 progetti attivi, l'organizzazione ne ha già 2 attivi (inferenza: piano non verificato) | non usato |
| Supabase Branching | a pagamento | escluso |
| Stack Supabase locale (Docker) | 0 € | **usato dopo approvazione del titolare** per il test API reale (§4bis); scaricati circa 3,4 GB di immagini ufficiali `public.ecr.aws/supabase/*` |

## 3. File aggiunti (nessun commit)

| File | Scopo |
| --- | --- |
| `docs/formation/LSWA-ACADEMY-010_supabase-bootstrap.sql` | riproduce ruoli `anon`, `authenticated`, `service_role` (BYPASSRLS), `authenticator` (NOINHERIT) e i privilegi di default **ostili** di Supabase (GRANT ALL automatico sugli oggetti nuovi in `public`) |
| `docs/formation/LSWA-ACADEMY-010_acceptance.sql` | definizione della RPC, matrice dei ruoli attraverso il percorso PostgREST (`authenticator` → `SET LOCAL ROLE`), validazione lato DB, limiti di `service_role`, persistenza |
| `tests/formationDb.integration.mjs` | concorrenza reale (25 sessioni sulla stessa barriera) e handler `handleFormationIntake` collegato al database; **SKIP** automatico senza database usa-e-getta |
| `tests/formationSupabase.integration.mjs` | test API reali `supabase-js` → Kong → PostgREST → Postgres su stack Supabase **locale**; rifiuta qualsiasi URL non loopback (SKIP) |
| `docs/formation/LSWA-ACADEMY-010_run.sh` | esecuzione completa e riproducibile: crea il cluster, esegue tutto, lo distrugge; utilizzabile anche in CI con un server PG17 usa-e-getta |

Nessun file applicativo modificato. Commit `a8a360ae`. Comando: `bash docs/formation/LSWA-ACADEMY-010_run.sh`.

## 4. Test eseguiti e risultati

| ID | Area | Verifica | Esito |
| --- | --- | --- | --- |
| 008-a | Autorizzazioni | RLS attiva su entrambe le tabelle; nessun privilegio ad `anon`/`authenticated` nonostante i default ostili | PASS |
| 008-b | Persistenza, dedupe, rate | accettata → duplicata → altro corso accettato → limite a 5 → B2B invalido con rollback del contatore | PASS |
| 010-01 | Sicurezza RPC | `SECURITY INVOKER`, `search_path` bloccato, `VOLATILE`, nessun trigger o policy, nessun `EXECUTE` ad anon/authenticated/PUBLIC | PASS |
| 010-02 | Autorizzazioni | `authenticator` senza accesso diretto alle tabelle | PASS |
| 010-03 | Autorizzazioni (anon) | RPC, lettura e scrittura negate | PASS |
| 010-04 | Autorizzazioni (utente autenticato) | RPC e lettura negate a qualsiasi account loggato | PASS |
| 010-05 | Validazione DB | 13 input invalidi respinti dai vincoli (corso, profilo, email maiuscola o con spazi o troppo lunga, nome, organizzazione, obiettivo, versione informativa, chiave rate, B2B con profilo privato, NULL), nessuna scrittura parziale | PASS |
| 010-06 | Autorizzazioni (service_role) | UPDATE e DELETE negati su coda e contatori | PASS |
| 010-07 | Persistenza | righe e contatore presenti dopo il commit in una nuova sessione; corsisti ed enti salvati con il proprio profilo | PASS |
| INT-1 | Concorrenza + rate | 25 sessioni simultanee, stesso IP → esattamente 5 accettate, 20 limitate | PASS |
| INT-2 | Concorrenza + dedupe | 25 sessioni simultanee, stessa email e corso → 1 riga, 24 duplicati | PASS |
| INT-3 | Concorrenza mista | stesso IP e stessa email → 1 / 4 / 20 | PASS |
| INT-4 | Handler → DB | email e nome normalizzati; IP mai salvato in chiaro (solo HMAC a 64 caratteri esadecimali) | PASS |
| INT-5 | Handler → DB | risposta del duplicato identica a quella dell'accettazione (nessuna enumerazione), una sola riga | PASS |
| INT-6 | Handler → DB | ente salvato con organizzazione; ente con profilo privato → 422 | PASS |
| INT-7 | Handler → DB | honeypot e payload invalido non raggiungono il database (0 righe, 0 contatori) | PASS |
| INT-8 | Handler → DB | 10 richieste parallele dallo stesso IP → 5 × 202, 5 × 429 con `Retry-After: 600` | PASS |
| INT-9 | Gestione errori | errore del database → 503 generico, nessun dettaglio esposto | PASS |
| STAB | Stabilità | suite di integrazione ripetuta 10 volte | 10/10 PASS |
| REG | Regressioni | `npm run test:unit` | 157/157 PASS |

### Controllo di efficacia dei test (mutation testing)

Ogni mutazione è stata applicata a un database ricreato da zero. Esito atteso: la suite deve **fallire**.

| Mutazione | Rilevata da | Esito |
| --- | --- | --- |
| M1 rate limit non atomico (leggi poi scrivi) | INT-1, INT-3, INT-8 | rilevata |
| M2 `GRANT EXECUTE` sulla RPC ad `anon` | 010-01 | rilevata (**dopo correzione del test**, vedi §5.1) |
| M3 vincolo di deduplica rimosso | INT-2, INT-3, INT-5 | rilevata |
| M4 `GRANT EXECUTE` a PUBLIC | 010-01 | rilevata |
| M5 `GRANT SELECT` della coda ad `anon` | 010-03 | rilevata |
| M6 RPC trasformata in `SECURITY DEFINER` | 010-01 | rilevata |

## 4bis. Test API Supabase reali (stack locale)

Ambiente: `supabase start` (CLI 3.6.0), progetto usa-e-getta `lswa-academy-010` con porte 5542x, solo db + PostgREST + Kong. Immagini: Postgres **17.12.0.006**, PostgREST **v16.7**, Kong 2.8.1. Schema 007 applicato come `postgres`, che qui **non è superuser**, come in cloud. Default privileges Supabase attivi (27 regole, `auto_expose_new_tables` predefinito `true`). Lo stack `pd-iso` (PreventivoDentale), fermo, non è stato toccato.

| ID | Verifica | Esito |
| --- | --- | --- |
| API-1 | chiave secret: `rpc()` restituisce `'accepted'` poi `'duplicate'`, esattamente le stringhe attese da `interesse.ts` | PASS |
| API-2 | 25 chiamate API concorrenti, stesso IP → 5 accettate, 20 `rate_limited` | PASS |
| API-3 | 25 chiamate API concorrenti, stessa email → 1 riga | PASS |
| API-4 | chiave publishable (anon): RPC, lettura e scrittura su entrambe le tabelle → `42501`, nessuna riga | PASS |
| API-5 | token di utente autenticato (firmato con la chiave dello stack) → `42501` | PASS |
| API-6 | chiave secret: update e delete via REST → `42501` (coda in sola aggiunta) | PASS |
| API-7 | dato invalido che raggiunge l'API → `23514`, nessun contatore residuo | PASS |
| API-8 | handler costruito come `interesse.ts` + `supabase-js`: accettata, duplicato indistinguibile, impresa salvata con organizzazione, IP non salvato | PASS |
| API-9 | handler, 10 richieste parallele dallo stesso IP → 5 × 202, 5 × 429 | PASS |
| API-10 | chiave publishable configurata per errore come chiave server → 503 e nessuna riga (fallisce in modo chiuso) | PASS |
| STAB | suite API ripetuta 5 volte | 5/5 PASS |
| MUT | controprova: `GRANT SELECT` della coda ad `anon` → API-4 fallisce; permesso revocato, suite di nuovo 10/10 | rilevata |
| GUARD | URL non locale (`https://example.supabase.co`) → suite in SKIP, nessuna chiamata | PASS |

Chiusura: `supabase stop --no-backup` (container e volume di `lswa-academy-010` eliminati, verificato), file temporaneo delle chiavi eliminato, Docker Desktop richiuso come era prima.

Nota di trasparenza: durante l'ispezione della configurazione di Kong un filtro di oscuramento incompleto ha mostrato nell'output della sessione le **chiavi demo locali** della CLI Supabase. Sono pubbliche, identiche su ogni installazione (emittente `supabase-demo`), e valide solo per lo stack locale, ora distrutto. Nessuna credenziale reale è stata letta né esposta.

## 5. Problemi rilevati

1. **Il test aveva una lacuna, ora corretta.** Concedere `EXECUTE` sulla RPC ad `anon` non faceva fallire nulla: la chiamata veniva comunque bloccata dai permessi sulle tabelle, e il test considerava valido qualsiasi rifiuto. Ora 010-01 controlla direttamente il catalogo dei permessi, così entrambe le barriere sono verificate in modo indipendente.
2. **Livello API Supabase: verificato in locale** (§4bis). Resta non osservato il comportamento del progetto cloud, per scelta: nessuna modifica al database reale senza autorizzazione. Differenze residue rispetto al cloud: versione patch di Postgres (17.12 locale, 17.6 in cloud) e assenza del pooler Supavisor, non usato da PostgREST per le chiamate RPC.
3. **`service_role` non può aggiornare lo stato delle richieste.** È corretto per l'endpoint pubblico, ma la gestione amministrativa (011) avrà bisogno di una RPC dedicata con permessi propri.
4. **Nessuna pulizia automatica.** I contatori del rate limit e le richieste si accumulano. La retention (24 ore per i contatori, 90 giorni per le richieste, come proposto in 007) va approvata e implementata in 011/013.

## 6. Rischi residui

- Basso: comportamento verificato su stack locale e non sul progetto cloud; l'applicazione della migrazione in cloud resta soggetta ad approvazione (`HUMAN_GATE_REQUIRED`).
- Nota: la CLI Supabase scarica anche le immagini dei servizi esclusi (`realtime`, `storage-api`); i circa 3,4 GB restano nella cache Docker e sono rimovibili dal titolare con `docker image prune`.
- Basso: rate limit per solo IP, 5 richieste ogni 10 minuti. Più persone di uno stesso ufficio o di una scuola dietro lo stesso NAT possono essere limitate. Accettabile per un MVP a bassa frequenza.
- Basso: il vincolo `UNIQUE (course, email)` impedisce una nuova manifestazione di interesse per edizioni successive. Già annotato in 007, andrà introdotta la dimensione "edizione".
- Scelta del progetto Supabase che ospiterà la coda (`FORMATION_SUPABASE_URL`): decisione aperta per 011.

## 7. Rollback

Nessuna modifica a database reali, configurazioni o codice applicativo. Per annullare: `git revert a8a360ae`. Prima del commit:

```bash
rm docs/formation/LSWA-ACADEMY-010_supabase-bootstrap.sql docs/formation/LSWA-ACADEMY-010_acceptance.sql \
   docs/formation/LSWA-ACADEMY-010_run.sh tests/formationDb.integration.mjs tests/formationSupabase.integration.mjs
```

Il cluster di test è stato fermato ed eliminato. Nessun processo Postgres di test resta attivo.

## 8. Prossimi passi

1. Test API reale: **completato** su stack locale (§4bis).
2. In 011: RPC amministrativa per lo stato delle richieste, job di retention, scelta del progetto Supabase.

## 9. Archiviazione

Da salvare in Drive in `LSWA Academy / 03 - Sito e piattaforma`. Stato indicato nel riepilogo della sessione.
