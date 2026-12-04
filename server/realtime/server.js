'use strict';

const { createRealtimeServer } = require('./relay');

const { PORT = 8080, ARCADE_WS_ORIGIN, ARCADE_WS_PATH } = process.env;
const { server, close } = createRealtimeServer({ origin: ARCADE_WS_ORIGIN, path: ARCADE_WS_PATH });
server.listen(Number(PORT), '127.0.0.1', () => console.log('Arcade WebSocket ready.'));

process.once('SIGTERM', () => close());
process.once('SIGINT', () => close());
