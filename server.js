import { createServer } from 'node:http';
import { randomBytes, createHash, createHmac } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { WebSocketServer, WebSocket } from 'ws';
import QRCode from 'qrcode';
import * as db from './db.js';
import * as signin from './signin.js';
import { byHand, cleanBooks, cleanHandBook, isByHand } from './books.js';
import { createCafes } from './cafe.js';
import { cleanLook, cleanSaved } from './public/looks.js';
import { cleanAct, cleanChoices, cleanCustom, cleanStatus, cleanWritten, fitting } from './public/status.js';
import { cleanShare, songLink } from './public/share.js';
import { gather, isList } from './public/tunes.js';
import { applyChange, cleanChange, cleanTaste } from './public/taste.js';
import { cleanDecor } from './public/decor.js';
import { cleanTurn, stateOf } from './public/turns.js';
import { cleanHanded } from './public/sounds.js';
import { buildPage } from './desktop/build-page.mjs';
import { cleanAir } from './public/air.js';
import { languages } from './public/strings.js';

const jamendoId = process.env.JAMENDO_ID ?? '95627194'; // not a secret, it only says which app asks; empty hides Jamendo
const signUpOpen = process.env.SIGN_UP === 'open'; // otherwise only people who were invited can make an account
const maxRooms = Number(process.env.MAX_ROOMS || 1000);
const roomPattern = /^\/r\/([a-f0-9]{24})$/;
const linkPattern = /^\/f\/[a-f0-9]{16}$/;

// Personal links: /f/<public code>. The public code is a hash of a person's
// private id; the room for two people is an HMAC of both public codes, so the
// same pair always gets the same room and nobody else can work it out.
const defaultSecret = 'nearo-default-room-secret';
const roomSecret = process.env.ROOM_SECRET || defaultSecret;
if (roomSecret === defaultSecret) {
  console.warn('ROOM_SECRET is not set. Personal links work, but anyone who reads this code can work out the room for two public links. Set ROOM_SECRET to a long random string and never change it.');
}
const { publicCode } = db;
const pairRoom = (a, b) => createHmac('sha256', roomSecret).update([a, b].sort().join(':')).digest('hex').slice(0, 24);
const rooms = new Map();
const roomFiles = ['shapes', 'places', 'furniture', 'clock', 'motion', 'pets', 'people', 'animals', 'wardrobe', 'pixels', 'dirty', 'view', 'walks', 'yard', 'start3d', 'room'];
const sources = Object.entries({
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/strings.js': ['strings.js', 'text/javascript'],
  '/signin.js': ['signin.js', 'text/javascript'],
  '/reading-key.js': ['reading-key.js', 'text/javascript'],
  '/books-panel.js': ['books-panel.js', 'text/javascript'],
  '/friends.js': ['friends.js', 'text/javascript'],
  '/looks.js': ['looks.js', 'text/javascript'],
  '/decor.js': ['decor.js', 'text/javascript'],
  '/air.js': ['air.js', 'text/javascript'],
  '/pets.js': ['pets.js', 'text/javascript'],
  '/turns.js': ['turns.js', 'text/javascript'],
  '/focus-panel.js': ['focus-panel.js', 'text/javascript'],
  '/status.js': ['status.js', 'text/javascript'],
  '/album.js': ['album.js', 'text/javascript'],
  '/bubbles.js': ['bubbles.js', 'text/javascript'],
  '/photos.js': ['photos.js', 'text/javascript'],
  '/lock.js': ['lock.js', 'text/javascript'],
  '/film.js': ['film.js', 'text/javascript'],
  '/running.js': ['running.js', 'text/javascript'],
  '/day.js': ['day.js', 'text/javascript'],
  '/day-wheel.js': ['day-wheel.js', 'text/javascript'],
  '/sounds.js': ['sounds.js', 'text/javascript'],
  '/sound-panel.js': ['sound-panel.js', 'text/javascript'],
  '/my-songs.js': ['my-songs.js', 'text/javascript'],
  '/share.js': ['share.js', 'text/javascript'],
  '/tunes.js': ['tunes.js', 'text/javascript'],
  '/taste.js': ['taste.js', 'text/javascript'],
  '/phone-music.js': ['phone-music.js', 'text/javascript'],
  '/look-panel.js': ['look-panel.js', 'text/javascript'],
  '/sounds/credits.txt': ['sounds/credits.txt', 'text/plain'],
  ...Object.fromEntries(readdirSync(new URL('./public/sounds/', import.meta.url)).filter(name => name.endsWith('.mp3'))
    .map(name => ['/sounds/' + name, ['sounds/' + name, 'audio/mpeg']])),
  ...Object.fromEntries(roomFiles
    .map(name => ['/room/' + name + '.js', ['room/' + name + '.js', 'text/javascript']])),
  // The café is drawn by the same code from its own folder, so that the files in it find the café's furniture and seats.
  ...Object.fromEntries(roomFiles.filter(name => !['places', 'furniture'].includes(name)).map(name => ['/cafe/room/' + name + '.js', ['room/' + name + '.js', 'text/javascript']])),
  ...Object.fromEntries(['places', 'furniture'].map(name => ['/cafe/room/' + name + '.js', ['cafe/room/' + name + '.js', 'text/javascript']])),
  '/cafe': ['cafe/index.html', 'text/html'],
  '/cafe/app.js': ['cafe/app.js', 'text/javascript'],
  '/cafe/picture.js': ['cafe/picture.js', 'text/javascript'],
  '/cafe/style.css': ['cafe/style.css', 'text/css'],
  ...Object.fromEntries(['night', 'evening', 'day', 'look-0', 'look-1', 'look-2', 'look-3'].map(name => ['/cafe/pictures/' + name + '.webp', ['cafe/pictures/' + name + '.webp', 'image/webp']])),
  ...Object.fromEntries(['looks', 'pets'].map(name => ['/cafe/' + name + '.js', [name + '.js', 'text/javascript']])),
  // Stored pictures of the room, for devices that cannot draw it in 3D.
  ...Object.fromEntries(['night', 'evening', 'day'].flatMap(time => [time, time + '-rain', time + '-snow', time + '-boombox', time + '-wooden', ...[0, 1].flatMap(seat => ['buzz', 'short', 'long', 'messy', 'cat', 'capybara'].map(who => `${time}-${seat}-${who}`))])
    .map(name => ['/room/pictures/' + name + '.webp', ['room/pictures/' + name + '.webp', 'image/webp']])),
  ...Object.fromEntries(['buzz', 'short', 'long', 'messy'].map(hair => ['/room/pictures/tiles-' + hair + '.webp', ['room/pictures/tiles-' + hair + '.webp', 'image/webp']])),
  // Lets the Android app open Nearo links tapped in other apps.
  '/.well-known/assetlinks.json': ['assetlinks.json', 'application/json'],
  // The Android app itself, and the version it compares itself with.
  '/app/version.json': ['app/version.json', 'application/json'],
  '/app/nearo.apk': ['app/nearo.apk', 'application/vnd.android.package-archive'],
  // The same for the Windows program: desktop/publish.mjs writes both files.
  '/app/desktop.json': ['app/desktop.json', 'application/json'],
  '/app/desktop.exe': ['app/desktop.exe', 'application/octet-stream'],
  // The 3D library, straight from its package.
  '/vendor/three.module.js': ['../node_modules/three/build/three.module.js', 'text/javascript'],
  '/vendor/three.core.js': ['../node_modules/three/build/three.core.js', 'text/javascript'],
}).map(([path, [file, type]]) => [path, readFileSync(new URL('./public/' + file, import.meta.url)), type]);

