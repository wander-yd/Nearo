import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { WebSocketServer, WebSocket } from 'ws';

const duration = 25 * 60 * 1000;
const maxRooms = Number(process.env.MAX_ROOMS || 1000);
const roomPattern = /^\/r\/([a-f0-9]{24})$/;
const rooms = new Map();
const files = new Map(Object.entries({
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
}).map(([path, [file, type]]) => [
  path, [readFileSync(new URL('./public/' + file, import.meta.url)), type],
]));

const server = createServer((request, response) => {
  const path = request.url.split('?')[0];
  const file = files.get(roomPattern.test(path) ? '/' : path);
  if (!file) return response.writeHead(404).end('Not found');
  response.writeHead(200, { 'Content-Type': file[1] + '; charset=utf-8', 'Referrer-Policy': 'no-referrer' });
  response.end(file[0]);
});

const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024 });
server.on('upgrade', (request, socket, head) => {
  const url = URL.parse(request.url, 'http://localhost');
  if (!url) return socket.destroy();
  const room = roomPattern.exec(url.pathname)?.[1];
  const id = url.searchParams.get('id');
  if (!room || !/^[a-f0-9]{32}$/.test(id ?? '')) return socket.destroy();
  const origin = request.headers.origin;
  if (origin && URL.parse(origin)?.host !== request.headers.host) return socket.destroy();
  const phone = url.searchParams.get('phone') === '1';
  sockets.handleUpgrade(request, socket, head, ws => join(ws, room, id, phone));
});

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

function broadcast(room) {
  const people = [...room.values()];
  const now = Date.now();
  // A phone that left mid-focus often loses its socket; keep showing it until focus ends.
  const visible = person => person.ws || (person.away && person.end > now);
  for (const person of people) {
    if (!person.ws) continue;
    const friend = people.find(other => other !== person && visible(other));
    send(person.ws, {
      type: 'presence',
      seat: person.seat,
      friend: friend
        ? { end: friend.end, seat: friend.seat, away: Boolean(friend.away), online: Boolean(friend.ws) }
        : null,
    });
  }
}

function join(ws, code, id, phone) {
  if (!rooms.has(code)) {
    if (rooms.size >= maxRooms) {
      ws.on('error', () => {});
      ws.close(4005, 'Server busy');
      return;
    }
    rooms.set(code, new Map());
  }
  const room = rooms.get(code);
  if (!room.has(id) && room.size >= 2) {
    ws.on('error', () => {});
    ws.close(4003, 'Room full');
    return;
  }
  const taken = new Set([...room.values()].map(other => other.seat));
  const person = room.get(id) ?? { end: 0, away: false, seat: taken.has(0) ? 1 : 0 };
  const previous = person.ws;
  person.ws = ws;
  person.phone = phone;
  person.away = false;
  room.set(id, person);
  previous?.close(4004, 'Opened in another tab');
  ws.alive = true;
  ws.on('error', () => ws.terminate());
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', bytes => {
    if (person.ws !== ws) return;
    let message;
    try { message = JSON.parse(bytes); } catch { return; }
    if (message && 'react' in message) {
      const kind = message.react;
      if (kind !== 'wave' && kind !== 'heart') return;
      const now = Date.now();
      if (now - (person.reacted ?? 0) < 2000) return;
      person.reacted = now;
      for (const other of room.values()) {
        if (other !== person && other.ws) send(other.ws, { type: 'react', kind });
      }
      return;
    }
    const { end, away = false } = message ?? {};
    if (!Number.isSafeInteger(end) || end < 0 || end > Date.now() + duration + 60_000) return;
    if (typeof away !== 'boolean') return;
    person.end = end;
    person.away = away;
    broadcast(room);
  });
  ws.on('close', () => {
    if (person.ws !== ws) return;
    person.ws = null;
    person.seen = Date.now();
    // Phones (iOS especially) may freeze before sending away; treat a mid-focus drop as away.
    if (person.phone && person.end > person.seen) person.away = true;
    broadcast(room);
  });
  broadcast(room);
}

setInterval(() => {
  for (const ws of sockets.clients) {
    if (!ws.alive) ws.terminate();
    else {
      ws.alive = false;
      ws.ping();
    }
  }
  for (const [code, room] of rooms) {
    for (const [id, person] of room) {
      if (!person.ws && Date.now() - person.seen > 60 * 60 * 1000) room.delete(id);
    }
    if (!room.size) rooms.delete(code);
  }
}, 10_000).unref();

server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log('Body Doubling is running on port ' + server.address().port);
});
