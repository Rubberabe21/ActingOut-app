'use strict';

const { randomInt, randomUUID } = require('node:crypto');
const { createServer } = require('node:http');
const { WebSocket, WebSocketServer } = require('ws');

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 4;
const MAX_CLIENTS = 128;
const MAX_BUFFERED_BYTES = 128 * 1024;
const STATUS_PAGE = '<!doctype html><html lang="it"><head><meta charset="utf-8"><title>File Bomber VS</title></head><body><p>File Bomber VS online</p></body></html>';
const HOST_EVENTS = new Set(['place_bomb', 'bomb_explode', 'powerup_taken', 'round_over', 'winner']);
const GAME_EVENTS = new Set([...HOST_EVENTS, 'player_move', 'bomb_request', 'player_hit']);
const ALLOWED_CHARACTERS = new Set(['LAURA', 'GUIDO']);

function createRealtimeServer({ origin, path = '/arcade-ws' }) {
  if (!origin) throw new Error('ARCADE_WS_ORIGIN is required.');
  const allowedOrigin = new URL(origin);
  if (!['http:', 'https:'].includes(allowedOrigin.protocol) || allowedOrigin.origin !== origin) {
    throw new Error('ARCADE_WS_ORIGIN must be the exact website origin, without a path or trailing slash.');
  }
  if (!/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(path)) {
    throw new Error('ARCADE_WS_PATH must be an absolute URL path.');
  }
  const mountPath = path.replace(/\/$/, '');
  const requestPaths = path === '/' ? new Set(['/']) : new Set([mountPath, `${mountPath}/`]);

  const rooms = new Map();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 8192, perMessageDeflate: false });
  const server = createServer((request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    if (!requestPaths.has(request.url)) {
      response.writeHead(404).end();
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/html' }).end(STATUS_PAGE);
  });

  function send(socket, message) {
    if (socket.readyState !== WebSocket.OPEN) return;
    if (socket.bufferedAmount > MAX_BUFFERED_BYTES) {
      socket.terminate();
      return;
    }
    socket.send(message);
  }

  function reply(socket, message) {
    send(socket, JSON.stringify(message));
  }

  function broadcast(room, message, except) {
    const text = JSON.stringify({ ...message, sequence: ++room.sequence });
    for (const [socket] of room.members) {
      if (socket !== except) send(socket, text);
    }
  }

  function snapshot(room) {
    broadcast(room, {
      type: 'room',
      room: {
        hostId: room.hostId,
        players: Array.from(room.members.values()),
        roundsIndex: room.roundsIndex,
        stage: room.stage,
        round: room.round,
        seed: room.seed,
        scores: room.scores
      }
    });
  }

  function newRoomCode() {
    let code;
    do {
      code = Array.from({ length: 4 }, () => ROOM_CODE_CHARS[randomInt(ROOM_CODE_CHARS.length)]).join('');
    } while (rooms.has(code));
    return code;
  }

  function enterRoom(socket, message) {
    const creating = message.type === 'create';
    const code = creating ? newRoomCode() : message.code;
    const id = randomUUID();
    const roundsIndex = [0, 1, 2].includes(message.roundsIndex) ? message.roundsIndex : 0;
    const room = creating
      ? { code, hostId: id, members: new Map(), stage: 'lobby', round: 1, roundsIndex, seed: null, scores: {}, sequence: 0, paused: false }
      : rooms.get(code);
    const error = !room ? 'room_not_found'
      : room.stage !== 'lobby' ? 'in_progress'
      : room.members.size >= MAX_PLAYERS ? 'room_full'
      : null;
    if (error) {
      reply(socket, { type: 'error', code: error });
      return null;
    }

    const usedSlots = new Set(Array.from(room.members.values(), item => item.slotIndex));
    const slotIndex = Array.from({ length: MAX_PLAYERS }, (_, index) => index).find(index => !usedSlots.has(index));
    const username = (typeof message.username === 'string' ? message.username.trim().slice(0, 12) : '') || `PLAYER-${id.slice(0, 4)}`;
    const member = {
      id, slotIndex, username,
      character: ALLOWED_CHARACTERS.has(message.character) ? message.character : 'LAURA',
      ready: false, hostCollisions: message.hostCollisions === true
    };
    if (creating) rooms.set(code, room);
    room.members.set(socket, member);
    reply(socket, { type: 'joined', code, id, hostId: room.hostId });
    snapshot(room);
    return room;
  }

  function startRound(socket, room) {
    const first = room.stage === 'lobby';
    const players = Array.from(room.members.values());
    if ((!first && room.stage !== 'break') || players.length < 2 || (first && players.some(player => !player.ready))) {
      reply(socket, { type: 'error', code: 'start_not_ready' });
      return;
    }
    if (first) room.scores = Object.fromEntries(players.map(player => [player.id, 0]));
    else room.round++;
    room.stage = 'playing';
    room.seed = randomInt(2 ** 32);
    room.hostCollisions = players.every(player => player.hostCollisions);
    broadcast(room, {
      type: 'event',
      event: 'game_start',
      payload: {
        senderId: room.hostId, round: room.round, seed: room.seed, players,
        roundsIndex: room.roundsIndex, vsScores: room.scores, hostCollisions: room.hostCollisions
      }
    });
  }

  function handleRoomMessage(socket, room, { event, round, payload }) {
    const member = room.members.get(socket);
    const host = member?.id === room.hostId;
    if (!member || round !== room.round || !payload || typeof payload !== 'object' || Array.isArray(payload)) return;
    if (room.stage === 'lobby' && event === 'player_ready') {
      if (!ALLOWED_CHARACTERS.has(payload.character) || typeof payload.ready !== 'boolean') return;
      member.character = payload.character;
      member.ready = payload.ready;
      snapshot(room);
      return;
    }
    if (room.stage === 'lobby' && event === 'rounds' && host) {
      if (!Number.isInteger(payload.index) || payload.index < 0 || payload.index > 2) return;
      room.roundsIndex = payload.index;
      snapshot(room);
      return;
    }
    if (event === 'host_pause') {
      if (!host || (room.stage !== 'playing' && room.stage !== 'break') ||
          typeof payload.paused !== 'boolean' || room.paused === payload.paused) return;
      room.paused = payload.paused;
      broadcast(room, {
        type: 'event',
        event,
        payload: { paused: room.paused, senderId: member.id, round: room.round }
      }, socket);
      return;
    }
    if (room.paused) return;
    if (event === 'game_start' && host) {
      startRound(socket, room);
      return;
    }
    if (!GAME_EVENTS.has(event) || (HOST_EVENTS.has(event) && !host)) return;
    if (event === 'player_hit' && room.hostCollisions && !host) return;
    if (room.stage !== 'playing' && !(room.stage === 'break' && event === 'winner')) return;

    const eventPayload = validateGamePayload(event, payload, member.id, room);
    if (!eventPayload) return;
    if (event === 'round_over') room.stage = 'break';
    if (event === 'winner') room.stage = 'finished';
    broadcast(room, {
      type: 'event',
      event,
      payload: { ...eventPayload, senderId: member.id, round: room.round }
    }, socket);
  }

  function leaveRoom(socket, room) {
    const member = room.members.get(socket);
    if (!member) return;
    room.members.delete(socket);
    if (member.id === room.hostId) {
      rooms.delete(room.code);
      broadcast(room, { type: 'closed', code: 'host_left' });
      for (const [guest] of room.members) guest.close(1000);
      room.members.clear();
      return;
    }
    if (room.stage === 'lobby') snapshot(room);
    else if (room.stage !== 'finished') broadcast(room, { type: 'left', playerId: member.id });
  }

  sockets.on('connection', socket => {
    let room = null;
    let messages = 0;
    let windowStart = Date.now();
    socket.alive = true;
    const joinTimeout = setTimeout(() => socket.close(1008), 8000);
    socket.on('error', () => socket.terminate());
    socket.on('pong', () => { socket.alive = true; });
    socket.on('close', () => {
      clearTimeout(joinTimeout);
      if (room) leaveRoom(socket, room);
    });
    socket.on('message', (buffer, binary) => {
      const now = Date.now();
      if (now - windowStart >= 1000) { windowStart = now; messages = 0; }
      if (binary || ++messages > 80) {
        socket.close(1008);
        return;
      }
      let message;
      try { message = JSON.parse(buffer.toString()); }
      catch { socket.close(1007); return; }
      if (!message || typeof message !== 'object' || Array.isArray(message)) return;
      if (room) {
        if (message.type === 'event') handleRoomMessage(socket, room, message);
      } else if (message.type === 'create' || message.type === 'join') {
        room = enterRoom(socket, message);
        clearTimeout(joinTimeout);
        if (!room) socket.close(1000);
      }
    });
  });

  server.on('upgrade', (request, socket, head) => {
    socket.on('error', () => socket.destroy());
    const status = !requestPaths.has(request.url) ? '404 Not Found'
      : request.headers.origin !== origin ? '403 Forbidden'
      : sockets.clients.size >= MAX_CLIENTS ? '503 Service Unavailable'
      : null;
    if (status) {
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      return;
    }
    sockets.handleUpgrade(request, socket, head, client => sockets.emit('connection', client, request));
  });

  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.alive) socket.terminate();
      else if (socket.readyState === WebSocket.OPEN) { socket.alive = false; socket.ping(); }
    }
  }, 15_000);
  heartbeat.unref();
  server.on('close', () => clearInterval(heartbeat));

  return {
    server,
    close(callback) {
      for (const socket of sockets.clients) socket.terminate();
      sockets.close();
      server.close(callback);
    }
  };
}

