import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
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
  if (path === '/') {
    response.writeHead(302, { Location: '/r/' + randomBytes(12).toString('hex'), 'Cache-Control': 'no-store' });
    return response.end();
  }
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
  sockets.handleUpgrade(request, socket, head, ws => join(ws, room, id));
});

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

function broadcast(room) {
  const online = [...room.values()].filter(person => person.ws);
  for (const person of online) {
    const friend = online.find(other => other !== person);
    send(person.ws, { type: 'presence', friend: friend ? { end: friend.end } : null });
  }
}

function join(ws, code, id) {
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
  const person = room.get(id) ?? { end: 0 };
  const previous = person.ws;
  person.ws = ws;
  room.set(id, person);
  previous?.close(4004, 'Opened in another tab');
  ws.alive = true;
  ws.on('error', () => ws.terminate());
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', bytes => {
    if (person.ws !== ws) return;
    let end;
    try { ({ end } = JSON.parse(bytes)); } catch { return; }
    if (!Number.isSafeInteger(end) || end < 0 || end > Date.now() + duration + 60_000) return;
    person.end = end;
    broadcast(room);
  });
  ws.on('close', () => {
    if (person.ws !== ws) return;
    person.ws = null;
    person.seen = Date.now();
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
