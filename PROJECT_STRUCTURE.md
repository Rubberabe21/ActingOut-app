# Struttura del progetto

- `index.html`: ingresso pubblico della PWA (Inizia, Continua e Accedi).
- `landing/`: stile e logica della pagina iniziale.
- `hub/`: studio virtuale, profilo, selezione del personaggio e stampante creativa.
- `games/`: un modulo autonomo per ogni minigioco. Ogni cartella contiene `index.html`, `game.js`, `game.css` e i propri `assets/`.
  - `feedback-invaders/`
  - `file-bomber/` (in precedenza chiamato Pacman nei file)
  - `deadline-drive/` (in precedenza chiamato Frogger nei file)
  - `pixel-punch/` (unica versione attiva)
- `shared/`: codice condiviso per audio, punteggi, rotazione, schermate finali e richieste alle API Netsons. Contiene anche la versione di Phaser usata dal gioco.
- `assets/`: risorse comuni all'intera applicazione: hub, avatar, audio e icona PWA.
- `api/`: API PHP per account, classifiche e dati di gioco.
- `server/database/`: schema del database Netsons.
- `server/realtime/`: servizio WebSocket per File Bomber VS.
- `supabase/`: configurazione storica del backend precedente, esclusa dalla pubblicazione Netsons.
- `legacy/`: pagine precedenti conservate come riferimento, ma non usate dal flusso corrente.
- `tools/`: pagine tecniche di test, escluse dal flusso dell'app.

Netsons usa un database inizialmente vuoto. Le chiavi dei giochi restano le stesse nei profili, nelle classifiche e nell'interfaccia.
