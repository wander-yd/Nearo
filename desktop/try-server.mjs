// For try.ps1: a real Nearo on port 3998 with two paired people, and the friend's side of it.
// Port 3999 takes plain requests: /code, /token, /seen, /heard, /say?status=eat&words=mine&act=code&shirt=2&react=wave, /turn?in=10&rest=20 or ago=900 (seconds), /hand?song=lofi-b&playing=1&stay=5, /air?weather=rain&time=night, /leave, /pet, /paint?how=blue or broken, /restart, /up
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { WebSocket } from 'ws';

const site = 'http://localhost:3998', sleep = ms => new Promise(done => setTimeout(done, ms));
const env = { ...process.env, PORT: '3998', ROOM_SECRET: 'try', SIGN_UP: 'open', DATABASE_URL: process.env.TRY_DATABASE_URL ?? 'postgres://postgres:root@localhost:5432/postgres' };
let server, usual;
async function start() {
  server = spawn(process.execPath, ['server.js'], { cwd: new URL('..', import.meta.url), env, stdio: 'inherit' });
  for (let i = 0; i < 50; i++) { try { await fetch(site); return; } catch { await sleep(200); } }
}
const call = async (path, body, token, method = 'POST') => {
  const response = await fetch(site + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) }, body: JSON.stringify(body) });
  return response.status === 200 ? response.json() : {};
};
const black = { hair: 'short', hairColour: 0, top: 'hoodie', shirt: 4, hood: true, extras: ['ears'] };
const hex32 = () => randomBytes(16).toString('hex');

await start();
const mine = await call('/api/account', { name: 'Andrew', rooms: [], self: hex32() }), friends = await call('/api/account', { name: 'Ebby', rooms: [], self: hex32() });
const { code } = await call('/api/invite', {}, friends.token), { room } = await call('/api/invite/accept', { code }, mine.token);

const state = { end: 0, name: 'Ebby', status: 'laptop', look: { hair: 'long', hairColour: 1, top: 'hoodie', shirt: 5, hood: true, extras: ['ears'] }, later: false };
const friend = hex32();
let ws, heard = [], wanted = true;
function enter() {
  ws = new WebSocket(site.replace('http', 'ws') + '/r/' + room + '?id=' + friend, ['nearo', friends.token]);
  ws.on('open', () => ws.send(JSON.stringify(state)));
  ws.on('message', bytes => heard.push(JSON.parse(bytes)));
  ws.on('close', () => { if (wanted) setTimeout(enter, 500); });
  ws.on('error', () => {});
}
enter();

