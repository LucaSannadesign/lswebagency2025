# LSWA-ACADEMY-009B — Catalogo formativo PDF

| Campo | Valore |
| --- | --- |
| Attività | LSWA-ACADEMY-009B — Catalogo formativo |
| Data | 2026-12-15 |
| Branch | `feature/lswa-academy-005-formazione` (base `4f63e800`) |
| Ambiente | worktree locale isolato, nessun deploy |
| Stato di accettazione | **ACCETTATO IN ANTEPRIMA** — pubblicazione in produzione soggetta ad approvazione |
| Commit | `ab3c4c00` (push su `feature/lswa-academy-005-formazione` il 2026-12-15) |
| Anteprima | `dpl_C8sfj9bY71t1nhQvh6V6mWatTksF` · `lswebagency2025-onnr6bvjm-lucasannadesigns-projects.vercel.app` (target: preview) |

## 1. Analisi iniziale

- La pagina `/formazione` esiste già (catalogo HTML di tre corsi, link WhatsApp, modulo dimostrativo, endpoint `/api/formazione/interesse` chiuso da flag di rilascio). Nessun riferimento a un PDF.
- PDF ufficiale individuato nell'archivio Drive: `LSWA_Catalogo-formazione-digitale_2027.pdf` (ID Drive `1Aanx6n-lQG69oILWVsI4-nsqFGlvvS3-`), 93.186 byte, 4 pagine A4.
- SHA-256: `6d8d01c1295a48df87ad6225e182351baba2451b0f8da65274a2a6c2b332e798`.
- Ispezione di sicurezza del PDF prima della pubblicazione:
  - nessun JavaScript, nessuna azione automatica, nessun modulo, non cifrato;
  - link interni: solo `https://www.lswebagency.com/contatti` e `https://wa.me/393403223494` (numero aziendale già pubblicato sul sito);
  - **un file incorporato**: manifesto *C2PA Content Credentials* firmato da OpenAI, che dichiara il documento come generato da un modello AI. Inerte, senza dati personali. Lasciato invariato: rimuoverlo significherebbe alterare il documento ufficiale.
- Contenuti del PDF coerenti con la pagina: prezzi (249/299/349 € indicativi), ore, incontri, stato dei corsi, avvertenza "nessuna qualifica riconosciuta".
- Il sito è `output: 'server'` su Vercel. I file in `public/` sono serviti dal CDN **senza passare dal middleware**, quindi non ricevono l'`X-Robots-Tag` che il middleware applica alle anteprime.

## 2. Modifiche (nessun commit)

| File | Modifica |
| --- | --- |
| `public/formazione/lswa-catalogo-formazione-digitale-2027.pdf` | nuovo: copia byte per byte del PDF Drive (hash verificato) |
| `src/pages/formazione.astro` | blocco "Catalogo formazione digitale 2027" in fondo alla sezione `#corsi`: formato, pagine e peso dichiarati; link "Consulta il catalogo" (nuova scheda, annunciata ai lettori di schermo) e "Scarica il PDF" (`download` con il nome file ufficiale). Solo classi C3 esistenti (`c3-btn c3-btn--s`) e tre regole CSS locali. |
| `vercel.json` | header `X-Robots-Tag: noindex, nofollow` su `/formazione/*.pdf`, coerente con il `noindex` della pagina finché il lancio non è approvato. |

Commit: `ab3c4c00`, eseguito dopo approvazione esplicita del titolare.

## 3. Test eseguiti