// One version for the whole front end. Both pages carry it, and open pages
// compare it with the server's to notice a deploy and reload themselves.
const hash = sources.reduce((sum, [path, body]) => sum.update(path).update(body), createHash('sha256'));
const version = hash.digest('base64url').slice(0, 16);
const files = new Map(sources.map(([path, raw, type]) => {
  const body = type === 'text/html' ? Buffer.from(raw.toString().replace('__NEARO_VERSION__', version)) : raw;
  // The ETag changes with the content, so a deploy is picked up on the next load.
  const etag = '"' + createHash('sha256').update(body).digest('base64url').slice(0, 22) + '"';
  // Text is also kept compressed: the 3D library is 2 MB without it.
  return [path, [body, type.startsWith('text/') ? type + '; charset=utf-8' : type, etag, type.startsWith('text/') ? gzipSync(body) : null]];
}));

// The room as the Windows program shows it. It asks with the hash of the one it has.
let deskRoom = null;
try { const page = buildPage(); deskRoom = { hash: page.hash, body: JSON.stringify(page) }; } catch (error) { console.error('No room for the desktop:', error.message); }

const roomCode = /^[a-f0-9]{24}$/;

// Display names: plain text, no control characters, at most 20 characters.
function cleanName(value) {
  if (typeof value !== 'string') return '';
  const graphemes = new Intl.Segmenter().segment(value.replace(/\p{Cc}/gu, '').trim());
  return Array.from(graphemes, part => part.segment).slice(0, 20).join('').trim();
}
const personId = /^[a-f0-9]{32}$/;

// What a person says they are doing. Only the kind and their own words are ever
// received or passed on; how long it has lasted stays in their own browser.
const turnOf = person => ({ end: person.end, up: person.up ?? 0, rest: person.rest, from: person.from ?? 0, act: person.act ?? 'write', own: person.own ?? null });
// Live pictures go straight from one browser to the other. The server only knows whether someone's camera
// is on and whether they watch, and hands over what the two browsers say to find each other (film.js).
const LONGEST = 1024, LONGEST_LIST = 8192, LONGEST_FILM = 16_384; // bytes of a message; a list is up to 25 statuses of their own
const filmOf = person => ({ cam: person.cam ?? null, watch: person.watch ?? null });
function cleanFilm(film) {
  const { n, side, sdp, ice } = film ?? {};
  if (!Number.isSafeInteger(n) || n < 0 || !['cam', 'eye'].includes(side)) return null;
  if (typeof sdp === 'string' && sdp.startsWith('v=0')) return { n, side, sdp };
  if (typeof ice?.candidate !== 'string' || ice.candidate.length > 500) return null;
  return { n, side, ice: { candidate: ice.candidate, sdpMid: typeof ice.sdpMid === 'string' ? ice.sdpMid.slice(0, 20) : null, sdpMLineIndex: Number.isSafeInteger(ice.sdpMLineIndex) ? ice.sdpMLineIndex : null } };
}
const statusOf = person => ({ status: person.status ?? 'here', custom: person.custom ?? null });

// Who else is in each of the asker's rooms, for the room list.
function roomStatus(query) {
  const result = {};
  const now = Date.now();
  if (!Array.isArray(query)) return result;
  for (const entry of query.slice(0, 50)) {
    const code = entry?.code;
    if (typeof code !== 'string' || !roomCode.test(code) || rooms.get(code)?.closed) continue;
    const self = typeof entry.id === 'string' && personId.test(entry.id) ? entry.id : null;
    let found = null;
    for (const [id, person] of rooms.get(code) ?? []) {
      if (id === self) continue;
      if (!visible(person, now)) continue;
      if (!found || (online(person, now) && !found.online)) {
        found = { ...turnOf(person), away: Boolean(person.away), online: online(person, now), name: person.name ?? '', ...statusOf(person) };
      }
    }
    result[code] = found;
  }
  return result;
}

function sameOrigin(request) {
  const origin = request.headers.origin;
  return !origin || URL.parse(origin)?.host === request.headers.host;
}

function reply(response, status, data) {
  if (response.headersSent) return;
  if (data === undefined) return response.writeHead(status).end();
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(data));
}

// Resolves to the parsed JSON body, or undefined after replying with an error.
function readJson(request, response, limit = 8192) {
  return new Promise(resolve => {
    let body = '';
    let failed = false;
    request.setEncoding('utf8');
    request.on('data', chunk => {
      if (failed) return;
      body += chunk;
      if (body.length > limit) {
        failed = true;
        reply(response, 413);
        request.destroy();
        resolve(undefined);
      }
    });
    request.on('end', () => {
      if (failed) return;
      try { resolve(JSON.parse(body)); } catch { reply(response, 400); resolve(undefined); }
    });
    request.on('error', () => resolve(undefined));
  });
}

// Resolves to the body as bytes, or undefined after replying with an error.
function readBytes(request, response, limit) {
  return new Promise(resolve => {
    const chunks = [];
    let size = 0;
    request.on('data', chunk => {
      if (size > limit) return;
      size += chunk.length;
      if (size <= limit) return chunks.push(chunk);
      reply(response, 413);
      request.destroy();
      resolve(undefined);
    });
    request.on('end', () => { if (size <= limit) resolve(Buffer.concat(chunks)); });
    request.on('error', () => resolve(undefined));
    request.on('close', () => resolve(undefined)); // the phone lost its connection halfway
  });
}

const cleanRoomName = value => cleanName(typeof value === 'string' ? value : '').slice(0, 30);

// Rooms as sent by a browser; anything malformed is dropped.
function cleanRooms(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const room of list.slice(0, 50)) {
    const cleaned = cleanRoom(room);
    if (!cleaned || seen.has(cleaned.code)) continue;
    seen.add(cleaned.code);
    result.push(cleaned);
  }
  return result;
}

function cleanRoom(room) {
  if (typeof room?.code !== 'string' || !roomCode.test(room.code)) return null;
  if (typeof room.id !== 'string' || !personId.test(room.id)) return null;
  const name = cleanRoomName(room.name);
  if (!name) return null;
  const last = Number.isSafeInteger(room.last) && room.last >= 0 ? room.last : 0;
  // auto: whether the name was given automatically; null when not known.
  const auto = typeof room.auto === 'boolean' ? room.auto : null;
  return { code: room.code, name, last, id: room.id, auto };
}

// Simple fixed window limits for the account endpoints, per IP or for everyone together.
const hits = new Map();
function limited(request, key, max, windowMs) {
  const ip = String(request.headers['x-forwarded-for'] ?? '').split(',')[0].trim()
    || request.socket.remoteAddress;
  return overLimit(key + ' ' + ip, max, windowMs);
}
function overLimit(id, max, windowMs) {
  const now = Date.now();
  const entry = hits.get(id);
  if (!entry || now > entry.reset) {
    hits.set(id, { count: 1, reset: now + windowMs });
    return false;
  }
  entry.count++;
  return entry.count > max;
}

// What a device brings along when it moves to another account.
const joining = (request, data) => ({
  rooms: cleanRooms(data?.rooms),
  self: typeof data?.self === 'string' && personId.test(data.self) ? data.self : null,
  token: tokenOf(request),
});

const tokenOf = request => /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1];

async function signedIn(request, response) {
  const token = tokenOf(request);
  const account = token ? await db.accountFor(token) : null;
  if (!account) reply(response, 401);
  return account;
}

