'use strict';

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { createInterface } = require('node:readline');
const { test } = require('node:test');
const { WebSocket } = require('ws');
const { createRealtimeServer } = require('../relay');

const origin = 'https://arcade.example.test';
const options = { timeout: 5000 };

test('starts once when run directly or loaded by a Passenger-style loader', options, async context => {
  const entry = require.resolve('../server');
  for (const args of [[entry], ['-e', `require(${JSON.stringify(entry)})`]]) {
    const child = spawn(process.execPath, args, {
      env: { ...process.env, PORT: '0', ARCADE_WS_ORIGIN: origin },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    context.after(() => child.kill());
    const done = once(child, 'close');
    const lines = createInterface({ input: child.stdout });
    const output = [];
    lines.on('line', line => output.push(line));
    const [line] = await once(lines, 'line', { signal: AbortSignal.timeout(2500) });
    assert.equal(line, 'Arcade WebSocket ready.');
    child.kill();
    assert.deepEqual(await done, [0, null]);
    assert.deepEqual(output, ['Arcade WebSocket ready.']);
  }
});

async function setup(context, path = '/arcade-ws') {
  const realtime = createRealtimeServer({ origin, path });
  realtime.server.listen(0, '127.0.0.1');
  await once(realtime.server, 'listening');
  context.after(() => new Promise(resolve => realtime.close(resolve)));
  return `ws://127.0.0.1:${realtime.server.address().port}${path}`;
}

async function client(url) {
  const socket = new WebSocket(url, { origin });
  const messages = [];
  socket.on('message', data => messages.push(JSON.parse(data)));
  await once(socket, 'open');

  return {
    messages,
    socket,
    send(message) {
      socket.send(JSON.stringify(message));
    },
    event(event, payload = {}, round = 1) {
      this.send({ type: 'event', round, event, payload });
    },
    async next(type, predicate = () => true) {
      const matches = message => message.type === type && predicate(message);
      let existing = messages.find(matches);
      while (!existing) {
        await once(socket, 'message', { signal: AbortSignal.timeout(2000) });
        existing = messages.find(matches);
      }
      return existing;
    }
  };
}

async function responseStatus(address, requestOrigin) {
  const ws = new WebSocket(address, { origin: requestOrigin });
  ws.on('error', () => {});
  const [, response] = await once(ws, 'unexpected-response', { signal: AbortSignal.timeout(2000) });
  response.resume();
  ws.terminate();
  return response.statusCode;
}

test('upgrades only the configured path and exact Origin', options, async context => {
  const url = await setup(context, '/games/ws');
  assert.equal(await responseStatus(url, undefined), 403);
  assert.equal(await responseStatus(url, 'https://elsewhere.example.test'), 403);
  assert.equal(await responseStatus(url.replace('/games/ws', '/arcade-ws'), origin), 404);
  assert.equal((await client(url)).socket.readyState, WebSocket.OPEN);
});

test('accepts a single trailing slash on the configured mount and rejects suffixes', options, async context => {
  for (const mount of ['/games/ws', '/games/ws/']) {
    const url = (await setup(context, mount)).replace(/\/$/, '');
    assert.equal((await client(url)).socket.readyState, WebSocket.OPEN);
    assert.equal((await client(`${url}/`)).socket.readyState, WebSocket.OPEN);
    for (const suffix of ['//', '/unrelated', '?a=1', '/?a=1']) {
      assert.equal(await responseStatus(url + suffix, origin), 404);
    }
  }
});

test('serves the cPanel HTTP availability check alongside WebSockets', options, async context => {
  const wsUrl = await setup(context);
  const url = wsUrl.replace(/^ws:/, 'http:');
  for (const address of [url, `${url}/`]) {
    const response = await fetch(address);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/html');
    assert.match(await response.text(), /File Bomber VS online/);

    const head = await fetch(address, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-type'), 'text/html');
    assert.equal(await head.text(), '');
  }
  assert.equal((await fetch(`${url}/unrelated`)).status, 404);
  assert.equal((await fetch(url, { method: 'POST' })).status, 405);
  assert.equal((await client(`${wsUrl}/`)).socket.readyState, WebSocket.OPEN);
});

test('supports an internal root path when the hosting proxy strips the mount prefix', options, async context => {
  const socketUrl = await setup(context, '/');
  assert.equal((await client(socketUrl)).socket.readyState, WebSocket.OPEN);
  assert.equal(await responseStatus(`${socketUrl}/`, origin), 404);
  assert.equal(await responseStatus(`${socketUrl}?a=1`, origin), 404);
});

test('creates anonymous rooms with four unique slots and reuses a lobby slot on leave', options, async context => {
  const url = await setup(context);
  const host = await client(url);
  host.send({ type: 'create', roundsIndex: 1 });
  const created = await host.next('joined');
  assert.match(created.code, /^[A-Z2-9]{4}$/);
  assert.equal(created.hostId, created.id);
  const firstRoom = await host.next('room');
  assert.equal(firstRoom.room.roundsIndex, 1);
  assert.match(firstRoom.room.players[0].username, /^PLAYER-/);

  const guests = [];
  for (let index = 1; index < 4; index++) {
    const guest = await client(url);
    guest.send({ type: 'join', code: created.code, username: `Guest ${index}` });
    const joined = await guest.next('joined');
    const { room } = await guest.next('room');
    assert.equal(joined.hostId, created.id);
    assert.equal(room.players.find(player => player.id === joined.id).slotIndex, index);
    guests.push({ guest, joined });
  }
  const extra = await client(url);
  extra.send({ type: 'join', code: created.code });
  assert.equal((await extra.next('error')).code, 'room_full');

  guests[1].guest.socket.close();
  await host.next('room', ({ room }) => room.players.length === 3 && !room.players.some(player => player.id === guests[1].joined.id));
  const replacement = await client(url);
  replacement.send({ type: 'join', code: created.code });
  const joined = await replacement.next('joined');
  const { room } = await replacement.next('room');
  assert.equal(room.players.find(player => player.id === joined.id).slotIndex, 2);
  host.socket.close();
  assert.equal((await replacement.next('closed')).code, 'host_left');
  const noRoom = await client(url);
  noRoom.send({ type: 'join', code: created.code });
  assert.equal((await noRoom.next('error')).code, 'room_not_found');
});

test('orders seeded rounds and relays game events using server identities and host roles', options, async context => {
  const url = await setup(context);
  const host = await client(url);
  const guest = await client(url);
  host.send({ type: 'create', character: 'GUIDO', hostCollisions: true });
  const created = await host.next('joined');
  guest.send({ type: 'join', code: created.code });
  const guestId = (await guest.next('joined')).id;
  await guest.next('room');

  host.event('game_start');
  assert.equal((await host.next('error')).code, 'start_not_ready');
  host.event('player_ready', { character: 'GUIDO', ready: true });
  guest.event('player_ready', { character: 'LAURA', ready: true });
  await host.next('room', ({ room }) => room.players.every(player => player.ready));
  guest.event('rounds', { index: 1 });
  host.event('rounds', { index: 2 });
  await guest.next('room', ({ room }) => room.roundsIndex === 2);
  host.event('game_start');

  const start = await host.next('event', message => message.event === 'game_start');
  const guestStart = await guest.next('event', message => message.event === 'game_start');
  assert.deepEqual(guestStart, start);
  assert.ok(Number.isInteger(start.payload.seed) && start.payload.seed >= 0);
  assert.equal(start.payload.round, 1);
  assert.equal(start.payload.roundsIndex, 2);
  assert.equal(start.payload.hostCollisions, false);

  const lateGuest = await client(url);
  lateGuest.send({ type: 'join', code: created.code });
  assert.equal((await lateGuest.next('error')).code, 'in_progress');

  guest.event('place_bomb', { bombId: 'forged', ownerId: created.id, gx: 2, gy: 2, range: 1 });
  guest.event('player_move', { x: 30, y: 30 }, 0);
  guest.event('player_move', { x: 35, y: 45, moving: true, senderId: created.id });
  const move = await host.next('event', message => message.event === 'player_move');
  assert.deepEqual(move.payload, { x: 35, y: 45, moving: true, facingLeft: false, senderId: guestId, round: 1 });
  assert.ok(move.sequence > start.sequence);
  assert.equal(host.messages.filter(message => message.event === 'place_bomb').length, 0);

  host.event('place_bomb', { bombId: 'host-bomb', ownerId: created.id, gx: 2, gy: 2, range: 1 });
  assert.equal((await guest.next('event', message => message.event === 'place_bomb')).payload.bombId, 'host-bomb');
  guest.event('player_hit', { playerId: created.id, attackerId: created.id });
  assert.equal((await host.next('event', message => message.event === 'player_hit')).payload.playerId, guestId);
  host.event('round_over', { roundWinnerId: created.id, vsScores: { [created.id]: 1, [guestId]: 0 } });
  await guest.next('event', message => message.event === 'round_over');
  host.event('game_start');
  const next = await guest.next('event', message => message.event === 'game_start' && message.payload.round === 2);
  assert.equal(next.payload.vsScores[created.id], 1);

  guest.socket.close();
  assert.equal((await host.next('left')).playerId, guestId);
  host.event('winner', { winnerId: created.id, vsScores: { [created.id]: 1, [guestId]: 0 } }, 2);
});

test('relays both KOs before a host-resolved draw when all players support host collisions', options, async context => {
  const url = await setup(context);
  const host = await client(url);
  const guest = await client(url);
  host.send({ type: 'create', hostCollisions: true });
  const { id: hostId, code } = await host.next('joined');
  guest.send({ type: 'join', code, hostCollisions: true });
  const guestId = (await guest.next('joined')).id;
  host.event('player_ready', { character: 'GUIDO', ready: true });
  guest.event('player_ready', { character: 'LAURA', ready: true });
  await host.next('room', ({ room }) => room.players.length === 2 && room.players.every(player => player.ready));
  host.event('game_start');
  const start = await guest.next('event', message => message.event === 'game_start');
  assert.equal(start.payload.hostCollisions, true);

  host.event('player_hit', { playerId: hostId, attackerId: hostId });
  host.event('player_hit', { playerId: guestId, attackerId: hostId });
  host.event('round_over', { roundWinnerId: null, vsScores: { [hostId]: 0, [guestId]: 0 } });
  const draw = await guest.next('event', message => message.event === 'round_over');
  const hits = guest.messages.filter(message => message.event === 'player_hit');
  assert.deepEqual(hits.map(hit => hit.payload.playerId), [hostId, guestId]);
  assert.ok(hits.every(hit => hit.sequence < draw.sequence));
  assert.equal(draw.payload.roundWinnerId, null);
});
