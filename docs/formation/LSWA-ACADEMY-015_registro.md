# LSWA-ACADEMY-015 — Collaudo complessivo e piano di rilascio

| Campo | Valore |
| --- | --- |
| Attività | LSWA-ACADEMY-015 — collaudo complessivo, regressione, anteprima, piano di rilascio e rollback |
| Data | 2026-12-15 |
| Branch sito | `feature/lswa-academy-005-formazione` — 013 in `0eda7eb6`, 015 nel commit successivo |
| Branch CRM | `LucaSannadesign/ls-crm` · `feat/lswa-academy-011-formazione` — `10b1ecc`, Draft PR #109 |
| Produzione | **non toccata**. Lettura metadati Supabase: progetto `ACTIVE_HEALTHY`, regione `eu-west-1`, PostgreSQL 17.6 |
| Stato di accettazione | **PRONTO PER IL RILASCIO — passo 1 (snapshot) eseguito; passi 2–8 in attesa dei gate umani** |

## 1. Analisi iniziale

Mancavano: una verifica eseguibile in produzione dopo la migrazione, un ordine di rilascio che non esponga mai un modulo senza database o email senza modulo, la misura della divergenza da `main` e lo stato dei controlli della PR del CRM.

## 2. File

| File | Contenuto |
| --- | --- |
| `docs/formation/LSWA-ACADEMY-015_post-migration-check.sql` (nuovo) | Query **di sola lettura** sul catalogo, 11 controlli `ok`: tabelle, RLS, nessuna policy, nessun trigger, privilegi negati a anon/authenticated, RPC per service_role, purge non invocabile, niente DELETE né riscrittura email, vincolo di stato 011, nessun collegamento a `public.leads`. Nessun dato personale letto |
| `docs/formation/LSWA-ACADEMY-011_run.sh` | Esegue il check 015 sul cluster usa e getta dopo la riapplicazione di 011 ed esce con errore se un controllo è falso |
| `docs/formation/LSWA-ACADEMY-015_piano-rilascio.md` (nuovo) | Ordine di rilascio in 9 passi con gate, smoke test di produzione A/B/C, rollback per passo e completo, punti non tecnici da approvare |

## 3. Collaudo complessivo eseguito

| Area | Test | Esito |
| --- | --- | --- |
| Sito | `npm run test:unit` | 157/157 |
| Formazione | `node --test tests/formation*.test.mjs` | 47/47 |
| Database | suite 008 → 010 → 011 → rollback 011-06 → riapplicazione → check 015 → integrazione | tutti PASS; check 015: 11/11 `t`; integrazione 10/10 |
| Database | mutation test 011 M1–M6 (sessione 011) | 6/6 rilevate |
| Build | `npm run build` | exit 0 |
| Tipi | `npx astro check` | 2 errori preesistenti ed estranei |
| Regressione | diff del branch rispetto a `main` limitato a file della formazione, navigazione, footer, sitemap, privacy | `/contatti`, `/mini-analisi`, API commerciali e `public.leads` non toccati |
| Integrazione | branch vs `origin/main` | 0 commit indietro, merge senza conflitti |
| CRM | PR #109: test, Vercel, GitGuardian | pass |
| CRM | build Cloudflare `mail-hub-imap-tls-probe` | fail, **preesistente**: fallisce su tutte le PR #102–#109, la PR non tocca worker né wrangler |
| Anteprima | Vercel `dpl_FT38NyyAgghtCvUXbDhjnQSRwcn6` (sha `644d99a7`) | READY. `/formazione` 200 con `X-Robots-Tag: noindex, nofollow`, `data-notice-version="formazione-2026-12"`, link `/privacy#formazione`, voce di menu e footer; `/privacy` con sezione 8, versione, 90 giorni / 24 ore; `sitemap.xml` con `/formazione` (in anteprima `noindex`) |

**NON ESEGUITI** (richiedono gate o credenziali): migrazione su `jzluttmlyailndrhmedh`; `pg_cron` reale; pagina CRM con login reale; invio Resend reale; smoke test di produzione. Il check 015 non è stato sottoposto a mutation test proprio; i casi che copre coincidono con quelli già provati dalle mutazioni 011.

## 4. Rischi residui