// Quick changes are separate requests and can arrive in any order. Each page
// numbers its saves (X-Save: "<page id>.<number>"); saves to one thing run one
// at a time, and one older than the last from the same page is skipped.
const saves = new Map();
function saveInOrder(request, account, thing, write) {
  const [, page, number] = /^([a-f0-9]{16})\.(\d{1,15})$/.exec(request.headers['x-save'] ?? '') ?? [];
  const key = account + ' ' + thing;
  const entry = saves.get(key) ?? { last: new Map(), queue: Promise.resolve() };
  saves.set(key, entry);
  entry.used = Date.now();
  const run = entry.queue.then(async () => {
    if (page && Number(number) < (entry.last.get(page) ?? 0)) return;
    await write();
    if (page) entry.last.set(page, Number(number));
  });
  entry.queue = run.catch(() => {});
  return run;
}

const eightDigits = value => /^\d{8}$/.exec(String(value ?? '').replace(/\D/g, ''))?.[0];

// An invite lives a day, long enough to guess at from many addresses, so wrong
// ones are also counted for everyone together.
const wrongInvites = ['wrong invites', 300, 60 * 60_000];
const manyWrongInvites = () => (hits.get(wrongInvites[0])?.count ?? 0) > wrongInvites[1];
// The same for the code of a café, which opens nothing by itself: someone inside still has to let them in.
const wrongKnocks = ['wrong knocks', 300, 60 * 60_000];
const manyWrongKnocks = () => (hits.get(wrongKnocks[0])?.count ?? 0) > wrongKnocks[1];
async function inviteFrom(code) {
  const from = await db.inviteFrom(code);
  if (!from) overLimit(...wrongInvites);
  return from;
}

// Who can make an account: the first person here, someone with an invite to pair, and a friend
// whom one of the two let in at their café.
async function mayJoin(data) {
  if (signUpOpen || !await db.anyone()) return true;
  if (typeof data?.pass === 'string') return cafes.isNewHere(data.pass);
  const code = typeof data?.invite === 'string' ? eightDigits(data.invite) : null;
  return Boolean(code) && !manyWrongInvites() && Boolean(await inviteFrom(code));
}

const photoId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/, photoDevice = /^[a-f0-9]{32}$/;
const photoKey = /^[A-Za-z0-9+/]{167}=$/; // 125 bytes: see public/lock.js
// A photo as public/lock.js packs it: the length of a JSON head, the head, the locked picture.
// What is in it cannot be checked here, only its shape.
function readSealed(body) {
  if (body.length < 8) return null;
  const end = 4 + body.readUInt32BE(0);
  if (end > 120_000 || end + 28 > body.length) return null;
  let head;
  try { head = JSON.parse(body.toString('utf8', 4, end)); } catch { return null; }
  const { small, words, keys } = head ?? {};
  if (typeof small !== 'string' || typeof words !== 'string' || words.length > 1400 || !keys || typeof keys !== 'object') return null;
  const given = Object.entries(keys);
  if (!given.length || given.length > 40 || !given.every(([device, key]) => photoDevice.test(device) && photoKey.test(key))) return null;
  return { data: body.subarray(end), small: Buffer.from(small, 'base64'), words: Buffer.from(words, 'base64'), keys };
}
// Photos nobody kept are deleted a day after the last one came. When the server slept through
// that, they go at the next start; nothing older than a day is ever handed out.
const maxPhoto = 1_600_000;
let expiry = 0;
function expirePhotos() {
  clearTimeout(expiry);
  expiry = setTimeout(() => db.dropOldPhotos().catch(() => {}), 24 * 60 * 60_000 + 60_000);
  expiry.unref();
}
if (db.enabled) db.dropOldPhotos().then(expirePhotos, () => {});

// Tells both people and answers the one who agreed.
function paired(response, { problem, room, people }) {
  if (problem) return reply(response, problem === 'gone' ? 404 : 409, { problem });
  closeRoom(room, 4006, 'Private home', person => !people.includes(person.account));
  tellPairing(people);
  return reply(response, 200, { room });
}

