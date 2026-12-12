# C04 — Domanda e concorrenza: campione iniziale 2026-12-12

Stato: IN CORSO. Campione di risultati web, non SERP geolocalizzata controllata, non misurazione di volumi, ranking o quote. Nessuna modifica al sito.

## Inventario e mappa query → URL
Fonte: main, src/pages/local/[slug].astro, src/content/data/cities/{sassari,alghero,olbia,cagliari}.json, elenco src/pages/servizi. Pagine città pubblicate in configurazione; indicizzazione effettiva non attestata.
| Cluster | URL target | Azione proposta |
|---|---|---|
| realizzazione siti web Sassari; creazione siti internet Sassari; restyling siti web Sassari | /servizi/creazione-siti-web-sassari | preservare, analizzare query e sovrapposizione home; restyling se coerente |
| servizi digitali Sassari; SEO locale Sassari | /local/sassari (hub) e /servizi/seo-locale (servizio) | differenziare intenti, non creare duplicati |
| realizzazione siti web Alghero; siti web turismo Alghero | /local/alghero | primo candidato: sito per ospitalità, prenotazioni dirette, mobile e multilingua, solo funzionalità realmente offerte |
| realizzazione siti web Olbia; siti web Gallura | /local/olbia | secondo candidato: servizi turistici e professionisti, integrazioni su preventivo |
| realizzazione siti web Cagliari | /local/cagliari | differire, verificare domanda/competizione |
| siti web per B&B Sardegna | /servizi/siti-web (sezione pilota) e collegamenti da Alghero/Olbia | pagina verticale solo dopo validazione intento distinto |
| siti web per studi medici | /servizi/siti-web (sezione pilota) | informazioni verificabili, prenotazioni, privacy e limiti pubblicità sanitaria; no promesse pazienti |
| audit sito, sito non porta clienti | /servizi/audit-rapido | 349 €, CTA da blog PR #64 |
| ottimizzazione WordPress, sito lento | /servizi/fix-performance-seo | verificare differenza da sprint e WordPress Slim |
| sviluppo white label | /servizi/sviluppo-web-white-label | riutilizzare attività orchestrator #20, nessun duplicato |

## Concorrenti (campione, consultazione 12/12/2026)
- Sassari: https://www.chefstudio.it/realizzazione-siti-web-sassari/ (custom, imprese e turismo); https://websardinia.it/sassari (SEO); https://www.maxwebcreative.com/it/realizzazione-siti-web/sassari.html (prezzo ingresso dichiarato da 290 EUR + IVA, perimetro non equiparato).
- Alghero: https://www.studiojem.it/sardegna/alghero/siti-web/ (contenuti locali e multilingua); https://www.studiojem.it/sardegna/alghero/ (ospitalità, esempi reali).
- Olbia: https://www.webconsulentzia.com/ (prenotazioni e integrazioni, esperienza dichiarata); https://www.evomarketing.it/siti-web-olbia/ (AI discovery); https://pierodelfino.it/realizzazione-siti-web-olbia/ (turismo e contatti).
- Verticali: https://websardinia.it/hospitality (prenotazioni dirette); https://www.goodpixel.it/realizzazione-siti-web-hotel-bb/ (multilingua e booking); https://medaid.it/sito-web/ (verticale medico); https://www.gabrielepantaleo.it/realizzazione-siti-web-per-medici (verticale medico SEO). Non si inferiscono ricavi o traffico da queste pagine.

## Gap osservato
Titoli attuali dei JSON Alghero e Olbia: “[città] — Servizi Local | LS Web Agency”, testo breve e tre servizi, FAQ condivise dal template. Le copie web indicizzate/cached consultate sono datate; fonte per il codice corrente è main. Il template è comune a otto città; qualsiasi modifica va limitata a campi opzionali e contenuto specifico, non cambiare tutte le pagine indiscriminatamente. Sassari ha già pagina servizio specifica e home con riferimenti locali: rischio sovrapposizione da verificare con query GSC; non diagnosticare cannibalizzazione senza dati.

## Decisione
Proposta: rafforzare Alghero per prima, poi Olbia solo dopo valutazione del pilota; in parallelo presidiare il cluster audit/restyling e preparare contenuto medico senza pubblicare. Nessun nuovo dominio, nessuna nuova pagina identica per città. Google spam policy: https://developers.google.com/search/docs/essentials/spam-policies. Nessuna cifra di volume attribuita a ricerche senza fonte. Keyword Planner e GSC quando accessibili, senza spesa o fatturazione nuova (https://support.google.com/google-ads/answer/7337243). Baseline impression/click per URL/query, leads e preventivi se disponibili; se mancano mantenere C04 in corso. 

## Prossimo passo
Verificare dati domanda reali quando disponibili, proporre struttura/copy Alghero e confronto con pagina Olbia/Sassari, senza deploy. Verificare PR #64 e collaudo lead in parallelo. Ombrello LS-GROWTH-001 rimane proposta HOLD (ai-orchestrator #44).
