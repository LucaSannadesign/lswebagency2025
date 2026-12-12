# LS Web Agency — Commercial Roadmap

Aggiornamento: 2026-12-12. Obiettivo: richieste qualificate e fatturato sul mercato nazionale italiano, senza nuovi costi fissi. Decisione Luca 12/12: strategia nazionale prioritaria; mercato locale secondario, nessuna nuova pagina territoriale o modifica alle esistenti senza validazione separata.
Procedura: [.agents/skills/ls-commercial-growth/SKILL.md](.agents/skills/ls-commercial-growth/SKILL.md).

## Stato operativo
| ID | Fase | Stato | Evidenza / prossimo passo |
|---|---|---|---|
| C01 | Consolidamento SEO tecnico | DONE | PR #61–62; run 48965903730: 94 URL, zero anomalie al collaudo. Non ripetere audit salvo regressioni. |
| C02 | Correzioni commerciali e prezzi | DOING | PR #64 aperta; build Vercel e Netlify SUCCESS; preview Vercel dpl_4DQ2iK5g4tAh7FciUXc8Kf7BCPnD READY, SHA 6bb6501. HTTP 200 su cinque servizi fiscali, audit e SEO; dicitura corretta nei cinque servizi e offerta SEO zero rimossa. Importi invariati. Restano gate merge/produzione e verifica live. |
| C03 | Acquisizione lead | TODO | Controllare endpoint contatti e mini-analisi, test controllato CRM/email, verifica ricezione e deduplicazione; codice con fallback non equivale a test reale. |
| C04 | Ricerca domanda e concorrenza | DOING | Campione concorrenti e mappa query→URL salvati in [report 12/12](docs/strategy/keyword-competition-2026-12-12.md). Volumi, ranking e indicizzazione effettiva non verificati. Prossimo: confronto nazionale per cluster di servizio e intento di acquisto, concorrenza, domanda verificabile e mappa query→URL; in parallelo C02/C03. Pilota Alghero sospeso. |
| C05 | Espansione territoriale | BLOCKED | Sospesa per decisione strategica di Luca 12/12: priorità nazionale. Conservare URL locali e SEO della sede Sassari; non espandere né modificare pagine geografiche senza validazione e decisione separata. |
| C06 | Specializzazione per settore | TODO | Valutare professionisti, ricettività, restyling WordPress e white label; definire proposta originale e prova di competenza, senza inventare clienti o risultati. |
| C07 | Autorità e presenza locale | TODO | Analizzare scheda Google Business, coerenza contatti, portfolio reale, recensioni autentiche e backlink pertinenti. |
| C08 | Acquisizione commerciale | TODO | Selezionare prospect e predisporre messaggi personalizzati; invii solo con autorizzazione e rispetto privacy. Può procedere in parallelo. |
| C09 | Misurazione | TODO | Baseline lead qualificati, preventivi, vendite, conversioni; GSC quando disponibile. Confronto periodico con azioni concrete. |
| GSC | Integrazione API | BLOCKED | PR #63 integrata, collaudo offline riuscito; account di servizio creato secondo utente, da verificare. Completare da computer WIF e autorizzazioni secondo docs/gsc-monitoring.md. Nessun costo o chiave permanente. Non blocca C04–C08. |

## Regole di avanzamento
- Concludi un passo con evidenza e passa al prossimo indipendente. Non fermare tutto su un blocco.
- Mantieni un solo registro canonico, non duplicare audit o automazioni.
- Non pubblicare, inviare, acquistare o cambiare permessi senza autorizzazione pertinente.
- Nessun dato sensibile in questo repository pubblico.
- Decisioni nuove: niente domini o costi extra; non creare doorway pages; prezzi coerenti con regime fiscale.

## Prossimo passo
Checkpoint nazionale 12/12: PR #66 (SHA 6ba6161, Vercel dpl_BRoqTfhreSu8d8FNcpDwnsDZuh7g READY, Netlify SUCCESS). GET preview /, /servizi/siti-web, /servizi/creazione-siti-web-sassari, /mini-analisi, /api/contatti: 5/5 HTTP 200. H1 unico sulle quattro pagine HTML, canonical di produzione corretti, homepage nazionale e FAQ nuove, LocalBusiness e link Sassari conservati. Endpoint GET ok, NON prova POST/CRM/email; QA visivo desktop/mobile non eseguito. Nessun merge/deploy. Strategia nazionale approvata; risolvere QA visuale e gate pubblicazione senza intervenire sulle pagine città o su Ombrello.

Campione nazionale e pilota 30 giorni proposto: [analisi 12/12](docs/strategy/national-seo-pilot-2026-12-12.md). Tre candidati iniziali (audit, landing, white label), da validare per domanda e margini; nessuna modifica sito o pubblicazione in questo checkpoint.

C04: analisi nazionale Italia per audit sito, restyling aziendale, landing page, ottimizzazione WordPress, white label, siti per professionisti e automazioni AI per PMI. Confrontare domanda misurabile, intento commerciale, competizione, margine e capacità di consegna; mappare alle pagine esistenti. Non scegliere nuovi contenuti sulla sola presenza di concorrenti. In parallelo C02: verifica stato PR #64, build/preview e gate pubblicazione.

