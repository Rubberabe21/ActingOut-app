# File Bomber VS su Netsons

Il servizio Node.js gestisce le stanze WebSocket di File Bomber. Per giocare bastano il codice della stanza e un browser. Le stanze vivono in memoria per tutta la connessione dell’host.

## Configurazione cPanel

- Carica `server.js`, `relay.js`, `package.json` e `package-lock.json` nella cartella privata dell’app, fuori dalla document root. Da cPanel apri **Setup Node.js App** e crea l’app in modalità **Production**. Scegli Node.js 24 LTS se disponibile, oppure Node.js 22 LTS. Lo startup file è `server.js`.
- Configura l’URL dell’app sullo stesso dominio dell’Arcade, con percorso pubblico `/arcade-ws`. Nel pannello dell’app usa **Run NPM Install** per installare le dipendenze nell’ambiente gestito da cPanel, quindi premi **Restart**.
- Imposta `ARCADE_WS_ORIGIN` sull’origine HTTPS dell’Arcade, per esempio `https://arcade.example.it`, senza percorso né barra finale. L’host e la porta dell’origine devono corrispondere all’URL con cui i giocatori aprono l’Arcade.
- `ARCADE_WS_PATH` indica il percorso ricevuto dal processo Node.js. Il valore predefinito `/arcade-ws` accetta anche `/arcade-ws/`. Se il proxy inoltra `/`, imposta `ARCADE_WS_PATH=/` e mantieni il percorso pubblico. Se cambi anche il percorso pubblico, inserisci `<meta name="arcade-ws-path" content="/nuovo-percorso/">` nell’HTML di File Bomber.
- Verifica con Netsons che il percorso inoltri l’upgrade WebSocket via TLS e che tutte le connessioni di una partita raggiungano lo stesso processo Node.js. Un riavvio del processo chiude le stanze aperte. Il pannello cPanel gestisce la porta interna. Per un avvio diretto fuori da cPanel il processo legge `PORT`, con predefinito `8080`.

## Verifica

Una normale richiesta HTTP al percorso pubblico ritorna `200` con la pagina «File Bomber VS online». cPanel usa la risposta HTTP per verificare l’applicazione dopo **Run NPM Install**. Per aggiornare `relay.js` con le stesse dipendenze, sostituisci il file e premi **Restart**.

Esegui `npm test` nella cartella del servizio per verificare upgrade, creazione, ingresso, capacità, ruoli, sequenza degli eventi e chiusura delle stanze. Per verificare la configurazione Netsons, apri File Bomber da due browser sulla stessa origine e controlla che la richiesta a `/arcade-ws` riceva `101 Switching Protocols`. Crea una stanza, unisciti con il codice e gioca almeno due round. Verifica anche l’uscita dell’host e una partita da quattro giocatori.