const does = {
  up: () => ({ room }),
  code: () => call('/api/pair', {}, mine.token),
  token: () => ({ token: mine.token }),
  seen: () => heard.findLast(m => m.type === 'presence')?.friend ?? {},
  heard: () => heard.filter(m => m.type === 'react').map(m => m.kind),
  say(asked) {
    if (asked.get('react')) return void ws.send(JSON.stringify({ react: asked.get('react') }));
    if (asked.get('status')) Object.assign(state, { status: asked.get('status'), custom: { emoji: '', words: asked.get('words') ?? '' }, end: 0 });
    if (asked.get('act')) Object.assign(state, { act: asked.get('act'), end: Date.now() + 600_000, from: Date.now() });
    if (asked.get('shirt')) state.look.shirt = Number(asked.get('shirt'));
    ws.send(JSON.stringify(state));
  },
  // Andrew's page hands over other sounds.
  async hand(asked) {
    const page = new WebSocket(site.replace('http', 'ws') + '/r/' + room + '?id=' + hex32(), ['nearo', mine.token]);
    await new Promise(done => page.on('open', done));
    page.send(JSON.stringify({ sounds: { music: asked.get('song'), room: [{ file: 'rain-soft', level: 1 }, { file: 'ear-cat-purr', level: 1 }], playing: { music: asked.get('playing') === '1' } } }));
    let took = '';
    page.on('message', text => { const news = JSON.parse(text); if (news.type === 'took') took += news.part + ' '; });
    await sleep(Number(asked.get('stay') ?? 0) * 1000 + 500);
    page.close();
    return { took };
  },
  // Andrew's page opens with an empty list of its own statuses, and hears which were written in the program.
  async written() {
    const page = new WebSocket(site.replace('http', 'ws') + '/r/' + room + '?id=' + hex32(), ['nearo', mine.token]);
    const wrote = [];
    page.on('message', text => { const news = JSON.parse(text); if (news.type === 'wrote') wrote.push(news.own); });
    await new Promise(done => page.on('open', done));
    page.send(JSON.stringify({ choices: { now: [], focus: [], own: [] } }));
    await sleep(1500);
    page.close();
    return { wrote };
  },
  // Andrew chooses a status in Nearo.
  async mine(asked) {
    const page = new WebSocket(site.replace('http', 'ws') + '/r/' + room + '?id=' + hex32(), ['nearo', mine.token]);
    await new Promise(done => page.on('open', done));
    page.send(JSON.stringify({ end: 0, name: 'Andrew', status: asked.get('status'), later: true, ago: 0 }));
    await sleep(500);
    page.close();
  },
  // Andrew's page on this computer is in this language.
  async lang(asked) {
    const page = new WebSocket(site.replace('http', 'ws') + '/r/' + room + '?id=' + hex32(), ['nearo', mine.token]);
    await new Promise(done => page.on('open', done));
    page.send(JSON.stringify({ lang: asked.get('is') }));
    await sleep(500);
    page.close();
  },
  // Andrew chooses the weather and the time of day in Nearo.
  async air(asked) {
    const page = new WebSocket(site.replace('http', 'ws') + '/r/' + room + '?id=' + hex32(), ['nearo', mine.token]);
    await new Promise(done => page.on('open', done));
    page.send(JSON.stringify({ air: { weather: asked.get('weather'), time: asked.get('time') ?? 'auto', at: Date.now() } }));
    await sleep(500);
    page.close();
  },
  leave() { wanted = false; state.status = 'sleep'; ws.send(JSON.stringify(state)); setTimeout(() => ws.close(), 300); },
  // Andrew's page starts a focus that ends in so many seconds, or one that has been counting up for so many.
  async turn(asked) {
    const now = Date.now(), page = new WebSocket(site.replace('http', 'ws') + '/r/' + room + '?id=' + hex32(), ['nearo', mine.token]);
    const up = now - asked.get('ago') * 1000, turn = asked.has('ago') ? { end: up + 4 * 3600_000, up } : { end: now + asked.get('in') * 1000, rest: asked.get('rest') * 1000, from: now };
    await new Promise(done => page.on('open', done));
    page.send(JSON.stringify({ ...turn, name: 'Andrew', status: 'here', later: true, ago: 0 }));
    setTimeout(() => page.close(), 500);
  },
  dress: () => call('/api/me/look', { ...black, slot: 0, outfits: [black] }, mine.token, 'PUT'),
  pet: () => call('/api/me/look', { ...black, slot: 0, outfits: [black], pet: { animal: 'rabbit', styles: { rabbit: { coat: 'white', load: 'none', wear: ['crown', 'scarf'] } } } }, mine.token, 'PUT'),
  async paint(asked) { // another room on the site
    const page = new URL('./page/desk.js', import.meta.url), text = usual ??= readFileSync(page, 'utf8');
    writeFileSync(page, asked.get('how') === 'broken' ? 'nothing();\n' + text : text + "document.documentElement.style.filter = 'hue-rotate(200deg)';\n");
    server.kill(); await sleep(1500); await start();
  },
  async restart() { server.kill(); await sleep(1500); wanted = true; state.status = 'here'; heard = []; await start(); enter(); },
};
createServer(async (request, response) => {
  const url = new URL(request.url, 'http://localhost');
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify(await does[url.pathname.slice(1)]?.(url.searchParams) ?? {}));
}).listen(3999);