async function handleApi(request, response, path) {
  if (!sameOrigin(request)) return reply(response, 403);
  const method = request.method;

  if (path === '/api/rooms') {
    if (method !== 'POST') return reply(response, 405);
    const data = await readJson(request, response);
    if (data !== undefined) reply(response, 200, roomStatus(data?.rooms));
    return;
  }
  if (path === '/api/version') {
    if (method !== 'GET') return reply(response, 405);
    return reply(response, 200, { version });
  }
  if (path === '/api/ping') {
    if (method !== 'GET') return reply(response, 405);
    response.writeHead(204, { 'Cache-Control': 'no-store' });
    return response.end();
  }
  if (path === '/api/me/link') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'link', 120, 60 * 60_000)) return reply(response, 429);
    const data = await readJson(request, response);
    if (data === undefined) return;
    if (typeof data?.self !== 'string' || !personId.test(data.self)) return reply(response, 400);
    return reply(response, 200, { code: publicCode(data.self) });
  }
  if (path === '/api/friend') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'friend', 60, 10 * 60_000)) return reply(response, 429);
    const data = await readJson(request, response);
    if (data === undefined) return;
    const friend = data?.friend;
    if (typeof data?.self !== 'string' || !personId.test(data.self)) return reply(response, 400);
    if (typeof friend !== 'string' || !/^[a-f0-9]{16}$/.test(friend)) return reply(response, 400);
    const mine = publicCode(data.self);
    if (mine === friend) return reply(response, 200, { own: true });
    if (!db.enabled) return reply(response, 200, { code: pairRoom(mine, friend) });
    // With accounts a personal link asks to pair; it no longer opens a room.
    const [account, owner] = await Promise.all([db.accountFor(tokenOf(request)), db.linkOwner(friend)]);
    if (account && account === owner.account) return reply(response, 200, { own: true });
    const partner = account && await db.partnerOf(account);
    return reply(response, 200, { name: owner.name, together: Boolean(partner) && partner === owner.account, taken: Boolean(partner) && partner !== owner.account });
  }
  if (path === '/api/config') {
    if (method !== 'GET') return reply(response, 405);
    return reply(response, 200, { accounts: db.enabled, google: db.enabled && signin.googleEnabled, signUp: signUpOpen || !db.inUse, tunes: Boolean(jamendoId) });
  }
  if (path.startsWith('/api/tunes/')) {
    const style = path.slice('/api/tunes/'.length);
    if (method !== 'GET') return reply(response, 405);
    if (!jamendoId || !isList(style)) return reply(response, 404);
    if (limited(request, 'tunes', 60, 10 * 60_000)) return reply(response, 429);
    return tunesOf(style).then(songs => reply(response, 200, { songs }), () => reply(response, 502));
  }
  if (!db.enabled) return reply(response, 404);

  if (path === '/api/account') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'account', 20, 60 * 60_000)) return reply(response, 429);
    const data = await readJson(request, response, 16_384);
    if (data === undefined) return;
    if (!await mayJoin(data)) return reply(response, 403);
    const self = typeof data?.self === 'string' && personId.test(data.self) ? data.self : null;
    const token = await db.createAccount(cleanName(data?.name), cleanRooms(data?.rooms), self, cleanSaved(data?.look));
    return reply(response, 200, { token });
  }
  if (path === '/api/pair/claim') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'claim', 10, 10 * 60_000)) return reply(response, 429);
    const data = await readJson(request, response, 16_384);
    if (data === undefined) return;
    const code = eightDigits(data?.code);
    if (!code) return reply(response, 400);
    const token = await db.claimPairCode(code, joining(request, data));
    if (token) return reply(response, 200, { token });
    // An invite looks the same but means something else; the page moves on to it.
    return reply(response, !manyWrongInvites() && await inviteFrom(code) ? 409 : 404);
  }
  if (path === '/api/invite/look') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'invite look', 20, 10 * 60_000) || manyWrongInvites()) return reply(response, 429);
    const data = await readJson(request, response);
    if (data === undefined) return;
    const code = eightDigits(data?.code);
    if (!code) return reply(response, 400);
    const from = await inviteFrom(code);
    if (!from) return reply(response, await db.isPairCode(code) ? 409 : 404);
    const account = await db.accountFor(tokenOf(request));
    return reply(response, 200, { name: from.name, own: from.id === account });
  }
  if (path === '/api/signin/passkey/options') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'signin options', 120, 10 * 60_000)) return reply(response, 429);
    return reply(response, 200, await signin.passkeyToUse(signin.siteOf(request)));
  }
  if (path === '/api/signin/passkey') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'signin', 30, 10 * 60_000)) return reply(response, 429);
    const data = await readJson(request, response, 16_384);
    if (data === undefined) return;
    const passkey = typeof data?.passkey?.id === 'string' ? await db.passkey(data.passkey.id) : null;
    if (!passkey) return reply(response, 404);
    const counter = await signin.usedPasskey(signin.siteOf(request), data.passkey, passkey);
    if (counter === null) return reply(response, 400);
    await db.countPasskey(passkey.id, counter);
    return reply(response, 200, await db.signIn(passkey.account, joining(request, data)));
  }
  if (signin.googleEnabled && path === '/api/google/start') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'google', 30, 10 * 60_000)) return reply(response, 429);
    const data = await readJson(request, response);
    if (data === undefined) return;
    const account = data?.add === true ? await signedIn(request, response) : null;
    if (data?.add === true && !account) return;
    return reply(response, 200, data?.app === true ? signin.startGoogleInApp(account) : signin.startGoogle(signin.siteOf(request), account));
  }
  if (signin.googleEnabled && path === '/api/google/finish') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'google finish', 30, 10 * 60_000)) return reply(response, 429);
    const data = await readJson(request, response, 16_384);
    if (data === undefined) return;
    const inApp = typeof data?.token === 'string'; // from the Android app
    if (typeof data?.state !== 'string' || !(inApp || typeof data.code === 'string')) return reply(response, 400);
    const found = await (inApp ? signin.finishGoogleInApp(data.token, data.state) : signin.finishGoogle(data.code, data.state));
    if (!found) return reply(response, 400);
    if (found.account) return reply(response, await db.addGoogle(found.account, found.person) ? 204 : 409);
    const account = await db.googleAccount(found.person.sub);
    if (!account) return reply(response, 200, { ticket: signin.holdGoogle(found.person) });
    await db.addGoogle(account, found.person); // the address may have changed
    return reply(response, 200, await db.signIn(account, joining(request, data)));
  }

  // A reading app sends books with its own key, which opens nothing but this.
  if (path === '/api/reading' && method === 'PUT') {
    if (limited(request, 'reading', 300, 10 * 60_000)) return reply(response, 429);
    const reader = await db.readerFor(tokenOf(request));
    if (!reader) return reply(response, 401, { problem: 'key' });
    const data = await readJson(request, response, 512 * 1024);
    if (data === undefined) return;
    const { books, ...wrong } = cleanBooks(data, Date.now());
    if (!books) return reply(response, 400, wrong);
    const saved = await db.saveBooks(reader, books);
    if (saved === null) return reply(response, 409, { problem: 'full' });
    return reply(response, 200, { saved, ignored: data.books.length - saved });
  }

  const account = await signedIn(request, response);
  if (!account) return;

  if (path === '/api/reading') {
    if (method !== 'GET') return reply(response, 405);
    return reply(response, 200, await db.books(account));
  }
  // A book written down by hand. The ones an app sent are not changed or removed here: it would send them again.
  if (path === '/api/me/books' || path.startsWith('/api/me/books/')) {
    const id = path.slice('/api/me/books/'.length) || null;
    if (id ? !isByHand(id) || !['PUT', 'DELETE'].includes(method) : method !== 'POST') return reply(response, id && !isByHand(id) ? 404 : 405);
    if (overLimit('books ' + account, 300, 10 * 60_000)) return reply(response, 429);
    if (method === 'DELETE') {
      await db.removeBook(account, id);
      return reply(response, 204);
    }
    const data = await readJson(request, response);
    if (data === undefined) return;
    const book = cleanHandBook(data);
    if (!book) return reply(response, 400);
    const next = { ...book, id: id ?? byHand + randomBytes(16).toString('hex'), last_read: new Date().toISOString() };
    if (id && !await db.hasBook(account, id)) return reply(response, 404); // removed on another device
    if (await db.saveBooks(account, [next]) === null) return reply(response, 409);
    return reply(response, 200, { id: next.id });
  }
  if (path === '/api/me/reading-keys') {
    if (method === 'GET') return reply(response, 200, { keys: await db.readingKeys(account) });
    if (method !== 'POST') return reply(response, 405);
    if (overLimit('reading key ' + account, 20, 60 * 60_000)) return reply(response, 429);
    return reply(response, 200, { key: await db.createReadingKey(account) });
  }
  const cancelling = /^\/api\/me\/reading-keys\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(path);
  if (cancelling) {
    if (method !== 'DELETE') return reply(response, 405);
    await db.removeReadingKey(account, cancelling[1]);
    return reply(response, 204);
  }
  if (path === '/api/me') {
    if (method !== 'GET') return reply(response, 405);
    const [profile, pairing] = await Promise.all([db.profile(account), db.pairing(account)]);
    return reply(response, 200, { ...profile, pairing });
  }
  if (path === '/api/cafe') { // whether a code opens their own café: then they need not knock
    if (method !== 'POST') return reply(response, 405);
    const data = await readJson(request, response);
    if (data !== undefined) reply(response, 200, { own: cafes.isOwn(await db.sharedHome(account), data?.code) });
    return;
  }
  // Only for looking after the list. People become friends at the café, where both agree (cafe.js).
  if (path === '/api/friends') {
    if (method !== 'GET') return reply(response, 405);
    return reply(response, 200, await db.friends(account));
  }
  const friend = /^\/api\/(friends|blocks)\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/.exec(path);
  if (friend) {
    const [, list, other] = friend;
    if (method === 'DELETE') await (list === 'friends' ? db.unfriend : db.unblock)(account, other);
    else if (method === 'PUT' && list === 'blocks') {
      if (!(await db.friends(account)).friends.some(({ id }) => id === other)) return reply(response, 404);
      await db.block(account, other);
    } else return reply(response, 405);
    await cafes.friendsChanged([account, other]);
    return reply(response, 204);
  }
  if (path === '/api/pairing') {
    if (method === 'GET') return reply(response, 200, await db.pairing(account));
    if (method !== 'DELETE') return reply(response, 405);
    const ended = await db.unpair(account);
    if (ended) {
      closeRoom(ended.room, 4007, 'Pairing ended');
      cafes.close(ended.room, 4007, 'Pairing ended');
      tellPairing(ended.people);
    }
    return reply(response, 204);
  }
  if (path === '/api/invite') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'invite', 20, 60 * 60_000)) return reply(response, 429);
    if (await db.partnerOf(account)) return reply(response, 409);
    const { code, expires } = await db.createInvite(account);
    return reply(response, 200, { code, expires, link: signin.siteOf(request).origin + '/invite#' + code });
  }
  if (path === '/api/invite/accept') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'invite accept', 20, 10 * 60_000) || manyWrongInvites()) return reply(response, 429);
    const data = await readJson(request, response);
    if (data === undefined) return;
    const code = eightDigits(data?.code);
    if (!code) return reply(response, 400);
    const result = await db.acceptInvite(account, code, pairRoom);
    if (result.problem === 'gone') overLimit(...wrongInvites);
    return paired(response, result);
  }
  if (path === '/api/asks') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'ask', 10, 10 * 60_000)) return reply(response, 429);
    const data = await readJson(request, response);
    if (data === undefined) return;
    if (typeof data?.link !== 'string' || !/^[a-f0-9]{16}$/.test(data.link)) return reply(response, 400);
    if (await db.partnerOf(account)) return reply(response, 409);
    await db.askToPair(account, data.link);
    const { account: owner } = await db.linkOwner(data.link);
    if (owner) tellPairing([owner]);
    return reply(response, 204);
  }
  const asked = /^\/api\/asks\/([a-f0-9-]{36})$/.exec(path);
  if (asked) {
    if (method === 'POST') return paired(response, await db.acceptAsk(account, asked[1], pairRoom));
    if (method !== 'DELETE') return reply(response, 405);
    await db.refuseAsk(account, asked[1]);
    return reply(response, 204);
  }
  if (path === '/api/photos') {
    if (method !== 'GET') return reply(response, 405);
    return reply(response, 200, await db.photos(account, new URL(request.url, 'http://localhost').searchParams.get('device') ?? ''));
  }
  if (path === '/api/photo-device') {
    if (method !== 'PUT') return reply(response, 405);
    const data = await readJson(request, response);
    if (data === undefined) return;
    const key = typeof data?.key === 'string' && /^[A-Za-z0-9+/]{87}=$/.test(data.key) ? Buffer.from(data.key, 'base64') : null;
    if (key?.length !== 65 || key[0] !== 4) return reply(response, 400);
    if (overLimit('photo device ' + account, 60, 60 * 60_000)) return reply(response, 429);
    const id = createHash('sha256').update(key).digest('hex').slice(0, 32);
    if (await db.addPhotoDevice(account, id, data.key)) tell([account, await db.partnerOf(account)], 'photos');
    return reply(response, 200, { id });
  }
  if (path === '/api/photo-keys') { // a device hands on the keys it has
    if (method !== 'POST') return reply(response, 405);
    const data = await readJson(request, response, 32_768);
    if (data === undefined) return;
    if (!Array.isArray(data) || data.length > 100 || !data.every(given => photoId.test(given?.photo) && photoDevice.test(given.device) && photoKey.test(given.key))) return reply(response, 400);
    if (await db.givePhotoKeys(account, data)) tell([account, await db.partnerOf(account)], 'photos');
    return reply(response, 204);
  }
  const [, photo, small] = /^\/api\/photos\/([a-f0-9-]{36})(\/small)?$/.exec(path) ?? [];
  if (photo && !photoId.test(photo)) return reply(response, 404);
  if (photo) {
    if (method === 'GET') {
      const found = await db.photo(account, photo, small ? 'small' : 'data');
      if (!found) return reply(response, 404);
      response.writeHead(200, { 'Content-Type': found.sealed ? 'application/octet-stream' : 'image/jpeg', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      return response.end(found.bytes);
    }
    if (small) return reply(response, 405);
    if (method === 'PUT') {
      if (overLimit('photo ' + account, 60, 60 * 60_000)) return reply(response, 429);
      const body = await readBytes(request, response, maxPhoto);
      if (body === undefined) return;
      const sealed = readSealed(body);
      if (!sealed) return reply(response, 400);
      const result = await db.addPhoto(account, photo, sealed);
      if (result !== 'ok') return reply(response, 409, { problem: result });
      expirePhotos();
    } else if (method === 'POST') { // kept or not by its sender; or seen, and maybe a heart or a wave
      const data = await readJson(request, response);
      if (data === undefined) return;
      if (typeof data?.kept === 'boolean') {
        const result = await db.keepPhoto(account, photo, data.kept);
        if (result !== 'ok') return reply(response, result === 'full' ? 409 : 404);
      } else if (!await db.answerPhoto(account, photo, { heart: data?.heart === true, wave: data?.wave === true })) return reply(response, 404);
    } else if (method === 'DELETE') await db.removePhoto(account, photo);
    else return reply(response, 405);
    tell([account, await db.partnerOf(account)], 'photos');
    return reply(response, 204);
  }
  if (path === '/api/me/name') {
    if (method !== 'PUT') return reply(response, 405);
    const data = await readJson(request, response);
    if (data === undefined) return;
    await saveInOrder(request, account, 'name', () => db.setName(account, cleanName(data?.name)));
    return reply(response, 204);
  }
  if (path === '/api/me/rooms') {
    if (method !== 'PUT') return reply(response, 405);
    const data = await readJson(request, response);
    if (data === undefined) return;
    const room = cleanRoom(data);
    if (!room) return reply(response, 400);
    await saveInOrder(request, account, 'room ' + room.code, () => db.saveRoom(account, room));
    return reply(response, 204);
  }
  if (path === '/api/me/look') {
    if (method !== 'PUT') return reply(response, 405);
    const data = await readJson(request, response);
    if (data === undefined) return;
    // A page still open from before there were outfits would wipe all but two of them.
    const look = 'outfits' in Object(data) ? cleanSaved(data) : null;
    if (!look) return reply(response, 400);
    await saveInOrder(request, account, 'look', async () => {
      await db.setLook(account, look);
      tellLook(account, look);
    });
    return reply(response, 204);
  }
  if (path === '/api/me/music') {
    if (method === 'GET') return reply(response, 200, { music: await db.musicOf(account) });
    if (method !== 'PUT') return reply(response, 405);
    if (limited(request, 'music', 120, 10 * 60_000)) return reply(response, 429);
    const data = await readJson(request, response, 65_536);
    if (data === undefined) return;
    const now = Date.now(), change = cleanChange(data, now);
    const music = await db.changeMusic(account, before => applyChange(cleanTaste(before, now), change));
    tellMusic(account, music);
    return reply(response, 200, music);
  }
  if (path === '/api/me/self') {
    if (method !== 'PUT') return reply(response, 405);
    const data = await readJson(request, response);
    if (data === undefined) return;
    if (typeof data?.self !== 'string' || !personId.test(data.self)) return reply(response, 400);
    await db.setSelfIfMissing(account, data.self);
    return reply(response, 204);
  }
  const removing = /^\/api\/me\/rooms\/([a-f0-9]{24})$/.exec(path);
  if (removing) {
    if (method !== 'DELETE') return reply(response, 405);
    await saveInOrder(request, account, 'room ' + removing[1], () => db.removeRoom(account, removing[1]));
    return reply(response, 204);
  }
  if (path === '/api/me/signins') {
    if (method !== 'GET') return reply(response, 405);
    const { passkeys, google } = await db.signIns(account);
    return reply(response, 200, { passkeys: passkeys.map(({ id, added }) => ({ id, added })), google });
  }
  const dropping = /^\/api\/me\/signins\/(passkey|google)\/([\w-]{1,1400})$/.exec(path);
  if (dropping) {
    if (method !== 'DELETE') return reply(response, 405);
    await db.removeSignIn(account, dropping[1], dropping[2]);
    return reply(response, 204);
  }
  if (path === '/api/me/passkey/options') {
    if (method !== 'POST') return reply(response, 405);
    const [{ name }, { passkeys }] = await Promise.all([db.profile(account), db.signIns(account)]);
    return reply(response, 200, await signin.passkeyToAdd(signin.siteOf(request), account, name, passkeys));
  }
  if (path === '/api/me/passkey') {
    if (method !== 'POST') return reply(response, 405);
    const data = await readJson(request, response, 16_384);
    if (data === undefined) return;
    const added = await signin.addedPasskey(signin.siteOf(request), account, data?.passkey);
    if (!added) return reply(response, 400);
    await db.addPasskey(account, added);
    return reply(response, 204);
  }
  if (path === '/api/me/google') {
    if (method !== 'POST') return reply(response, 405);
    const data = await readJson(request, response);
    if (data === undefined) return;
    const person = typeof data?.ticket === 'string' ? signin.heldGoogle(data.ticket) : null;
    if (!person) return reply(response, 400);
    return reply(response, await db.addGoogle(account, person) ? 204 : 409);
  }
  if (path === '/api/pair') {
    if (method !== 'POST') return reply(response, 405);
    if (limited(request, 'pair', 30, 60 * 60_000)) return reply(response, 429);
    const { code, expires } = await db.createPairCode(account);
    const link = signin.siteOf(request).origin + '/pair#' + code;
    const qr = await QRCode.toString(link, { type: 'svg', margin: 1, color: { dark: '#251b15', light: '#f5e8d5' } });
    return reply(response, 200, { code, expires, link, qr });
  }
  return reply(response, 404);
}

const server = createServer((request, response) => {
  const path = request.url.split('?')[0];
  if (path.startsWith('/api/')) {
    handleApi(request, response, path).catch(() => reply(response, 503));
    return;
  }
  if (path === '/app/room.json' && deskRoom) {
    if (new URL(request.url, 'http://x').searchParams.get('have') === deskRoom.hash) return reply(response, 204);
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return response.end(request.method === 'HEAD' ? undefined : deskRoom.body);
  }
  const file = files.get(roomPattern.test(path) || linkPattern.test(path) || ['/pair', '/google', '/invite'].includes(path) ? '/' : path);
  if (!file) return response.writeHead(404).end('Not found');
  // no-cache: the browser may keep a copy but must check it with the server each
  // time, and gets a 304 with no body when nothing changed.
  const headers = { 'Cache-Control': 'no-cache', ETag: file[2], 'Referrer-Policy': 'no-referrer', Vary: 'Accept-Encoding' };
  if (request.headers['if-none-match'] === file[2]) return response.writeHead(304, headers).end();
  const zipped = file[3] && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
  response.writeHead(200, { ...headers, 'Content-Type': file[1], ...(zipped && { 'Content-Encoding': 'gzip' }) });
  response.end(zipped ? file[3] : file[0]);
});

const sockets = new WebSocketServer({ noServer: true, maxPayload: LONGEST_FILM });
const cafes = createCafes({
  version, most: maxRooms, cleanName, send, db,
  moved: home => { if (rooms.has(home)) broadcast(rooms.get(home)); },
  atHome: (home, account) => [...rooms.get(home)?.values() ?? []].some(person => person.account === account && person.ws),
  invited: account => { for (const room of rooms.values()) if ([...room.values()].some(person => person.account === account && person.ws)) broadcast(room); },
});
server.on('upgrade', async (request, socket, head) => {
  const url = URL.parse(request.url, 'http://localhost');
  if (!url) return socket.destroy();
  const room = roomPattern.exec(url.pathname)?.[1];
  const id = url.searchParams.get('id'), cafe = db.enabled && url.pathname === '/cafe';
  if (!cafe && (!room || !personId.test(id ?? ''))) return socket.destroy();
  const origin = request.headers.origin;
  if (origin && URL.parse(origin)?.host !== request.headers.host) return socket.destroy();
  const phone = url.searchParams.get('phone') === '1';
  const place = url.searchParams.get('desk') === '1' ? 'desk' : url.searchParams.get('float') === '1' ? 'float' : 'ws';
  // A home only opens for the people who live there. A browser cannot add a
  // header here, so the page sends its token as a second subprotocol.
  const token = /^nearo, *([\w-]{20,100})$/.exec(request.headers['sec-websocket-protocol'] ?? '')?.[1];
  const failed = () => socket.destroy();
  socket.on('error', failed);
  // A friend comes to the café with its code, or with the pass they got when they were let in.
  const key = cafe && /^nearo-cafe, *(\d{6}|[a-f0-9]{32})$/.exec(request.headers['sec-websocket-protocol'] ?? '')?.[1];
  if (key) {
    const refused = limited(request, 'knock', 40, 10 * 60_000) || key.length === 6 && manyWrongKnocks();
    socket.off('error', failed);
    return sockets.handleUpgrade(request, socket, head, ws => {
      if (refused) { ws.on('error', () => {}); return ws.close(4012, 'Too many tries'); }
      if (!cafes.knock(ws, key, phone) && key.length === 6) overLimit(...wrongKnocks);
    });
  }
  if (cafe) {
    let account = null, home = null, saved = null, ties = null;
    try {
      account = await db.accountFor(token);
      if (account) [home, saved, ties] = await Promise.all([db.sharedHome(account), db.lookOf(account).then(cleanSaved), db.friends(account)]);
    } catch { return socket.destroy(); }
    socket.off('error', failed);
    if (socket.destroyed) return;
    return sockets.handleUpgrade(request, socket, head, ws => {
      if (home) return cafes.join(ws, { home, account, phone, saved, ties });
      ws.on('error', () => {});
      ws.close(4006, 'Not paired');
    });
  }
  let account = null, residents = null, saved = null, decor = null;
  if (db.enabled) {
    try { [account, residents] = await Promise.all([db.accountFor(token), db.residents(room)]); [saved, decor] = await Promise.all([account ? db.lookOf(account).then(cleanSaved) : null, residents && db.decorOf(room)]); } catch { return socket.destroy(); }
  }
  socket.off('error', failed);
  if (socket.destroyed) return;
  sockets.handleUpgrade(request, socket, head, ws => {
    if (residents && !residents.includes(account)) {
      ws.on('error', () => {});
      return residents.length ? ws.close(4006, 'Private home') : ws.close(4007, 'Pairing ended');
    }
    join(ws, room, id, phone, account, Boolean(residents), place, saved, decor);
  });
});

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
}

