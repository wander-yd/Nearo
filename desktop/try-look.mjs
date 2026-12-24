// Research only: account look A, a phone page still wearing B, and a proxy that logs the desktop's visits.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import net from 'node:net';
import { randomBytes } from 'node:crypto';
import { WebSocket } from 'ws';
import { cleanSaved } from '../public/looks.js';
const site = 'http://localhost:3998', sleep = ms => new Promise(d => setTimeout(d, ms)), t0 = Date.now(), log = (...a) => console.log('LOOK', ((Date.now() - t0) / 1000).toFixed(1), ...a);
spawn(process.execPath, ['server.js'], { cwd: new URL('..', import.meta.url), env: { ...process.env, PORT: '3998', ROOM_SECRET: 'try', DATABASE_URL: 'postgres://postgres:root@localhost:5432/postgres' }, stdio: 'inherit' });
for (let i = 0; i < 50; i++) { try { await fetch(site); break; } catch { await sleep(200); } }
const call = async (path, body, token, method = 'POST') => { const r = await fetch(site + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: JSON.stringify(body) }); return r.status === 200 ? r.json() : { status: r.status }; };
const hex = () => randomBytes(16).toString('hex');
const A = { hair: 'buzz', hairColour: 0, top: 'hoodie', shirt: 4, hood: true, extras: ['ears'] }, B = { hair: 'messy', hairColour: 3, top: 'jacket', shirt: 6, hood: false, extras: ['headphones', 'ribbons', 'charm'] };
const mine = await call('/api/account', { name: 'Andrew', rooms: [], self: hex() }), ebby = await call('/api/account', { name: 'Ebby', rooms: [], self: hex() });
const { code } = await call('/api/invite', {}, ebby.token), { room } = await call('/api/invite/accept', { code }, mine.token);
log('account look saved', JSON.stringify(await call('/api/me/look', cleanSaved(A), mine.token, 'PUT')));
const enter = (token, first, hear, name) => { const ws = new WebSocket(site.replace('http', 'ws') + '/r/' + room + '?id=' + hex(), ['nearo', token]); ws.on('open', () => ws.send(JSON.stringify(first))); ws.on('message', m => hear(JSON.parse(m))); ws.on('close', c => log(name, 'closed', c)); return ws; };
let seen = '';
enter(ebby.token, { end: 0, name: 'Ebby', status: 'here', look: null, later: true }, m => { if (m.type !== 'presence') return; const now = (m.friend ? (m.friend.look?.hair ?? 'none') : 'gone'); if (now !== seen) log('Ebby sees', seen = now); }, 'Ebby');
const phone = enter(mine.token, { end: 0, name: 'Andrew', status: 'here', look: B, later: true }, () => {}, 'phone');
const lines = new Set();
net.createServer(from => {
  lines.add(from); from.on('close', () => lines.delete(from));
  const to = net.connect(3998, '127.0.0.1'); let first = true, line = '';
  from.on('data', d => { if (first) { line = d.toString('latin1').split('\r\n')[0].replace(/id=.*/, ''); log('desktop asks', line); first = false; } });
  from.on('data', d => setTimeout(() => to.writable && to.write(d), 500)); to.pipe(from); // a real network's delay
  for (const s of [from, to]) { s.on('error', e => log('error', line, e.code)); s.on('close', () => { from.destroy(); to.destroy(); }); }
  from.on('close', () => log('desktop closed', line));
}).listen(3997);
const does = {
  up: () => ({}), code: () => call('/api/pair', {}, mine.token),
  say(q) { log('phone says', q.get('status')); phone.send(JSON.stringify({ end: 0, name: 'Andrew', status: q.get('status'), look: B, later: true, ago: 0 })); },
  leave() { log('phone leaves'); phone.close(); }, cut() { log('connection cut'); for (const one of lines) one.destroy(); }, note(q) { log(q.get('text')); },
};
createServer(async (q, r) => { const u = new URL(q.url, 'http://x'); r.end(JSON.stringify(await does[u.pathname.slice(1)]?.(u.searchParams) ?? {})); }).listen(3999);