| Test | Risultato |
| --- | --- |
| `node --test tests/formationLead.test.mjs tests/formationIntake.test.mjs` | 30/30 superati |
| `npm run test:unit` | 157/157 superati |
| `npm run build` | completata, exit 0; PDF presente in `.vercel/output/static/formazione/` con hash identico |
| `npx astro check` | 2 errori **preesistenti** fuori perimetro (`src/pages/mappa-del-sito.astro:21`, `src/scripts/c3/ion-flow.ts:94`); nessun errore in `formazione.astro` |
| `vercel.json` | JSON valido |
| HTTP locale `GET /formazione` | 200 `text/html` |
| HTTP locale `HEAD /formazione/lswa-catalogo-formazione-digitale-2027.pdf` | 200, `Content-Type: application/pdf`, `Content-Length: 93186`, hash identico |
| Responsive 390 / 430 / 768 / 1024 / 1440 px | nessuno scroll orizzontale; a 390 px pulsanti impilati, a ≥768 px in riga |
| Contrasto (tema scuro / chiaro) | testo pulsanti 15,08:1 / 17,61:1; testo descrittivo 7,51:1 / 7,39:1; bordo pulsanti 3,44:1 / 4,34:1 (≥3:1 richiesto per componenti) |
| Tastiera | ordine di tabulazione corretto; `:focus-visible` con outline 3 px |
| Nomi accessibili | "Consulta il catalogo (PDF, si apre in una nuova scheda)", "Scarica il PDF (91 KB)" |
| Area di tocco | pulsanti alti 52 px (≥24 px WCAG 2.2 AA, ≥44 px raccomandati) |

## 4. Problemi rilevati

1. **PDF non accessibile (non taggato)**: nessuna struttura, nessuna lingua dichiarata, ordine di lettura non garantito. Non conforme a PDF/UA. Mitigazione applicata: la pagina dichiara che gli stessi contenuti sono disponibili in HTML (alternativa accessibile equivalente). Correzione definitiva: rigenerare il PDF con tag dallo strumento sorgente.
2. **Provenienza AI incorporata (C2PA)**: chiunque scarichi il PDF può leggere che è stato generato con un modello AI. Scelta di trasparenza da confermare al titolare.
3. **Header `noindex` non verificabile in locale**: Vercel applica `vercel.json` al deploy, non nella build locale (vale anche per i redirect già esistenti). Da verificare sull'anteprima.
4. Differenze minori di testo tra PDF e pagina (es. destinatari di AI Automation: "Freelance, agenzie, imprese..." nel PDF, "Professionisti e aziende..." nella pagina). Non contraddittorie.

## 5. Rischi residui

- Basso: se il catalogo cambia, il PDF va sostituito mantenendo lo stesso URL; la cache Vercel predefinita dei file statici si rivalida.
- Al lancio pubblico va rimosso l'header `noindex` dal PDF insieme al `noindex` della pagina, altrimenti il PDF resta fuori dall'indice.

## 6. Verifica sull'anteprima Vercel (eseguita)

| Verifica | Esito |
| --- | --- |
| Build Vercel del commit `a8a360ae` | `success` |
| `GET /formazione/lswa-catalogo-formazione-digitale-2027.pdf` | 200, `application/pdf`, 93.186 byte, `content-disposition: inline` |
| `x-robots-tag` del PDF | `noindex, nofollow`: è il valore della regola di `vercel.json`, diverso dal default Vercel per le anteprime (`noindex`), quindi la regola è attiva |
| `GET /formazione` | 200, `meta robots noindex, nofollow`, header `noindex, nofollow`, canonical `https://www.lswebagency.com/formazione` |
| Blocco catalogo in pagina | presenti i link "Consulta" e "Scarica" con `download` al nome ufficiale |
| Modulo | in modalità dimostrativa ("Anteprima tecnica") |

Lettura dell'anteprima protetta tramite il connettore Vercel (link di condivisione temporaneo, 23 ore). La verifica visiva responsive resta quella locale (§3): l'HTML servito in anteprima contiene lo stesso markup.

## 7. Rollback

Prima del commit:

```bash
git restore src/pages/formazione.astro vercel.json
rm public/formazione/lswa-catalogo-formazione-digitale-2027.pdf
```

Dopo il commit: `git revert ab3c4c00`. Nessun dato, database o servizio esterno coinvolto.

## 8. Archiviazione

Archiviato in Drive in `03 - Sito e piattaforma` (v1 superata dalla v2 con commit e verifica anteprima).