// Someone is here through a page (ws), the small room on their desktop (desk) or
// floating on their phone (float), or several of them at once.
const devices = person => [person.ws, person.desk, person.float].filter(Boolean);
// The floating room rests whenever the phone's screen is off. They stay for a while, so
// that a friend doesn't see them come and go each time they look at their phone.
const floatRests = Number(process.env.FLOAT_RESTS || 10 * 60_000);
const online = (person, now) => devices(person).length > 0 || Boolean(person.floats && now - person.seen < floatRests);

// A phone that left mid-focus often loses its socket; keep showing it until focus ends.
const visible = (person, now) => online(person, now) || (person.away && person.end > now);

function broadcast(room) {
  const people = [...room.values()];
  const now = Date.now();
  for (const person of people) {
    if (!devices(person).length) continue;
    const cafe = room.closed ? cafes.seenBy(person.code, person.account) : null;
    // A phone that went to the café in the middle of a focus is there, not away.
    const friend = people.find(other => other !== person && visible(other, now) && !(cafe?.friend && !devices(other).length));
    const news = {
      type: 'presence',
      version,
      seat: person.seat,
      decor: room.decor,
      yard: Boolean(room.yard),
      umbrella: person.umbrella !== false,
      cafe,
      now, // both devices time shared moments by this clock
      friend: friend
        ? { ...turnOf(friend), seat: friend.seat, away: Boolean(friend.away), online: online(friend, now), name: friend.name ?? '', look: friend.look ?? null, later: Boolean(friend.later), umbrella: friend.umbrella !== false, share: friend.share ?? null, ...filmOf(friend), ...statusOf(friend) }
        : null,
      air: person.air ?? null, // your own weather and time of day, the same on all your devices
      mine: person.share ?? null, // your own shared song, with the title that was looked up
      left: friend || cafe?.friend ? null : [...said.get(person.code) ?? []].findLast(([id]) => id !== person.id)?.[1] ?? null,
    };
    if (person.ws) send(person.ws, { ...news, desk: Boolean(person.desk), invites: person.account ? cafes.invitesFor(person.account) : [] }); // so the page can call it up
    // The small rooms show what they chose on the page, so they also hear about themselves.
    for (const small of [person.desk, person.float]) if (small) send(small, { ...news, me: { known: person.status !== undefined, page: Boolean(person.ws), lang: person.lang, ...turnOf(person), name: person.name ?? '', look: person.look ?? null, later: person.later !== false, pet: person.saved?.pet ?? null, ...statusOf(person) } });
  }
}

