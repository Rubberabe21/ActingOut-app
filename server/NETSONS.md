# Pubblicazione su Netsons

La document root di `arcade.actingout.it` è `/home/actingou/arcade.actingout.it`. Pubblica `.htaccess`, `index.html`, `manifest.json`, `sw.js` e le cartelle `api/`, `assets/`, `games/`, `hub/`, `landing/` e `shared/`. Il file `.htaccess` reindirizza con `308` HTTP e `www` verso `https://arcade.actingout.it`, mantenendo cookie e API sulla stessa origine. La vecchia libreria `shared/js/supabase-client.js` serve alle pagine storiche e va esclusa. Le cartelle `legacy/`, `supabase/`, `server/`, `tools/` e i file Git restano fuori dalla pubblicazione.

Per generare gli archivi dalla radice del progetto, esegui `python3 tools/package-netsons.py ../netsons-release`. Estrai l’archivio `Public` nella document root e l’archivio `Node` in `/home/actingou/arcade-realtime`. L’archivio `Server` contiene anche lo schema e gli strumenti di configurazione.

## Database e PHP

1. Verifica PHP 8.5 e `nd_pdo_mysql` nel sottodominio. Configura il dominio per HTTPS.
2. Usa phpMyAdmin o il terminale del pannello per importare `server/database/arcade.sql` nel database `actingou_arcade`. Lo schema iniziale crea le tabelle dell’Arcade. Account, punteggi, salvataggi e consigli partono vuoti.
3. Usa `tools/arcade-netsons.example.php` per creare `/home/actingou/arcade-netsons.php` fuori dalla cartella pubblica. Imposta `origin` a `https://arcade.actingout.it`, host del database a `localhost`, utente e nome del database a `actingou_arcade`, e inserisci la password del database dal pannello. Limita la lettura del file all’utente di PHP.
4. Verifica che il database consenta all’utente dell’API di leggere e modificare le tabelle Arcade. Per una verifica temporanea di PHP e connettività si può usare `tools/netsons-preflight.php` con un token configurato. Rimuovi lo script dalla cartella pubblica dopo la prova.

## File Bomber VS

1. In **Gestione file** crea `/home/actingou/arcade-realtime`. Estrai lì l’archivio `Node` con `package.json` e `server.js` direttamente nella cartella.
2. Vai in **Software → Setup Node.js App → Create Application**. Scegli Node.js 24 LTS, oppure 22 LTS, e la modalità **Production**. Inserisci `arcade-realtime` in **Application root** e `server.js` in **Application startup file**.
3. In **Application URL** seleziona `arcade.actingout.it` e inserisci `arcade-ws` come percorso. L’indirizzo pubblico verificato è `https://arcade.actingout.it/arcade-ws`.
4. Aggiungi la variabile `ARCADE_WS_ORIGIN` con valore `https://arcade.actingout.it` e premi **Create**. Apri la modifica dell’applicazione, usa **Run NPM Install** e poi **Restart**. Il pannello gestisce la porta interna.
5. Apri `https://arcade.actingout.it/arcade-ws` per verificare che Node.js risponda. Il servizio restituisce `200` e la pagina «File Bomber VS online» al controllo HTTP di cPanel, e `101` quando si collega un client WebSocket. Se Netsons risponde `503`, leggi il log dell’app Node.js o `stderr.log` per identificare l’errore di avvio. Se il log o una prova di routing indica che il proxy inoltra il percorso `/`, imposta `ARCADE_WS_PATH` a `/` e riavvia l’app. [Dettagli del servizio WebSocket](realtime/README.md)

## Collaudo sul dominio

- Apri l’Arcade in una finestra privata da smartphone e gioca come ospite. Controlla che l’invito compaia a fine partita e che creando l’account i punti passino in classifica.
- Accedi da un secondo dispositivo e controlla i record, lo sblocco Endless, il salvataggio Storia di File Bomber e l’archivio della stampante. Controlla che un Game Over rimuova il salvataggio della Storia.
- Crea una stanza VS e unisciti da un altro dispositivo. Verifica l’upgrade WebSocket, gioca due round e prova l’uscita dell’host.
- Dopo queste prove usa `https://arcade.actingout.it/` nel QR. La registrazione chiede nome e mail. La mail identifica l’account quando il giocatore torna nel gioco. L’indirizzo resta privato e in classifica compare il nome.
