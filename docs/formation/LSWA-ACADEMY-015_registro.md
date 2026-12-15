# LSWA-ACADEMY-015 — Collaudo complessivo e piano di rilascio

| Campo | Valore |
| --- | --- |
| Attività | LSWA-ACADEMY-015 — collaudo complessivo, regressione, anteprima, piano di rilascio e rollback |
| Data | 2026-12-15 |
| Branch sito | `feature/lswa-academy-005-formazione` — 013 in `0eda7eb6`, 015 nel commit successivo |
| Branch CRM | `LucaSannadesign/ls-crm` · `feat/lswa-academy-011-formazione` — `10b1ecc`, Draft PR #109 |
| Produzione | **non toccata**. Lettura metadati Supabase: progetto `ACTIVE_HEALTHY`, regione `eu-west-1`, PostgreSQL 17.6 |
| Stato di accettazione | **PRONTO PER IL RILASCIO — IN ATTESA DEI GATE UMANI** (piano §1, passi 1–8) |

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