// The title and the artist of a shared song, from the app it is in. Spotify gives only the title.
// Nothing about the person who shares it goes along.
const lookups = { spotify: 'https://open.spotify.com/oembed', youtube: 'https://www.youtube.com/oembed' };
async function nameSong(share) {
  const url = new URL(process.env.SONG_LOOKUP || lookups[share.app]);
  url.searchParams.set('url', share.app === 'youtube' ? 'https://www.youtube.com/watch?v=' + share.id : songLink(share));
  url.searchParams.set('format', 'json');
  const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!response.ok) return null;
  const { title, author_name: author } = await response.json();
  return cleanShare({ ...share, title, artist: share.app === 'youtube' ? String(author ?? '').replace(/ - Topic$/, '') : '' }, Date.now());
}

// Jamendo's songs of a style, the same for everyone and in the same order, asked for twice a day at most.
const tuneLists = new Map(); // style -> { until, songs: a promise, last: the list of before }
function tunesOf(style) {
  const kept = tuneLists.get(style);
  if (kept?.until > Date.now()) return kept.songs;
  const entry = { until: Date.now() + 12 * 60 * 60_000, last: kept?.last };
  entry.songs = askTunes(style).then(songs => (entry.last = songs), error => {
    entry.until = Date.now() + 60_000;
    if (entry.last) return entry.last;
    tuneLists.delete(style);
    throw error;
  });
  if (tuneLists.size > 200) tuneLists.delete(tuneLists.keys().next().value);
  tuneLists.set(style, entry);
  return entry.songs;
}
let tunesAsked = { day: 0, times: 0 };
async function askTunes(style) {
  const day = Math.floor(Date.now() / 86_400_000);
  const songs = await gather(style, async question => {
    // Jamendo allows 35,000 questions a month, for everyone together.
    if (tunesAsked.day !== day) tunesAsked = { day, times: 0 };
    if (++tunesAsked.times > 1000) throw new Error('enough for today');
    const url = (process.env.JAMENDO_URL || 'https://api.jamendo.com/v3.0/') + question + '&client_id=' + encodeURIComponent(jamendoId);
    return (await fetch(url, { signal: AbortSignal.timeout(10_000) })).json();
  });
  if (/^(like|find)-/.test(style)) return songs; // the best first
  // Another order each day, so it does not always start with the same ones.
  const place = new Map(songs.map(({ id }) => [id, createHash('sha256').update(day + id).digest('hex')]));
  return songs.sort((a, b) => (place.get(a.id) < place.get(b.id) ? -1 : 1));
}

