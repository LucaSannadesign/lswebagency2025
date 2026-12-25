# AGENTS.md — Regole comuni per gli agenti

Valgono per Claude, Codex e qualsiasi altro agente che lavora su questo repository.
Le regole di progetto (stile, SEO, contenuti, flusso editoriale) sono in `CLAUDE.md`: leggile prima di modificare il sito.
In caso di conflitto sulla gestione di Git prevale questo file.

## Fonte canonica

- Il branch `main` su GitHub è l'unica fonte canonica del codice.
- In locale si lavora in una sola cartella: `~/workspace/lswebagency`.
- Copie, archivi e backup non si usano per sviluppare. Se ti trovi in una copia diversa, fermati e segnalalo.
- Gli ambienti cloud o CI usano il proprio checkout: valgono tutte le altre regole.

## Controllo iniziale obbligatorio

Prima di ogni attività esegui:

```bash
git fetch origin
git status -sb
git log -1 --oneline
git rev-list --left-right --count HEAD...origin/main
```

Riporta branch, commit, modifiche pendenti e differenza da `origin/main`.
Se ci sono modifiche che non hai fatto tu, o se il branch non è quello previsto, fermati e chiedi: non scartarle, non spostarle e non includerle nel tuo lavoro.

## Branch, worktree e cloni

- Non creare branch, worktree o cloni senza autorizzazione esplicita di Luca.
- L'autorizzazione vale per il solo branch indicato, non per i successivi.
- Un branch autorizzato parte da `origin/main` aggiornato e contiene una sola attività.

## Lavorazioni concorrenti

- Una sola attività di scrittura alla volta nella cartella di lavoro.
- Se un altro agente sta lavorando sugli stessi file, fermati e segnalalo.
- Le attività in sola lettura possono procedere in parallelo.

## Azioni che richiedono autorizzazione esplicita

- commit, push, apertura e merge di pull request;
- deploy: ogni merge su `main` ne avvia uno in produzione;
- eliminazione di branch, stash, file o cartelle;
- riscrittura della cronologia, `git reset --hard`, `git clean`, push forzato;
- modifiche a database, DNS, variabili di ambiente o servizi esterni.

## Chiusura di un branch

Dopo il merge della pull request:

1. torna su `main` e aggiorna con `git pull --ff-only`;
2. verifica che il contenuto del branch sia in `main`;
3. elimina il branch con `git branch -d`. Se Git rifiuta, per esempio dopo uno squash, non forzare: verifica e chiedi;
4. lascia la cartella pulita e allineata a `origin/main`.

## Riservatezza

Il repository è pubblico. Non inserire in file, commit o pull request:

- credenziali, token o valori di variabili di ambiente;
- dati di clienti, lead o prospect e procedure commerciali interne;
- esportazioni di analytics o Search Console.

Le istruzioni riservate stanno in `CLAUDE.local.md`, escluso da Git. Se il file esiste, leggilo prima di attività commerciali e non riportarne il contenuto in file tracciati.

## Verifica

- Usa la versione di Node indicata in `.nvmrc`.
- Prima di proporre una pull request che tocca il codice esegui `npm run test:unit` e `npm run build`.
- Riporta gli errori già presenti in `main` separatamente da quelli introdotti dalla modifica.