## Checkpoint C04 — 2026-12-12 (campione locale storico, superato dalla decisione nazionale)
Il campione locale resta come evidenza storica, non come mandato di implementazione. Nessuna modifica alle pagine territoriali. La validazione nazionale precede la scelta del pilota.
Stato DOING. Inventario verificato nel codice: 8 città già con published=true nella collection cities: Sassari, Alghero, Olbia, Cagliari, Nuoro, Oristano, Porto Torres e Quartu Sant'Elena. Il template src/pages/local/[slug].astro genera le route. Titoli generici «[città] — Servizi Local»; verificare live, contenuti, indexability e GSC quando disponibile. Non creare nuove route città.
Mappa preliminare: /servizi/siti-web = nazionale; /servizi/creazione-siti-web-sassari = transazionale Sassari; /local/sassari = hub locale multiservizio da distinguere; /local/alghero e /local/olbia = migliorare contenuti esistenti solo con intento distinto. Campione ricerca web: https://www.chefstudio.it/realizzazione-siti-web-sassari/ (Sassari, turismo), https://www.webconsulentzia.com/ (Olbia, booking), https://websardinia.it/dove-operiamo (copertura Sardegna), https://bizstudio.it/siti-web/per/medici/ e https://www.inclinic.it/realizzazione-siti-web-per-medici/ (specializzazione sanitaria). Presenza concorrenti non dimostra domanda o volumi. Prima priorità: confrontare contenuti attuali, intento e risultati organici per singola query; poi decidere se ottimizzare titoli/contenuti, senza promesse non verificabili. Nessuna nuova pagina ancora autorizzata o creata.
Automazione quotidiana non creata: limite 5/5; mantenere task esistenti. Proseguire con checkpoint manuale o consolidare programmazione solo quando accessibile.
 
## Archivio checkpoint precedente
# LS Web Agency — Commercial Roadmap

Last update: 2026-09-11

## STEP CORRENTE
1 — VERIFICA TECNICA/SEO

## COSA È STATO FATTO
- [x] Verificata la configurazione sitemap nel repository `lswebagency2025`.
- [x] Verificato `robots.txt` e riferimento alla sitemap canonica.
- [x] Verificata la presenza della route autorevole `src/pages/sitemap.xml.ts`.
- [x] Verificato che `astro.config.ts` dichiara `https://www.lswebagency.com` come site origin e che la sitemap legacy di `@astrojs/sitemap` è stata rimossa.
- [x] Verificato che `/mini-analisi` è inclusa nella sitemap XML insieme alle principali pagine commerciali e servizi.
- [x] Audit live metadata/indexability su home, `/mini-analisi`, `/servizi` e articolo recente `google-maps-attivita-locali-controlli-seo-locale`.
- [x] Verificati canonical self-referencing, HTTP 200, indexability, H1 unico e assenza di errori SEO critical/high sulle quattro URL campione.
- [x] Verificata l'implementazione globale di Open Graph/Twitter in `src/layouts/Layout.astro` e i metadata specifici delle pagine campione nel repository.

## EVIDENZA
- `public/robots.txt` → `Sitemap: https://www.lswebagency.com/sitemap.xml`.
- `astro.config.ts` → `site: 'https://www.lswebagency.com'`; commento esplicito: sitemap autorevole generata da `src/pages/sitemap.xml.ts`.
- `src/pages/sitemap.xml.ts` → route prerendered, deduplica URL, include `/mini-analisi`, pagine statiche, servizi, blog, portfolio e local pubblicate.
- Audit live GSC Wizard 2026-09-11: 4/4 URL HTTP 200, indexabili, canonical self, 0 issue critical/high/medium; 4 issue low complessive.
- Home: title 56 caratteri, meta description 144, canonical self, structured data presente, nessun issue rilevato.
- `/servizi`: title 46, meta description 141, canonical self; unico finding low = structured data assente.
- `/mini-analisi`: title 45, canonical self; finding low: meta description 215 caratteri (possibile troncamento) e structured data assente.
- Articolo Google Maps (07/07/2026): canonical self, meta description 145, structured data completa; finding low: title 88 caratteri (possibile troncamento).
- `src/layouts/Layout.astro` genera sempre canonical, `og:title`, `og:description`, `og:url`, `og:image`, `twitter:card`, `twitter:title`, `twitter:description`, `twitter:image`, con fallback globale; home e `/servizi` hanno anche configurazioni social specifiche, mentre `/mini-analisi` usa il fallback globale per l'immagine social.
- Nessuno dei finding low rilevati costituisce oggi un blocco di discovery o conversione; non è stato aperto un fix tecnico in questo run per evitare modifiche non prioritarie.

## COSA MANCA
- [ ] Verifica live HTTP di `https://www.lswebagency.com/sitemap.xml` e `robots.txt` (status/content) se non già coperta da un controllo live equivalente.
- [ ] Google Search Console: copertura/indicizzazione delle nuove pagine e articoli.
- [ ] Verifica attuale di eventuali pagine orfane/errori tecnici che ostacolano discovery o conversione.
- [ ] Ottimizzazione non bloccante futura: accorciare la meta description di `/mini-analisi` (~150–160 caratteri) e valutare un title SEO più compatto per l'articolo Google Maps.

## RISULTATO RUN 2026-09-11
COMPLETATO — micro-step canonical + title/meta + Open Graph/Twitter sulle quattro URL campione. Nessun errore critical/high/medium; solo ottimizzazioni low non bloccanti.

## PROSSIMO MICRO-STEP
Usare Google Search Console per verificare copertura/indicizzazione di `/mini-analisi`, `/servizi`, home e dei contenuti recenti; distinguere URL indicizzate, scoperte ma non indicizzate e assenti. Aprire un intervento solo se emerge un problema reale.

## CLIENT ACQUISITION P0/P1
Verifica diretta CRM tentata nel run 2026-09-11, ma la query read-only al progetto Supabase `jzluttmlyailndrhmedh` è stata bloccata dal livello di sicurezza dello strumento prima dell'esecuzione. Nessun P0/P1 nuovo può quindi essere attestato da quella fonte in questo run.

## DIGITAL PRODUCT
Non lavorato in questo run: priorità superiore alla Roadmap Commerciale LS Web Agency finché gli step 1–5 non sono completati o formalmente bloccati.