const focuses = (room, now = Date.now()) => [...room.values()].some(person => visible(person, now) && stateOf(person, now) === 'focus');

// Either of them may refurnish, the last choice counts, and not while one of them focuses.
// A home keeps it in the database; another room only for as long as someone is around.
function refurnish(code, room, decor) {
  room.refurnishing = (room.refurnishing ?? Promise.resolve()).then(async () => {
    if (!focuses(room)) {
      if (db.enabled && room.closed) await db.setDecor(code, decor);
      room.decor = decor;
    }
  }).catch(error => console.error('Decor not saved:', error.message)).then(() => broadcast(room)); // also when refused, so the page that asked goes back
}

// What people said they were off to do when they left, for whoever stays: room code -> person -> { status, custom, at, name }.
// Only in memory, for a day at most.
const said = new Map();
function remember(code, id, person) {
  const left = said.get(code) ?? new Map();
  left.delete(id);
  left.set(id, { ...statusOf(person), at: person.seen, name: person.name ?? '' });
  while (left.size > 2) left.delete(left.keys().next().value);
  said.delete(code);
  said.set(code, left);
  if (said.size > maxRooms) said.delete(said.keys().next().value);
}

// Sends people out of a room for good (all of them, or those who match).
function closeRoom(code, reason, words, matches = () => true) {
  const room = rooms.get(code);
  if (!room) return;
  for (const [id, person] of room) {
    if (!matches(person)) continue;
    room.delete(id);
    said.get(code)?.delete(id);
    const open = devices(person);
    person.ws = person.desk = person.float = null;
    for (const ws of open) ws.close(reason, words);
  }
  if (room.size) broadcast(room);
  else { rooms.delete(code); said.delete(code); }
}

// Their open pages look up what changed.
function tell(accounts, type) {
  for (const room of rooms.values()) {
    for (const person of room.values()) if (person.account && accounts.includes(person.account)) for (const ws of devices(person)) send(ws, { type });
  }
}
function tellMusic(account, music) {
  for (const room of rooms.values()) {
    for (const person of room.values()) if (person.account === account && person.ws) send(person.ws, { type: 'music', music });
  }
}
// The look chosen last, on any device, is the one that all of them and the friend show.
function tellLook(account, saved) {
  cafes.wears(account, saved);
  for (const room of rooms.values()) {
    const mine = [...room.values()].filter(person => person.account === account);
    for (const person of mine) {
      person.saved = saved;
      person.look = cleanLook(saved);
      if (person.ws) send(person.ws, { type: 'look', look: saved });
    }
    if (mine.length) broadcast(room);
  }
}
const tellPairing = accounts => tell(accounts, 'pairing');