function validateGamePayload(event, payload, id, room) {
  const { x, y, facingLeft, moving, bombId, gx, gy, ownerId, range, cells, drops, playerId, attackerId } = payload;
  switch (event) {
    case 'player_move':
      return [x, y].every(value => Number.isFinite(value) && value >= 0 && value <= 4096)
        ? { x, y, facingLeft: !!facingLeft, moving: !!moving } : null;
    case 'bomb_request':
      return validId(bombId) && validCell(payload) ? { bombId, gx, gy } : null;
    case 'place_bomb':
      return validId(bombId) && validId(ownerId) && validCell(payload) && Number.isInteger(range) && range > 0
        ? { bombId, ownerId, gx, gy, range } : null;
    case 'bomb_explode':
      if (!validId(bombId) || !validId(ownerId) || !Array.isArray(cells) || !cells.every(validCell) ||
          !Array.isArray(drops) || !drops.every(drop => validCell(drop) && ['BOMB_UP', 'FIRE_UP', 'SPEED_UP'].includes(drop.type))) return null;
      return {
        bombId, ownerId,
        cells: cells.map(({ gx, gy }) => ({ gx, gy })),
        drops: drops.map(({ gx, gy, type }) => ({ gx, gy, type }))
      };
    case 'powerup_taken':
      return validCell(payload) && validId(playerId) ? { gx, gy, playerId } : null;
    case 'player_hit': {
      const target = room.hostCollisions ? playerId : id;
      return validId(attackerId) && validId(target) && Object.hasOwn(room.scores, target)
        ? { playerId: target, attackerId } : null;
    }
    case 'round_over':
    case 'winner': {
      const key = event === 'winner' ? 'winnerId' : 'roundWinnerId';
      const winner = payload[key];
      if (winner !== null && (!validId(winner) || !Object.hasOwn(room.scores, winner))) return null;
      const scores = payload.vsScores;
      if (!scores || typeof scores !== 'object' || Array.isArray(scores)) return null;
      for (const id of Object.keys(room.scores)) {
        if (Number.isSafeInteger(scores[id]) && scores[id] >= room.scores[id]) room.scores[id] = scores[id];
      }
      return { [key]: winner, vsScores: room.scores };
    }
    default:
      return null;
  }
}

function validId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 96;
}

function validCell(cell) {
  return cell && [cell.gx, cell.gy].every(value => Number.isInteger(value) && value >= 0 && value < 32);
}

module.exports = { createRealtimeServer };
