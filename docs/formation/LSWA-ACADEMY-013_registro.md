# LSWA-ACADEMY-013 — SEO, accessibilità e privacy

| Campo | Valore |
| --- | --- |
| Attività | LSWA-ACADEMY-013 — informativa privacy, navigazione, SEO, accessibilità |
| Data | 2026-12-15 |
| Branch | `feature/lswa-academy-005-formazione` (commit indicato nel registro su Drive e in `git log`) |
| Produzione | **non toccata**: nessun merge, nessun deploy, nessuna variabile modificata |
| Stato di accettazione | **ACCETTATO (collaudo locale e anteprima) — PUBBLICAZIONE BLOCCATA DA GATE** (testo informativa da approvare, merge, deploy) |

## 1. Analisi iniziale

- `/formazione` era `noindex, nofollow` **in ogni ambiente**, anche in produzione: in produzione non sarebbe mai stata indicizzata.
- La pagina non compariva in menu, footer, `sitemap.xml` né `/mappa-del-sito`.
- `/privacy` non aveva la sezione `#formazione` a cui rimanda la casella del modulo; la conservazione era generica («per il tempo necessario»).
- La versione dell'informativa dipendeva dalla variabile `FORMATION_NOTICE_VERSION`: modulo e API potevano disallinearsi dal testo pubblicato.
- Nell'informativa, in tema scuro, i link `text-primary` (#1f5a54 su #0d0f11) avevano contrasto **2,42:1**, sotto il minimo WCAG 1.4.3 (4,5:1).

## 2. Decisioni del titolare applicate

Conservazione confermata il 2026-12-15: richieste non convertite **90 giorni**, dati antispam **24 ore**, corsisti iscritti secondo finalità contrattuali e amministrative. L'indicazione di 180 giorni arrivata da un'altra sessione è stata respinta dal titolare e non applicata.

## 3. File modificati

| File | Modifica |
| --- | --- |
| `src/lib/formationNotice.mjs` (nuovo) | Costante unica `FORMATION_NOTICE_VERSION = 'formazione-2026-12'` |
| `src/pages/privacy.astro` | Sezione 8 `#formazione`: dati, finalità, base giuridica (art. 6.1.b; 6.1.f per l'antispam), nessun marketing, conferimento, impronta IP cifrata, conservazione 90 gg / 24 h / iscritti, fornitori (Supabase UE-Irlanda, verificato `eu-west-1`; Vercel; Resend), nessuna decisione automatizzata, diritti e reclamo al Garante. Data di aggiornamento, pulsante di accesso rapido, correzione contrasto dei link solo in tema scuro |
| `src/pages/formazione.astro` | Versione informativa dalla costante; `robots` indicizzabile solo fuori dalle anteprime |
| `src/pages/api/formazione/interesse.ts` | Versione informativa dalla costante (non più da env) |
| `src/navigation.ts`, `src/components/c3/C3Footer.astro` | Voce «Formazione» in menu (desktop e mobile) e footer |
| `src/pages/sitemap.xml.ts`, `src/pages/mappa-del-sito.astro` | `/formazione` inclusa |
| `.env.example` | Rimossa `FORMATION_NOTICE_VERSION` (ora nel codice) |
| `tests/formationRelease.test.mjs` (nuovo) | 4 test statici: versione unica, sezione privacy, link e sitemap, robots per ambiente |

Canonical `/formazione` invariato. Nessuno slug, redirect o regola `robots.txt` modificati. Il PDF del catalogo resta `noindex` via `vercel.json`.

## 4. Test e risultati

| Test | Esito |
| --- | --- |
| `node --test tests/formation*.test.mjs` | 47/47 |
| `npm run test:unit` | 157/157 |
| `npm run build` | exit 0; `sitemap.xml` generata contiene `/formazione` |
| `npx astro check` | 2 errori preesistenti ed estranei, nessuno nuovo |
| Dev locale, modalità produzione | `/formazione`: `robots index, follow`, «Modulo non disponibile», link `aria-current="page"` in header e menu mobile, link nel footer |
| Header 1024 px | sette elementi su una riga, nessuna sovrapposizione; sotto 1024 px subentra il menu mobile con la voce «Formazione» |
| Overflow orizzontale | nessuno su `/formazione`, `/privacy`, `/mappa-del-sito` a 390, 430, 768, 1024, 1440 px |
| Contrasto link informativa | scuro 2,42 → **11,27:1**; chiaro 7,93:1 invariato |
| `/privacy#formazione` | ancora raggiunta, titolo visibile sotto l'header (`scroll-mt-24`) |

Anteprima Vercel: vedi registro 015 (stesso push).

## 5. Rischi residui

- Il testo della sezione 8 è una **bozza tecnica coerente con il funzionamento reale, non un parere legale**: EXTERNAL_CHECK_REQUIRED per la revisione privacy prima della pubblicazione.
- Vercel e Resend sono fornitori statunitensi: la base dei trasferimenti (DPA, clausole contrattuali o adesione al Data Privacy Framework) va confermata sugli account in uso.
- Una modifica futura del testo della sezione 8 richiede di cambiare anche `formationNotice.mjs`, altrimenti le prese visione non distinguono le versioni.

## 6. Rollback

`git revert` del commit 013. Nessun effetto su database o variabili d'ambiente.

## 7. Gate aperti

1. Approvazione del testo dell'informativa, sezione 8.
2. Merge e deploy di produzione (passo 6 del piano 015): rendono la pagina indicizzabile e pubblicano l'informativa.