// account is null without one; closed is true for a home.
// place is ws for a page, desk for the desktop program and float for the phone's floating room; those two
// share the seat with an open page instead of taking it over.
// saved is what the account wears, or null: then the page says what to show.
// decor is how the home is furnished, as last saved.
function join(ws, code, id, phone, account, closed, place, saved, decor) {
  if (!rooms.has(code)) {
    if (rooms.size >= maxRooms) {
      ws.on('error', () => {});
      ws.close(4005, 'Server busy');
      return;
    }
    rooms.set(code, new Map());
  }
  const room = rooms.get(code);
  room.closed = closed;
  room.decor ??= cleanDecor(decor);
  // At home a person is their account, even when one of their devices has another id.
  if (closed) id = [...room.values()].find(person => person.account === account)?.id ?? id;
  if (!room.has(id) && room.size >= 2) {
    ws.on('error', () => {});
    ws.close(4003, 'Room full');
    return;
  }
  const taken = new Set([...room.values()].map(other => other.seat));
  const person = room.get(id) ?? { end: 0, away: false, seat: taken.has(0) ? 1 : 0 };
  const small = place !== 'ws', previous = person[place];
  person[place] = ws;
  if (place === 'float') person.floats = true;
  Object.assign(person, { id, code, account, saved });
  if (saved) person.look = cleanLook(saved);
  said.get(code)?.delete(id);
  if (!small) {
    person.phone = phone;
    person.away = false;
    person.cam = person.watch = null; // each page starts with its camera off
  }
  room.set(id, person);
  if (closed && !small) cafes.wentHome(code, account);
  previous?.close(4004, 'Opened in another tab');
  if (saved && !small) send(ws, { type: 'look', look: saved }); // it may have missed a change
  if (place === 'desk') send(ws, { type: 'fitting', ...fitting }); // for a status written there
  ws.alive = true;
  ws.on('error', () => ws.terminate());
  ws.on('pong', () => { ws.alive = true; });
  // What was chosen in a small room goes to the page, and a page that opens meanwhile starts with it.
  const tellPage = () => { if (person.ws) send(person.ws, { type: 'set', ...turnOf(person), ...statusOf(person) }); };
  let follows = !small && Boolean(person.desk || person.float) && person.status !== undefined;
  ws.on('message', bytes => {
    if (person[place] !== ws) return;
    let message;
    try { message = JSON.parse(bytes); } catch { return; }
    if (!message || typeof message !== 'object') return;
    if ('film' in message) {
      const film = closed && !small && cleanFilm(message.film), now = Date.now();
      if (!film) return;
      if (now - (person.filmed ?? 0) > 10_000) Object.assign(person, { filmed: now, films: 0 });
      if (++person.films > 200) return; // a link needs about twenty
      for (const other of room.values()) if (other !== person && other.ws) send(other.ws, { type: 'film', film });
      return;
    }
    if (bytes.length > ('choices' in message || 'wrote' in message ? LONGEST_LIST : LONGEST)) return ws.close(1009);
    if ('cam' in message) {
      if (!closed || small) return;
      person.cam = ['on', 'away'].includes(message.cam) ? message.cam : null;
      person.watch = ['small', 'large'].includes(message.watch) ? message.watch : null;
      return broadcast(room);
    }
    if ('react' in message) {
      const kind = message.react;
      if (!['wave', 'heart', 'drink', 'warm', 'toast'].includes(kind)) return;
      const now = Date.now();
      if (now - (person.reacted ?? 0) < 2000) return;
      person.reacted = now;
      for (const other of room.values()) {
        if (other === person) continue;
        for (const device of devices(other)) send(device, { type: 'react', kind });
        if (!devices(other).length && other.floats) other.missed = kind; // for when they look at their phone again
      }
      for (const device of devices(person)) if (device !== ws) send(device, { type: 'react', kind, mine: true });
      return;
    }
    // The page on a computer says which language it is in, for the desktop program there.
    if ('lang' in message) {
      if (small || !Object.hasOwn(languages, message.lang) || message.lang === person.lang) return;
      person.lang = message.lang;
      return broadcast(room);
    }
    // The page on a computer hands its sounds to the desktop program there, which says when it plays them. Nothing is kept.
    if ('sounds' in message) {
      if (place === 'desk' && person.ws) send(person.ws, { type: 'took', part: message.sounds?.took === 'music' ? 'music' : 'room' });
      if (place === 'ws' && person.desk) send(person.desk, { type: 'sounds', sounds: cleanHanded(message.sounds) });
      return;
    }
    // The same way it hands over what the program offers to do. Only to their own computer, and nothing is kept.
    if ('choices' in message) {
      if (place === 'ws' && person.desk) send(person.desk, { type: 'choices', choices: cleanChoices(message.choices) });
      return;
    }
    // And back: what was written there goes into the page's own list. The program says it again until the page has it.
    if ('wrote' in message) {
      if (small && person.ws) send(person.ws, { type: 'wrote', own: cleanWritten(message.wrote) });
      return;
    }
    // A song shown to the other one. Only in memory, and gone when the page closes.
    if ('share' in message) {
      const now = Date.now(), share = cleanShare(message.share, now);
      if (small || message.share && !share) return;
      person.share = share?.app ? { ...share, title: '', artist: '' } : share;
      broadcast(room);
      if (share?.app && now - (person.asked ?? 0) >= 1000) {
        person.asked = now;
        const asked = person.share;
        nameSong(asked).then(named => {
          if (!named || person.share !== asked) return;
          person.share = named;
          broadcast(room);
        }).catch(() => {}); // it can still be opened without its name
      }
      return;
    }
    if ('air' in message) {
      const air = cleanAir(message.air, Date.now());
      if (!air || air.at <= (person.air?.at ?? 0)) return; // the newest choice counts
      person.air = air;
      return broadcast(room);
    }
    if ('decor' in message) return refurnish(code, room, cleanDecor(message.decor));
    // Both go out to the yard or back in together, and not while one of them focuses. Only in memory.
    if ('yard' in message) {
      if (typeof message.yard === 'boolean' && !focuses(room)) room.yard = message.yard;
      return broadcast(room);
    }
    // Each puts their own umbrella up or away. In memory too, and up at first.
    if ('umbrella' in message) {
      if (typeof message.umbrella === 'boolean') person.umbrella = message.umbrella;
      return broadcast(room);
    }
    const { away = false, name, look, status, custom, later, ago } = message;
    const turn = cleanTurn(message, Date.now());
    if (!turn) return;
    if (typeof away !== 'boolean') return;
    if (small) {
      // A program from before the rhythms sends only the end, which may be of a turn that it did not start.
      if (message.rest === undefined && turn.end === person.end) Object.assign(turn, turnOf(person));
      if (message.act === undefined) Object.assign(turn, cleanAct(person)); // nor does it know what you do meanwhile
      Object.assign(person, turn, { status: cleanStatus(status, custom), later: person.later ?? true, changed: Date.now() });
      person.custom = person.status === 'custom' ? cleanCustom(custom) : null;
      if (person.name === undefined) Object.assign(person, { name: cleanName(name), look: cleanLook(person.saved ?? look) });
      tellPage();
      return broadcast(room);
    }
    person.away = away;
    person.name = cleanName(name);
    // A page that was open while another device changed the look still sends the old one.
    person.look = cleanLook(person.saved ?? look);
    person.later = later === true; // waves wait until their focus ends
    // ago: how long since something was chosen on this page. The newest choice counts.
    const older = !(Number.isSafeInteger(ago) && ago >= 0) || Date.now() - ago < (person.changed ?? 0);
    if (follows && older) tellPage();
    else {
      Object.assign(person, turn);
      person.status = cleanStatus(status, custom);
      person.custom = person.status === 'custom' ? cleanCustom(custom) : null;
      person.changed = Date.now();
    }
    follows = false;
    broadcast(room);
  });
  ws.on('close', reason => {
    if (person[place] !== ws) return;
    person[place] = null;
    if (!small) person.share = person.cam = person.watch = null;
    person.seen = Date.now();
    if (place === 'float' && reason === 4000) person.floats = false; // switched off
    // Phones (iOS especially) may freeze before sending away; treat a mid-focus drop as away.
    if (!small && person.phone && person.end > person.seen) person.away = true;
    if (!online(person, person.seen)) remember(code, id, person);
    broadcast(room);
  });
  broadcast(room);
  if (small && person.missed) send(ws, { type: 'react', kind: person.missed });
  person.missed = null;
}

setInterval(() => {
  for (const ws of sockets.clients) {
    if (!ws.alive) ws.terminate();
    else {
      ws.alive = false;
      ws.ping();
    }
  }
  cafes.sweep();
  const now = Date.now();
  for (const [code, room] of rooms) {
    for (const [id, person] of room) {
      if (person.floats && !online(person, now)) {
        person.floats = false;
        remember(code, id, person);
        broadcast(room);
      }
      if (!devices(person).length && Date.now() - person.seen > 60 * 60 * 1000) room.delete(id);
    }
    if (!room.size) rooms.delete(code);
  }
  for (const [code, left] of said) {
    for (const [id, { at }] of left) if (Date.now() - at > 24 * 60 * 60 * 1000) left.delete(id);
    if (!left.size) said.delete(code);
  }
}, 10_000).unref();

setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of hits) if (now > entry.reset) hits.delete(key);
  for (const [key, entry] of saves) if (now - entry.used > 10 * 60_000) saves.delete(key);
}, 60_000).unref();

if (db.enabled) db.anyone().catch(error => console.error('Database setup failed:', error.message));

server.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
  console.log('Nearo is running on port ' + server.address().port);
});