- La migrazione 007 + 011 in produzione non è stata provata su una copia del database reale: il collaudo usa un cluster PostgreSQL 17 con il bootstrap dei ruoli Supabase. Il check 015 serve a confermarla subito dopo.
- Il passo 6 (merge e deploy) pubblica pagina e informativa nello stesso momento: il testo deve essere approvato prima.
- Il deploy di produzione del sito include tutto ciò che è su `main` in quel momento: va controllato che `main` non abbia altre modifiche non rilasciate.

## 5. Rollback

Piano 015 §3. Rollback di emergenza: togliere `FORMATION_INTAKE_ENABLED` e `FORMATION_NOTIFICATIONS_ENABLED` e fare un redeploy.

## 6. Gate aperti (HUMAN_GATE_REQUIRED)

Passi 1–8 del piano: snapshot, migrazione 007 + 011, `pg_cron`, merge e deploy del CRM, variabili di produzione, merge e deploy del sito (pubblicazione), attivazione del modulo, attivazione delle email con canary.

## 7. Snapshot pre-change — passo 1 del piano (2026-12-15, approvato da Luca)

Solo lettura. Nessuna modifica, nessun valore di variabili o credenziali letto o riportato.

| Risorsa | Stato rilevato | Uso nel rollback |
| --- | --- | --- |
| Sito — progetto Vercel `lswebagency2025` (`prj_xoDcJ5oaxNBVjZ3JdLEACbKk1Sst`) | produzione = `dpl_BkECyw2tfSomrkHr6CwYFfYAZ9ev`, READY, da `main` `ba0fe185`; precedente `dpl_8i1gE6dNobxRUbxujPA4L7udLDru` (`fb0d2314`) | Instant Rollback a `dpl_BkECyw2tfSomrkHr6CwYFfYAZ9ev` dopo il passo 6 |
| Branch sito | basato su `ba0fe185`, la stessa revisione in produzione: il deploy del passo 6 porterà solo i commit della formazione | — |
| CRM — progetto Vercel `ls-crm` (`prj_GmZ3MYFn3KSMBH0hh7mz41oMyvdl`) | produzione = `dpl_6CWZsoEjvjVtNoRJ8qGRU8HtuGU2`, READY, da `main` `b8696c5`, base della PR #109; precedente `dpl_6z9feW1Ep8onQgXf7sz3KVWAE4aY` | Instant Rollback a `dpl_6CWZsoEjvjVtNoRJ8qGRU8HtuGU2` dopo il passo 4 |
| Variabili di produzione del sito (solo nomi, via CLI) | **nessuna `FORMATION_*`**. Presenti `MAIL_FROM`, `MAIL_TO`, `RESEND_API_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE`, `PUBLIC_SUPABASE_ANON_KEY` | il modulo resta spento finché i flag non vengono impostati |
| Accesso API alle variabili | l'API Vercel via MCP risponde 403 all'elenco; la CLI elenca solo i nomi (valori cifrati) | — |
| Supabase `jzluttmlyailndrhmedh` | `ACTIVE_HEALTHY`, `eu-west-1`, PostgreSQL 17.6, organizzazione su piano **Free** | — |
| Tabelle `formation_*` | **assenti**: 007 non ancora applicata. 20 tabelle in `public`, tutte con RLS attiva | il rollback 011 + drop 007 riporta a questo stato |
| Migrazioni registrate | 35, ultima `20261204185959 control_plane_continuity_runner_role_20261204`; nessuna della formazione | — |
| `pg_cron` | disponibile, non installato (rilevato in 011) | — |
| **Backup** | **non disponibili**: la documentazione Supabase indica backup giornalieri solo per i piani Pro, Team ed Enterprise e PITR come add-on a pagamento; per il piano Free raccomanda un `supabase db dump` periodico | vedi nota sotto |

**Conseguenza per il passo 2.** 007 e 011 creano solo oggetti nuovi e non modificano tabelle esistenti, quindi il rollback SQL collaudato basta a tornare allo stato attuale. Non esiste però una rete di sicurezza per errori imprevisti. **Prima del passo 2 serve un dump logico** fatto da Luca, a costo zero, con la CLI già installata (`supabase` 3.6.0, `pg_dump` 17.11):

```
supabase db dump --linked -f <cartella-sicura-fuori-dal-repo>/lswa-pre-007-schema.sql
supabase db dump --linked --data-only -f <cartella-sicura-fuori-dal-repo>/lswa-pre-007-data.sql
```

Il dump dei dati contiene dati personali (lead, messaggi): va tenuto fuori dal repository, cifrato o in un archivio ad accesso riservato, e cancellato quando non serve più.
