import { createRoom, modes, radios, seats as seatDefaults, graphicPresets, graphics } from '/room/room.js';
import { LIFTS } from '/room/places.js';
import { createDay, midnight, since, totals } from '/day.js';
import { createDayWheel } from '/day-wheel.js';
import { cleanLook, cleanSaved, presets, shirts } from '/looks.js';
import { mountLookPanel } from '/look-panel.js';
import { animals, styleOf } from '/pets.js';
import { album, cleanAlbum, keepAlbum } from '/album.js';
import { mountFocusPanel } from '/focus-panel.js';
import { cleanTurn, noTurn, overAt, quiet, restAfter, rests, stateOf, turnFor } from '/turns.js';
import { cleanDecor, parts as decorParts, setOf, sets } from '/decor.js';
import { airChoices, cleanAir } from '/air.js';
import { createBubbles, pixels } from '/bubbles.js';
import { cameraFits, createPhotos, forgetDevice } from '/photos.js';
import { createFilm } from '/film.js';
import { createRunning } from '/running.js';
import { createAlarm, createSounds, firstStations } from '/sounds.js';
import { mountSoundPanel } from '/sound-panel.js';
import { createMySongs } from '/my-songs.js';
import { cleanShare, musicApps } from '/share.js';
import { createTunes } from '/tunes.js';
import { applyChange, changeOf, cleanTaste } from '/taste.js';
import { createPhoneMusic } from '/phone-music.js';
import { cleanAct, cleanCustom, cleanStatus, emojiFor, fromWords, fitsFocus, fitting, groups, motions, ownDoes, poseOf, statuses } from '/status.js';
import { setupReadingKey } from '/reading-key.js';
import { setupBooks } from '/books-panel.js';
import { setupFriends } from '/friends.js';
import { ahead, askApp, createPasskey, googleFits, passkeyFits, passkeyKind, usePasskey } from '/signin.js';
import { browserLanguage, languages, strings } from '/strings.js';

const langKey = 'body-doubling:lang';
let lang;
try { lang = localStorage.getItem(langKey); } catch {}
if (!Object.hasOwn(strings, lang ?? '')) lang = browserLanguage(navigator.language);
const t = (key, ...args) => {
  const value = strings[lang][key];
  return typeof value === 'function' ? value(...args) : value;
};
const capital = word => word[0].toUpperCase() + word.slice(1);
const langListeners = [];
const myNameKey = 'body-doubling:name';
const cleanName = value => Array.from(
  new Intl.Segmenter().segment(String(value ?? '').replace(/\p{Cc}/gu, '').trim()),
  part => part.segment).slice(0, 20).join('').trim();
let myName = '';
try { myName = cleanName(localStorage.getItem(myNameKey)); } catch {}

// Fill text marked with data-i18n / data-i18n-label in a document.
function applyStatic(doc = document) {
  doc.documentElement.lang = languages[lang][1];
  for (const el of doc.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of doc.querySelectorAll('[data-i18n-label]')) {
    el.setAttribute('aria-label', t(el.dataset.i18nLabel));
    if (el.matches('.card-acts button')) el.title = t(el.dataset.i18nLabel);
  }
  for (const el of doc.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of doc.querySelectorAll('.langs')) {
    if (!el.children.length) el.append(...Object.entries(languages).map(([code, [name, tag]]) => {
      const button = doc.createElement('button');
      Object.assign(button, { type: 'button', className: 'subtle', lang: tag, textContent: name });
      button.dataset.lang = code;
      return button;
    }));
    for (const button of el.children) button.setAttribute('aria-pressed', String(button.dataset.lang === lang));
  }
}

// Remember what we last wrote instead of reading the DOM back: browser
// translation replaces the text, and rewriting it makes labels flicker.
let written = new WeakMap();

function setLang(next) {
  lang = next;
  try { localStorage.setItem(langKey, lang); } catch {}
  written = new WeakMap();
  applyStatic();
  for (const listener of langListeners) listener();
  window.nearoFloat?.postMessage('lang ' + languages[lang][1]);
}

document.addEventListener('click', event => {
  const next = event.target.closest?.('[data-lang]')?.dataset.lang;
  if (next && next !== lang) setLang(next);
});
applyStatic();

const lastRoomKey = 'body-doubling:last-room';
const roomsKey = 'body-doubling:rooms';
const roomPath = /^\/r\/[a-f0-9]{24}$/;
const hex = bytes => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), byte =>
  byte.toString(16).padStart(2, '0')).join('');

// The room list lives only in this browser; names are private to this person.
function loadRooms() {
  let rooms;
  try { rooms = JSON.parse(localStorage.getItem(roomsKey)); } catch {}
  if (!Array.isArray(rooms)) {
    rooms = [];
    let lastRoom;
    try { lastRoom = localStorage.getItem(lastRoomKey); } catch {}
    if (roomPath.test(lastRoom ?? '')) rooms.push({ path: lastRoom, name: t('roomN', 1), last: Date.now() });
  }
  return rooms.filter(room => roomPath.test(room?.path ?? '') && typeof room.name === 'string');
}

function saveRooms(rooms) {
  try { localStorage.setItem(roomsKey, JSON.stringify(rooms)); } catch {}
}

function nextName(rooms) {
  const used = new Set(rooms.map(room => room.name));
  let n = 1;
  while (used.has(t('roomN', n))) n++;
  return t('roomN', n);
}


// ---- Optional account: syncs name, room list and per-room identity across devices.
const tokenKey = 'body-doubling:token';
let token = null;
try { token = localStorage.getItem(tokenKey); } catch {}
// Another tab of this browser made or joined an account.
addEventListener('storage', event => { if (event.key === tokenKey) token = event.newValue; });
const roomStoreKey = path => 'body-doubling:' + path;

// The identity this browser uses in a room, created on first need.
function roomIdentity(path) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(roomStoreKey(path))); } catch {}
  if (/^[a-f0-9]{32}$/.test(saved?.id ?? '')) return saved.id;
  const id = hex(16);
  try { localStorage.setItem(roomStoreKey(path), JSON.stringify({ ...saved, id, end: saved?.end ?? 0 })); } catch {}
  return id;
}

function setRoomIdentity(path, id) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(roomStoreKey(path))); } catch {}
  if (saved?.id === id) return;
  try { localStorage.setItem(roomStoreKey(path), JSON.stringify({ ...saved, id, end: saved?.end ?? 0 })); } catch {}
}

// One private id per person. It never appears in a link: the server turns it
// into the public code of the personal link /f/<code>.
const selfKey = 'body-doubling:self';
function selfId() {
  let id = null;
  try { id = localStorage.getItem(selfKey); } catch {}
  if (/^[a-f0-9]{32}$/.test(id ?? '')) return id;
  id = hex(16);
  try { localStorage.setItem(selfKey, id); } catch {}
  return id;
}

async function myLink() {
  const response = await fetch('/api/me/link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ self: selfId() }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(response.status);
  return location.origin + '/f/' + (await response.json()).code;
}

// Copies the personal link; if the clipboard is not allowed, shows it in input to copy by hand.
async function copyMyLink(say, input) {
  let url;
  try {
    url = await myLink();
  } catch {
    say('accountError');
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    say('copied');
    input.hidden = true;
  } catch {
    say('copyBelow');
    input.value = url;
    input.hidden = false;
    input.select();
  }
}

const roomPayload = room => ({ code: room.path.slice(3), name: room.name, last: room.last ?? 0, id: roomIdentity(room.path), auto: room.auto ?? null });

// Numbers this page's saves, so the server can tell which of two is newer.
const pageId = hex(8);
let saveNumber = 0;

async function api(path, { method = 'GET', body, auth = true, timeout = 8000 } = {}) {
  const headers = {};
  const raw = body instanceof Blob; // a photo
  if (body !== undefined) headers['Content-Type'] = raw ? body.type : 'application/json';
  if (auth && token) headers.Authorization = 'Bearer ' + token;
  if (method === 'PUT' || method === 'DELETE') headers['X-Save'] = pageId + '.' + ++saveNumber;
  return fetch(path, {
    method,
    headers,
    body: body === undefined || raw ? body : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
    // Saves to the account must survive the page closing right after a change. Only small ones can.
    keepalive: method !== 'GET' && !raw,
  });
}

function setToken(next) {
  if (next !== token) forgetTaste();
  token = next;
  try {
    if (next) localStorage.setItem(tokenKey, next);
    else localStorage.removeItem(tokenKey);
  } catch {}
}

// ---- Songs you like, stations and the last song, the same on all your devices. tasteKey: what the account had when
// this browser last heard from it, so only what changed here since then is sent.
const tasteKey = 'body-doubling:taste';
let taste = null; // { came(music), send() }, once there are sounds
let cameTaste; // what came before that
function forgetTaste() {
  try { localStorage.removeItem(tasteKey); } catch {}
}
const noTaste = cleanTaste(null, 0);
function knownTaste() {
  try { return cleanTaste(JSON.parse(localStorage.getItem(tasteKey)), Infinity); } catch { return noTaste; }
}
// On a new device the stations are the ones everybody starts with, nobody's choice.
const startTaste = { ...noTaste, stations: firstStations };
function syncTaste(sounds) {
  let timer = 0, sending = false;
  // base: what the news was made from; whatever changed here since then stays.
  function take(music, base) {
    const news = cleanTaste(music, Infinity), mine = changeOf(base, sounds.taste());
    try { localStorage.setItem(tasteKey, JSON.stringify(news)); } catch { return; }
    sounds.takeTaste(applyChange(news, mine));
  }
  function send() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const now = sounds.taste(), change = token && changeOf(knownTaste(), now);
      if (!change || sending) return;
      sending = true;
      const mine = token;
      try {
        const response = await api('/api/me/music', { method: 'PUT', body: change });
        if (response.ok && token === mine) take(await response.json(), now);
        else if (response.status === 401) setToken(null);
        sending = false;
        if (response.ok) send(); // what changed meanwhile
      } catch { sending = false; } // goes along with the next change
    }, 1500);
  }
  const came = music => {
    if (sending) return;
    if (music) take(music, localStorage.getItem(tasteKey) ? knownTaste() : startTaste);
    send();
  };
  // Another device may have been used while this page was not connected.
  async function ask() {
    if (!token) return;
    const response = await api('/api/me/music').catch(() => null);
    if (response?.ok) came((await response.json()).music);
  }
  return { send, came, ask };
}

function quietly(promise) {
  promise.then(response => { if (response.status === 401) setToken(null); }).catch(() => {});
}

function pushRoom(room) {
  if (token) quietly(api('/api/me/rooms', { method: 'PUT', body: roomPayload(room) }));
}

function pushRemove(room) {
  if (token) quietly(api('/api/me/rooms/' + room.path.slice(3), { method: 'DELETE' }));
}

// Your outfits live in this browser and, with an account, on it too.
const lookKey = 'body-doubling:look';

function storedLook() {
  try { return cleanSaved(JSON.parse(localStorage.getItem(lookKey))); } catch { return null; }
}

// Looks this device had before it joined another account. They wait in the look
// editor, only on this device, until the person removes them.
const keptLooksKey = 'body-doubling:kept-looks';
function keptLooks() {
  let kept;
  try { kept = JSON.parse(localStorage.getItem(keptLooksKey)); } catch {}
  return { told: kept?.told === true, looks: (Array.isArray(kept?.looks) ? kept.looks : []).map(cleanLook).filter(Boolean) };
}
function saveKeptLooks(kept) {
  try {
    if (kept.looks.length) localStorage.setItem(keptLooksKey, JSON.stringify(kept));
    else localStorage.removeItem(keptLooksKey);
  } catch {}
}
const sameLook = (a, b) => JSON.stringify(cleanLook(a)) === JSON.stringify(cleanLook(b));
// Ready-made looks are always one tap away, so they are not worth keeping.
function keepLooks(saved) {
  const { looks } = keptLooks();
  for (const look of (saved?.outfits ?? []).map(cleanLook)) {
    if (look && ![...Object.values(presets), ...looks].some(known => sameLook(known, look))) looks.push(look);
  }
  saveKeptLooks({ told: false, looks });
}
function forgetSyncedLooks() {
  const saved = storedLook(), kept = keptLooks();
  saveKeptLooks({ ...kept, looks: kept.looks.filter(look => !saved?.outfits.some(outfit => sameLook(look, outfit))) });
}

let lookSaves = 0; // on their way: what the server says meanwhile is older
function pushLook(look) {
  if (!token || !look) return;
  lookSaves++;
  quietly(api('/api/me/look', { method: 'PUT', body: look }).finally(() => { lookSaves--; }));
}

function pushName(name) {
  if (token) quietly(api('/api/me/name', { method: 'PUT', body: { name } }));
}

// Where Nearo opens for this account and who it is paired with: { home, pair: { name } or null, asks }.
// Null without accounts, or while the server cannot be asked.
let pairing = null;
const homeKey = 'body-doubling:home';
function keepPairing(next) {
  if (!roomPath.test('/r/' + next?.home)) return;
  pairing = next;
  try { localStorage.setItem(homeKey, '/r/' + next.home); } catch {}
}
async function readPairing() {
  const response = await api('/api/pairing');
  if (response.status === 401) setToken(null);
  if (!response.ok) throw new Error(response.status);
  keepPairing(await response.json());
}
function homePath() {
  if (pairing) return '/r/' + pairing.home;
  let kept = null;
  try { kept = token && localStorage.getItem(homeKey); } catch {}
  return roomPath.test(kept ?? '') ? kept : null;
}
const partnerName = () => cleanName(pairing?.pair?.name) || t('partner');
const eightDigits = value => /^\d{8}$/.exec(value.replace(/\D/g, ''))?.[0];
const spaced = code => code.slice(0, 4) + ' ' + code.slice(4);

// Pull the account's rooms and name; the account wins for rooms it knows.
// Returns true once this browser holds what the account has.
async function syncAccount() {
  if (!token) return;
  let data;
  try {
    const response = await api('/api/me', { timeout: 4000 });
    if (response.status === 401) return setToken(null);
    if (!response.ok) return;
    data = await response.json();
  } catch {
    return;
  }
  keepPairing(data.pairing);
  const rooms = loadRooms();
  const known = new Set();
  for (const remote of data.rooms ?? []) {
    const path = '/r/' + remote.code;
    if (!roomPath.test(path)) continue;
    known.add(path);
    setRoomIdentity(path, remote.id);
    const local = rooms.find(room => room.path === path);
    if (local) {
      local.name = remote.name;
      local.last = Math.max(local.last ?? 0, remote.last ?? 0);
      if (typeof remote.auto === 'boolean') local.auto = remote.auto;
    } else {
      rooms.push({ path, name: remote.name, last: remote.last ?? 0, ...(typeof remote.auto === 'boolean' && { auto: remote.auto }) });
    }
  }
  for (const room of rooms) if (!known.has(room.path)) pushRoom(room);
  saveRooms(rooms);
  if (/^[a-f0-9]{32}$/.test(data.self ?? '')) {
    try { localStorage.setItem(selfKey, data.self); } catch {}
  } else {
    quietly(api('/api/me/self', { method: 'PUT', body: { self: selfId() } }));
  }
  // The account's look wins; if it has none yet, this browser's look is uploaded.
  const remoteLook = cleanSaved(data.look);
  if (remoteLook) {
    try { localStorage.setItem(lookKey, JSON.stringify(remoteLook)); } catch {}
  } else {
    pushLook(storedLook());
  }
  if (taste) taste.came(data.music);
  else cameTaste = data.music ?? null;
  const remoteName = cleanName(data.name);
  if (remoteName) {
    myName = remoteName;
    try { localStorage.setItem(myNameKey, myName); } catch {}
  } else if (myName) {
    pushName(myName);
  }
  return true;
}

let tunesOn = false, accountsOn = false, googleOn = false, signUpOn = true;
const configReady = fetch('/api/config', { signal: AbortSignal.timeout(4000) })
  .then(response => response.json()).then(config => { tunesOn = Boolean(config.tunes); accountsOn = Boolean(config.accounts); signUpOn = config.signUp !== false; googleOn = config.google === true && googleFits; })
  .catch(() => {});

// Gives this browser an account of its own, with everything it has so far. Two
// tabs opened together must not make one each, so they take turns. Where only invited
// people can have one, the invite they came with goes along; an error's key is what to show.
async function ensureAccount(invite = waitingInvite()) {
  await configReady;
  if (token || !accountsOn) return;
  const create = async () => {
    // What another tab just stored can take a moment to show up in this one.
    await new Promise(resolve => setTimeout(resolve, 200));
    try { token = localStorage.getItem(tokenKey); } catch {}
    if (token) return;
    const everything = () => ({ name: myName, rooms: loadRooms().map(roomPayload), self: selfId(), look: storedLook() });
    const sent = { ...everything(), ...(invite && { invite }) };
    const response = await api('/api/account', { method: 'POST', body: sent, auth: false });
    if (!response.ok) throw Object.assign(new Error(response.status), response.status === 403 && { key: 'inviteOnly' });
    setToken((await response.json()).token);
    // Whatever changed while the account was being made.
    const now = everything(), changed = key => JSON.stringify(now[key]) !== JSON.stringify(sent[key]);
    if (changed('name')) pushName(now.name);
    if (changed('look')) pushLook(now.look);
    if (changed('rooms')) for (const room of loadRooms()) pushRoom(room);
  };
  await (navigator.locks ? navigator.locks.request('nearo-account', create) : create());
}

function showOnly(view) {
  for (const id of ['room-view', 'rooms-view', 'pair-view', 'link-view', 'invite-view']) document.getElementById(id).hidden = id !== view;
}

// ---- Signing in: a passkey, Google, or the 8-digit code from another device.
let signingIn = false; // the page must not reload itself meanwhile
const googleKey = 'body-doubling:google', noteKey = 'body-doubling:note';
const bring = () => ({ rooms: loadRooms().map(roomPayload), self: selfId() });
const post = (path, body = {}, timeout) => api(path, { method: 'POST', body, timeout });
// An invite that waits until this browser is signed in.
const inviteKey = 'body-doubling:invite';
function waitingInvite() {
  try { return sessionStorage.getItem('body-doubling:invite'); } catch { return null; }
}
const optionsFrom = path => async () => {
  const response = await post(path);
  if (!response.ok) throw new Error(response.status);
  return response.json();
};
// Which message fits an error from the browser's passkey sheet.
const passkeyError = error => ({ NotAllowedError: 'signInCancelled', AbortError: 'signInCancelled', InvalidStateError: 'passkeyHere' })[error?.name] ?? 'accountError';

// Google's page comes back to /google. What was started is remembered here, so
// a link from someone else cannot sign this browser in to their account.
async function goToGoogle(add) {
  const response = await post('/api/google/start', { add });
  if (!response.ok) throw new Error(response.status);
  const { url, state } = await response.json();
  localStorage.setItem(googleKey, JSON.stringify({ state, add, back: location.pathname }));
  location.href = url;
}

// The same with the phone's own list of accounts, in the Android app. Gives what is sent to /api/google/finish,
// or the message to show.
async function googleFromApp(add) {
  const response = await post('/api/google/start', { add, app: true });
  if (!response.ok) throw new Error(response.status);
  const { client, nonce, state } = await response.json();
  const [said, token] = await askApp(`google ${client} ${nonce}`);
  return said === 'token' ? { token, state } : said === 'none' ? 'signInCancelled' : 'signInFail';
}

// This browser now belongs to the account: take over what it holds.
async function arrive({ token: next, switched }) {
  const before = storedLook();
  if (switched) {
    // It was in someone's own account, which keeps everything; nothing of it stays here.
    for (const key of Object.keys(localStorage)) if (key.startsWith('body-doubling:') && key !== langKey) localStorage.removeItem(key);
    forgetDevice();
    myName = '';
  } else if (before) {
    keepLooks(before); // first: the account's look replaces this device's as soon as it syncs
  }
  setToken(next);
  if (await syncAccount()) forgetSyncedLooks();
}

// /pair, /pair#12345678 from another device's QR code, and /google.
async function showSignIn() {
  showOnly('pair-view');
  const setTitle = () => { document.title = t('signInTitle') + ' · ' + t('title'); };
  setTitle();
  langListeners.push(setTitle);
  const byId = id => document.getElementById(id);
  const input = byId('pair-input'), status = byId('pair-status'), view = byId('pair-view');
  const passkeyButton = byId('signin-passkey'), googleButton = byId('signin-google');
  const say = key => {
    if (key) status.dataset.i18n = key;
    else delete status.dataset.i18n;
    status.textContent = key ? t(key) : '';
  };
  const options = ahead(optionsFrom('/api/signin/passkey/options'));
  let ticket = null; // a Google account that waits to be added

  // Runs one attempt; it returns the message to show, or nothing once signed in.
  const attempt = async work => {
    if (signingIn) return;
    signingIn = true;
    say('linking');
    for (const button of view.querySelectorAll('.ways button')) button.disabled = true;
    let problem;
    try { problem = await work(); } catch { problem = 'accountError'; }
    if (!problem) return;
    say(problem === 'asked' ? null : problem);
    for (const button of view.querySelectorAll('.ways button')) button.disabled = false;
    signingIn = false;
    if (!passkeyButton.hidden) options.prepare();
  };
  const goOn = () => {
    const invite = waitingInvite();
    try { sessionStorage.removeItem(inviteKey); } catch {}
    location.replace(invite ? '/invite#' + invite : '/');
  };
  const finish = async result => {
    await arrive(result);
    if (ticket) await post('/api/me/google', { ticket }).catch(() => {});
    goOn();
  };
  const refused = (response, unknown) => ({ 404: unknown, 429: 'signInBusy', 400: 'signInFail' })[response.status] ?? 'accountError';

  const claimed = async () => {
    const code = eightDigits(input.value);
    if (!code) return 'claimFail';
    const response = await post('/api/pair/claim', { code, ...bring() });
    if (response.status === 409) return void (location.href = '/invite#' + code); // an invite, not one of your own devices
    if (!response.ok) return response.status === 400 ? 'claimFail' : refused(response, 'claimFail');
    await finish(await response.json());
  };
  const claim = () => attempt(claimed);
  byId('pair-form').addEventListener('submit', event => {
    event.preventDefault();
    claim();
  });
  passkeyButton.addEventListener('click', () => attempt(async () => {
    const wanted = await options.take();
    let passkey;
    try { passkey = await usePasskey(wanted); } catch (error) { return passkeyError(error); }
    const response = await post('/api/signin/passkey', { passkey, ...bring() });
    if (!response.ok) return refused(response, 'passkeyUnknown');
    await finish(await response.json());
  }));
  // Google said who it is: signs in, or asks what to do with a Google account that is new here.
  const knownToGoogle = async response => {
    if (!response.ok) return refused(response, 'signInFail');
    const result = await response.json();
    if (!result.ticket) return finish(result);
    ticket = result.ticket;
    byId('signin-ways').hidden = true;
    byId('signin-new').hidden = false;
    const newcomer = signUpOn || Boolean(waitingInvite());
    byId('google-first').hidden = !newcomer;
    return newcomer ? 'asked' : 'inviteOnly';
  };
  googleButton.addEventListener('click', () => attempt(async () => {
    if (!askApp) return goToGoogle(false);
    const answer = await googleFromApp(false);
    return typeof answer === 'string' ? answer : knownToGoogle(await post('/api/google/finish', { ...answer, ...bring() }, 20_000));
  }));
  byId('signin-scan').addEventListener('click', () => attempt(async () => {
    const [said, code = ''] = await askApp('scan');
    if (said !== 'code') return said === 'none' ? 'signInCancelled' : 'signInFail';
    input.value = spaced(eightDigits(code) ?? '').trim();
    return claimed();
  }));
  byId('google-have').addEventListener('click', () => {
    byId('signin-new').hidden = true;
    byId('signin-ways').hidden = false;
    googleButton.hidden = true;
    say('googleWait');
  });
  byId('google-first').addEventListener('click', () => attempt(async () => {
    await ensureAccount();
    const response = await post('/api/me/google', { ticket });
    if (!response.ok) return response.status === 409 ? 'googleTaken' : refused(response, 'signInFail');
    goOn();
  }));
  // Coming back from Google with the browser's back button shows this page again as it was left.
  addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

  await configReady;
  const showWays = () => {
    passkeyButton.dataset.i18n = 'signIn' + passkeyKind;
    passkeyButton.textContent = t(passkeyButton.dataset.i18n);
    passkeyButton.hidden = !accountsOn || !passkeyFits;
    googleButton.hidden = !googleOn;
    byId('signin-scan').hidden = !accountsOn || !askApp;
    if (!passkeyButton.hidden) options.prepare();
  };

  if (location.pathname === '/google') {
    const answer = new URLSearchParams(location.search);
    history.replaceState(null, '', '/pair');
    let started = null;
    try { started = JSON.parse(localStorage.getItem(googleKey)); localStorage.removeItem(googleKey); } catch {}
    const back = roomPath.test(started?.back ?? '') ? started.back : '/';
    const mine = started && started.state === answer.get('state');
    await attempt(async () => {
      if (!mine) return 'googleLost';
      const code = answer.get('code');
      const response = code ? await post('/api/google/finish', { code, state: started.state, ...bring() }, 20_000).catch(() => null) : null;
      if (started.add) {
        const note = !code ? 'signInCancelled' : response?.status === 204 ? 'googleAdded' : response?.status === 409 ? 'googleTaken' : 'signInFail';
        try { sessionStorage.setItem(noteKey, note); } catch {}
        location.replace(back);
        return;
      }
      if (!code) return 'signInCancelled';
      if (!response) return 'accountError';
      return knownToGoogle(response);
    });
    if (!signingIn) showWays();
    return;
  }
  showWays();
  if (location.search === '?home') say('homeLocked');
  const fromLink = eightDigits(location.hash);
  history.replaceState(null, '', '/pair');
  if (fromLink) {
    input.value = spaced(fromLink);
    claim();
  }
}

// Asks whether to pair, on the page of an invite or of someone's personal link.
// yes() returns the message to show, or nothing when the page is leaving.
function offerPairing({ title, hint, yes, yesKey, code }) {
  const byId = id => document.getElementById(id);
  const say = key => { byId('invite-status').dataset.i18n = key; byId('invite-status').textContent = t(key); };
  showOnly('invite-view');
  byId('invite-form').hidden = true;
  byId('invite-offer').hidden = false;
  delete byId('invite-status').dataset.i18n;
  byId('invite-status').textContent = '';
  const accept = byId('invite-accept'), iphone = byId('invite-iphone'), text = byId('invite-offer').querySelector('[data-i18n=pairMeans]');
  text.dataset.i18n = hint;
  accept.dataset.i18n = yesKey;
  // Safari and Nearo on the Home Screen are two browsers to an iPhone.
  iphone.hidden = !(code && navigator.standalone === false);
  byId('invite-signin').hidden = Boolean(token);
  byId('invite-signin').onclick = () => { if (code) try { sessionStorage.setItem(inviteKey, code); } catch {} };
  const draw = () => {
    byId('invite-from').textContent = title();
    text.textContent = t(hint);
    accept.textContent = t(yesKey);
    if (code) iphone.textContent = t('inviteIphone', spaced(code));
  };
  draw();
  langListeners.push(draw);
  accept.onclick = async () => {
    accept.disabled = true;
    say('linking');
    let problem;
    try {
      await ensureAccount(code);
      problem = await yes();
    } catch (error) { problem = error.key ?? 'accountError'; }
    if (!problem) return;
    say(problem);
    accept.disabled = problem === 'askSent';
  };
  byId('invite-refuse').onclick = () => { location.href = '/'; };
}

// /invite, and /invite#12345678 from an invite link.
async function showInvite() {
  showOnly('invite-view');
  document.title = t('pairing') + ' · ' + t('title');
  const input = document.getElementById('invite-input'), status = document.getElementById('invite-status');
  const say = key => { status.dataset.i18n = key; status.textContent = t(key); };
  const problems = { 400: 'inviteBad', 404: 'inviteBad', 409: 'inviteIsDevice', 429: 'signInBusy' };
  const look = async () => {
    const code = eightDigits(input.value);
    if (!code) return say('inviteBad');
    say('linking');
    try {
      const response = await post('/api/invite/look', { code });
      if (!response.ok) return say(problems[response.status] ?? 'accountError');
      const { name, own } = await response.json();
      if (own) return say('inviteOwn');
      offerPairing({
        code, hint: 'pairMeans', yesKey: 'accept',
        title: () => (name ? t('wantsToPair', name) : t('someoneWants')),
        yes: async () => {
          const answer = await post('/api/invite/accept', { code });
          if (!answer.ok) return answer.status === 409 ? 'pairTaken' : problems[answer.status] ?? 'accountError';
          sessionStorage.setItem(noteKey, 'paired');
          location.replace('/');
        },
      });
    } catch { say('accountError'); }
  };
  document.getElementById('invite-form').addEventListener('submit', event => { event.preventDefault(); look(); });
  const open = () => {
    const code = eightDigits(location.hash);
    if (!code) return;
    input.value = spaced(code);
    look();
  };
  addEventListener('hashchange', () => location.reload());
  open();
}

const dayName = time => new Date(time).toLocaleDateString(languages[lang][1], { year: 'numeric', month: 'short', day: 'numeric' });

// The panel in the room's menu with the ways to get back to this account.
function setupSignIns() {
  const say = key => { const status = byId('account-status'); status.dataset.i18n = key; status.textContent = t(key); };
  const list = byId('signin-list'), addPasskey = byId('add-passkey'), addGoogle = byId('add-google');
  const options = ahead(optionsFrom('/api/me/passkey/options'));
  let ways = null;
  const draw = () => {
    addPasskey.textContent = t('add' + passkeyKind);
    const count = ways ? ways.passkeys.length + ways.google.length : 0;
    setText(byId('account-hint'), ways ? (count ? '' : t('signInNone')) : t('linking'));
    byId('signin-other').hidden = !ways || count > 0;
    addPasskey.hidden = !ways || !passkeyFits;
    addPasskey.className = (ways?.passkeys.length ? 'subtle' : 'primary') + ' wide';
    addGoogle.hidden = !ways || !googleOn || ways.google.length > 0;
    const row = (kind, id, text) => {
      const item = document.createElement('li'), name = document.createElement('span'), remove = document.createElement('button');
      name.textContent = text;
      remove.className = 'subtle';
      remove.textContent = t('remove');
      remove.addEventListener('click', async () => {
        if (!confirm(t(count === 1 ? 'signInRemoveLast' : 'signInRemove'))) return;
        try {
          const response = await api('/api/me/signins/' + kind + '/' + id, { method: 'DELETE' });
          if (!response.ok) throw new Error(response.status);
          await load();
        } catch { say('accountError'); }
      });
      item.append(name, remove);
      return item;
    };
    list.replaceChildren(
      ...(ways?.passkeys ?? []).map(({ id, added }) => row('passkey', id, t('passkeyOn', dayName(added)))),
      ...(ways?.google ?? []).map(({ id, email }) => row('google', id, t('googleOn', email))));
  };
  const load = async () => {
    await ensureAccount();
    const response = await api('/api/me/signins');
    if (!response.ok) throw new Error(response.status);
    ways = await response.json();
    if (passkeyFits) options.prepare();
    draw();
  };
  configReady.then(() => { byId('signins').hidden = !accountsOn; });
  byId('signins').addEventListener('click', () => {
    byId('account-status').textContent = '';
    delete byId('account-status').dataset.i18n;
    draw();
    load().catch(error => say(error.key ?? 'accountError'));
  });
  addPasskey.addEventListener('click', async () => {
    if (signingIn) return;
    signingIn = true;
    say('linking');
    try {
      const wanted = await options.take();
      let passkey, problem;
      try { passkey = await createPasskey(wanted); } catch (error) { problem = passkeyError(error); }
      if (passkey && !(await post('/api/me/passkey', { passkey })).ok) problem = 'signInFail';
      await load();
      say(problem ?? 'passkeyAdded');
    } catch { say('accountError'); }
    signingIn = false;
  });
  addGoogle.addEventListener('click', async () => {
    if (signingIn) return;
    say('linking');
    try {
      if (!askApp) return await goToGoogle(true);
      const answer = await googleFromApp(true);
      if (typeof answer === 'string') return say(answer);
      const response = await post('/api/google/finish', answer, 20_000);
      await load();
      say(response.ok ? 'googleAdded' : response.status === 409 ? 'googleTaken' : 'signInFail');
    } catch { say('accountError'); }
  });
  byId('add-device').addEventListener('click', () => { location.href = '/?list#link'; });
  langListeners.push(draw);
}

// /?list#link: the code that signs another device in to this account.
function showLinkDevice() {
  showOnly('rooms-view');
  for (const id of ['room-list', 'list-new-room']) document.getElementById(id).hidden = true;
  document.getElementById('rooms-back').hidden = false;
  const heading = document.getElementById('rooms-title');
  heading.dataset.i18n = 'linkDevice';
  const setTitle = () => {
    heading.textContent = t('linkDevice');
    document.title = t('linkDevice') + ' · ' + t('title');
  };
  setTitle();
  langListeners.push(setTitle);
  const panel = document.getElementById('pair-panel');
  const qr = document.getElementById('pair-qr');
  const codeEl = document.getElementById('pair-code');
  const expiry = document.getElementById('pair-expiry');
  const again = document.getElementById('pair-again');
  const message = document.getElementById('pair-message');
  let expires = 0;
  let timer = 0;
  const tick = () => {
    const left = expires - Date.now();
    if (left <= 0) {
      clearInterval(timer);
      qr.hidden = true;
      codeEl.hidden = true;
      setText(expiry, t('pairExpired'));
      again.hidden = false;
      return;
    }
    setText(expiry, t('pairExpires', clock(left)));
  };
  const open = async () => {
    panel.hidden = false;
    again.hidden = true;
    qr.hidden = true;
    codeEl.hidden = true;
    message.textContent = t('linking');
    expiry.textContent = '';
    try {
      await ensureAccount();
      const response = await api('/api/pair', { method: 'POST' });
      if (response.status === 401) setToken(null);
      if (!response.ok) throw new Error(response.status);
      const data = await response.json();
      qr.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data.qr);
      codeEl.textContent = data.code.slice(0, 4) + ' ' + data.code.slice(4);
      qr.hidden = false;
      codeEl.hidden = false;
      message.textContent = '';
      expires = data.expires;
      clearInterval(timer);
      timer = setInterval(tick, 1000);
      tick();
    } catch {
      message.textContent = t('accountError');
      again.hidden = false;
    }
  };
  again.addEventListener('click', open);
  open();
  document.getElementById('pair-done').addEventListener('click', () => {
    clearInterval(timer);
    location.replace('/');
  });
}

// Free hosting sleeps after a while without HTTP requests (open WebSockets may
// not count), so an open page pings now and then and when it comes back.
const pingEvery = 10 * 60_000;
const ping = () => fetch('/api/ping', { cache: 'no-store', signal: AbortSignal.timeout(70_000) }).catch(() => {});
setInterval(ping, pingEvery);
document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });

// ---- New versions. The page knows its version; the server tells the current
// one (every minute and on return here, and on the room's socket). When they
// differ the page reloads, unless that would interrupt something: the room page
// replaces onNewVersion to wait until focus ends.
const myVersion = document.querySelector('meta[name=nearo-version]')?.content ?? '';
const reloadedForKey = 'body-doubling:reloaded-for';
function isNewVersion(version) {
  if (typeof version !== 'string' || !version || !/^[\w-]+$/.test(myVersion) || version === myVersion) return false;
  // Reload once per version: if a reload still brings the old page, stop there.
  try { if (sessionStorage.getItem(reloadedForKey) === version) return false; } catch {}
  return true;
}
function reloadFor(version) {
  try { sessionStorage.setItem(reloadedForKey, version); } catch {}
  location.reload();
}
let onNewVersion = version => {
  const pairInput = document.getElementById('pair-input');
  if (signingIn || !document.getElementById('pair-view').hidden && pairInput.value.trim()) return; // signing in
  reloadFor(version);
};
async function checkVersion() {
  try {
    const response = await fetch('/api/version', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    const { version } = await response.json();
    if (isNewVersion(version)) onNewVersion(version);
  } catch {}
}
setInterval(checkVersion, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkVersion(); });

if (location.pathname === '/invite') {
  await configReady;
  await showInvite();
  await new Promise(() => {});
}
if (location.pathname === '/pair' || location.pathname === '/google') {
  await showSignIn();
  await new Promise(() => {});
}
await syncAccount();

// ---- Statuses: what someone is doing while no timer runs.
const statusLabels = Object.fromEntries(Object.keys(statuses).map(kind => [kind, 'status' + kind[0].toUpperCase() + kind.slice(1)]));
// person: { status, custom } as sent by the server, or your own.
const actText = ({ act, own }) => statusText({ status: act ?? 'write', custom: own }); // the same for a focus
function statusText({ status, custom }) {
  const kind = cleanStatus(status, custom), own = kind === 'custom' && cleanCustom(custom);
  return own ? { kind, emoji: own.emoji, words: own.words, text: own.words || own.emoji } : { kind, emoji: statuses[kind], words: '', text: t(statusLabels[kind]) };
}

function elapsed(ms) {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return '';
  return minutes < 60 ? t('minutes', minutes) : t('hours', Math.floor(minutes / 60), minutes % 60);
}

function setText(el, text) {
  if (written.get(el) === text) return;
  written.set(el, text);
  el.textContent = text;
}

function clock(ms) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(seconds / 60), seconds % 60]
    .map(part => String(part).padStart(2, '0')).join(':');
}

const shortTime = moment => new Date(moment).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

function goToNewRoom() {
  location.href = '/r/' + hex(12);
}

// Someone's personal link. With accounts it asks its owner to pair; without, it
// opens the room for the two of us. Your own link is explained.
if (/^\/f\/[a-f0-9]{16}$/.test(location.pathname)) {
  showOnly('link-view');
  const message = document.getElementById('link-message');
  const say = key => { message.dataset.i18n = key; message.textContent = t(key); };
  say('opening');
  try {
    const response = await api('/api/friend', { method: 'POST', body: { self: selfId(), friend: location.pathname.slice(3) } });
    if (!response.ok) throw new Error(response.status);
    const data = await response.json();
    if (data.code) location.replace('/r/' + data.code);
    else if (data.together) location.replace('/');
    else if (data.taken) say('pairTaken');
    else if (!data.own) offerPairing({
      hint: 'linkAskHint', yesKey: 'askSend',
      title: () => (data.name ? t('linkAsk', data.name) : t('linkAskSomeone')),
      yes: async () => {
        const answer = await post('/api/asks', { link: location.pathname.slice(3) });
        return answer.ok ? 'askSent' : { 409: 'pairTaken', 429: 'signInBusy' }[answer.status] ?? 'accountError';
      },
    });
    else showOwnLink(say);
  } catch {
    say('accountError');
  }
  await new Promise(() => {});
}

// Your own link, with a copy button. The first visit shows it as a welcome,
// with a way to start a room alone. With accounts the welcome has no link: you
// start in your own home and invite someone from there.
function showOwnLink(say, welcome = false) {
  document.title = t(welcome ? 'welcomeTitle' : 'ownTitle') + ' · ' + t('title');
  document.getElementById('own-link').hidden = false;
  const input = document.getElementById('own-link-input'), copy = document.getElementById('own-link-copy');
  if (welcome) {
    const heading = document.querySelector('#own-link h2');
    heading.dataset.i18n = 'welcomeTitle';
    heading.textContent = t('welcomeTitle');
    const hint = document.querySelector('#own-link .muted');
    hint.dataset.i18n = accountsOn ? 'welcomeHome' : 'welcomeHint';
    hint.textContent = t(hint.dataset.i18n);
    const solo = document.getElementById('solo');
    solo.hidden = accountsOn && !signUpOn;
    solo.className = 'subtle';
    solo.addEventListener('click', accountsOn ? () => { say('opening'); goHome().catch(error => say(error.key ?? 'accountError')); } : goToNewRoom);
    const code = document.getElementById('have-invite');
    for (const el of [code, document.getElementById('have-account')]) el.hidden = !accountsOn;
    if (accountsOn) { // whoever was sent here has a code: that comes first
      document.getElementById('link-view').classList.add('welcome');
      solo.before(code);
      code.className = 'button primary';
    }
    copy.hidden = accountsOn;
  }
  const message = document.getElementById('link-message');
  delete message.dataset.i18n;
  message.textContent = '';
  if (welcome && accountsOn) return;
  myLink().then(url => { input.value = url; input.hidden = false; }).catch(() => say('accountError'));
  copy.addEventListener('click', () => copyMyLink(say, input));
}

// Opens this person's home, making the account first when there is none yet.
async function goHome() {
  await ensureAccount();
  if (!pairing) await readPairing();
  location.replace(homePath());
}

if (location.pathname === '/') {
  const rooms = loadRooms().sort((a, b) => b.last - a.last);
  saveRooms(rooms);
  const wantList = new URLSearchParams(location.search).has('list');
  await configReady;
  const outside = accountsOn && !signUpOn && !token; // only an invite or signing in leads further
  if (wantList && !outside && (!accountsOn || location.hash === '#link')) {
    if (accountsOn) showLinkDevice();
    else showRoomList(rooms);
    await new Promise(() => {});
  }
  if (accountsOn && !outside && (token || rooms.length)) {
    try {
      await goHome();
      await new Promise(() => {});
    } catch {} // the server cannot say: open what this browser knows
  }
  const known = outside ? null : homePath() ?? (rooms.length === 1 || accountsOn ? rooms[0]?.path : null);
  if (known) location.replace(known);
  else if (rooms.length && !accountsOn) showRoomList(rooms);
  else {
    showOnly('link-view');
    const message = document.getElementById('link-message');
    showOwnLink(key => { message.dataset.i18n = key; message.textContent = t(key); }, true);
  }
  await new Promise(() => {});
}

// Only without accounts: with them everyone has one home, and other rooms open by their link.
function showRoomList(rooms) {
  showOnly('rooms-view');
  const setTitle = () => { document.title = t('myRooms') + ' · ' + t('title'); };
  setTitle();
  const list = document.getElementById('room-list');
  const views = new Map();
  let status = null;
  const draw = () => {
    list.replaceChildren(...rooms.map(room => {
      const item = document.createElement('li');
      const info = document.createElement('div');
      info.className = 'room-info';
      const title = document.createElement('span');
      title.className = 'room-title';
      title.textContent = room.name;
      const presence = document.createElement('span');
      presence.className = 'presence';
      presence.hidden = true;
      const label = document.createElement('span');
      const left = document.createElement('span');
      left.className = 'left';
      left.translate = false;
      left.hidden = true;
      presence.append(label, left);
      info.append(title, presence);
      views.set(room, { item, presence, label, left });
      const enter = document.createElement('button');
      enter.className = 'enter';
      enter.dataset.i18n = 'enter';
      enter.textContent = t('enter');
      enter.addEventListener('click', () => { location.href = room.path; });
      const remove = document.createElement('button');
      remove.className = 'subtle';
      remove.dataset.i18n = 'remove';
      remove.textContent = t('remove');
      remove.addEventListener('click', () => {
        if (!confirm(t('removeConfirm', room.name))) return;
        rooms.splice(rooms.indexOf(room), 1);
        saveRooms(loadRooms().filter(entry => entry.path !== room.path));
        pushRemove(room);
        draw();
      });
      item.append(info, enter, remove);
      return item;
    }));
  };
  draw();
  const listNotice = document.getElementById('list-notice');
  const listLink = document.getElementById('list-link');
  document.getElementById('list-new-room').addEventListener('click', () =>
    copyMyLink(key => { listNotice.dataset.i18n = key; listNotice.textContent = t(key); }, listLink));

  const personOf = room => status?.[room.path.slice(3)];
  const paint = () => {
    const now = Date.now();
    for (const room of rooms) {
      const view = views.get(room);
      if (!view) continue;
      const other = personOf(room);
      view.presence.hidden = !status;
      let text = t('nobody'), remaining = '';
      if (other) {
        const state = stateOf(other, now);
        if (other.away && state === 'focus') text = t('phone');
        else {
          text = other.name ? t('namedHere', other.name) : t('someone');
          const status = statusText(other);
          if (state !== 'idle') text += ' · ' + t(state);
          else if (status.kind !== 'here') text += ' · ' + status.text;
        }
        if (state === 'focus' && !other.up) remaining = clock(other.end - now);
      }
      view.item.classList.toggle('online', Boolean(other));
      setText(view.label, text);
      view.left.hidden = !remaining;
      setText(view.left, remaining);
    }
  };
  const order = () => {
    const sorted = [...rooms].sort((a, b) =>
      Boolean(personOf(b)) - Boolean(personOf(a)) || b.last - a.last);
    sorted.forEach(room => { const view = views.get(room); if (view) list.append(view.item); });
  };
  const refresh = async () => {
    const query = rooms.map(room => {
      let id;
      try { id = JSON.parse(localStorage.getItem('body-doubling:' + room.path))?.id; } catch {}
      return { code: room.path.slice(3), id };
    });
    try {
      const response = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rooms: query }),
      });
      if (!response.ok) throw new Error(response.status);
      status = await response.json();
    } catch {
      status = null;
    }
    order();
    paint();
  };
  langListeners.push(setTitle, paint);
  refresh();
  setInterval(refresh, 10_000);
  setInterval(paint, 1000);
}

// A room keeps the name it was given automatically ("Room 3") until someone
// renames it by hand; while it is automatic it follows the friend's name.
// Rooms saved before the auto flag count as automatic if they look like "Room N".
const isAutoName = room => room.auto ?? /^(房间|房間|Room) \d+$/.test(room.name);
let nameFromFriend = () => {};
let lastFriendName = () => '';
await configReady;
const atHome = accountsOn && location.pathname === homePath();

{
  const rooms = loadRooms();
  let room = rooms.find(entry => entry.path === location.pathname);
  if (!room) {
    room = { path: location.pathname, name: nextName(rooms), auto: true };
    rooms.push(room);
  }
  room.last = Date.now();
  saveRooms(rooms);
  roomIdentity(room.path);
  // Pushed again even when another tab made the account: its list may not have this room yet.
  ensureAccount().then(() => pushRoom(room), () => {}); // without an account: next time, then
  try { localStorage.setItem(lastRoomKey, location.pathname); } catch {}

  const nameInput = document.getElementById('room-name');
  nameInput.value = room.name;
  const saveName = () => {
    const name = nameInput.value.trim().slice(0, 30);
    if (!name) { nameInput.value = room.name; return; }
    const latest = loadRooms();
    const entry = latest.find(item => item.path === room.path);
    if (entry) Object.assign(entry, { name, auto: false }); else latest.push({ ...room, name, auto: false });
    Object.assign(room, { name, auto: false });
    saveRooms(latest);
    pushRoom({ ...room, last: Date.now() });
  };
  // The friend's name is remembered so it still shows while they are offline.
  // On a device that never saw them, an automatic room name is their name too.
  lastFriendName = () => (atHome && cleanName(pairing?.pair?.name)) || room.friend
    || (isAutoName(room) && !/^(房间|房間|Room) \d+$/.test(room.name) ? room.name : '');
  nameFromFriend = friendName => {
    if (friendName && friendName !== room.friend) {
      room.friend = friendName;
      const latest = loadRooms();
      const entry = latest.find(item => item.path === room.path);
      if (entry) { entry.friend = friendName; saveRooms(latest); }
    }
    const name = friendName.slice(0, 30);
    if (!name || name === room.name || !isAutoName(room)) return;
    const latest = loadRooms();
    const entry = latest.find(item => item.path === room.path);
    if (entry) Object.assign(entry, { name, auto: true }); else latest.push({ ...room, name, auto: true });
    Object.assign(room, { name, auto: true });
    saveRooms(latest);
    pushRoom(room);
    if (document.activeElement !== nameInput) nameInput.value = name;
  };
  nameInput.addEventListener('change', saveName);
  const myNameInput = document.getElementById('my-name');
  myNameInput.value = myName;
  myNameInput.addEventListener('change', () => {
    myName = cleanName(myNameInput.value);
    myNameInput.value = myName;
    try { localStorage.setItem(myNameKey, myName); } catch {}
    pushName(myName);
    publish();
    render();
  });
  myNameInput.addEventListener('keydown', event => { if (event.key === 'Enter') myNameInput.blur(); });
  nameInput.addEventListener('keydown', event => { if (event.key === 'Enter') nameInput.blur(); });
  const list = document.getElementById('my-rooms');
  list.hidden = accountsOn;
  document.getElementById('invite').hidden = accountsOn;
  document.getElementById('room-name-row').hidden = accountsOn; // only rooms without accounts still have names to give
  document.getElementById('old-room').hidden = document.getElementById('go-home').hidden = !accountsOn || atHome;
  document.getElementById('go-home').addEventListener('click', () => { location.href = '/'; });
  list.addEventListener('click', () => { location.href = '/?list'; });
}

const isPhone = matchMedia('(pointer: coarse)').matches || /NearoApp/.test(navigator.userAgent); // an Android with a mouse is still one
const stage = document.getElementById('stage'); // kept: it moves into the mini window and back
const byId = id => document.getElementById(id) ?? stage.querySelector('#' + id);
const timer = byId('timer');
const wall = byId('wall');
const phase = byId('phase'); // kept: byId cannot find it while the stage is in the mini window
const start = byId('start'), more = byId('more'), undo = byId('undo');
const notice = byId('notice');
const join = byId('join');
const together = byId('together');
const link = byId('link');
const roomKey = 'body-doubling:' + location.pathname;

let saved;
try { saved = JSON.parse(localStorage.getItem(roomKey)); } catch {}
const id = saved?.id ?? hex(16);
let turn = cleanTurn(saved, Date.now()) ?? noTurn;
let mute = saved?.mute === true; // the phone does not ring at the end of this focus
let again = saved?.again === true; // after its break, the next round starts by itself
let friend = null;
let seat = 0;
let ws;
let retry = 1000;


// ---- How the room looks and turns on this device.
const viewKey = 'body-doubling:view';
const viewSettings = { mode: 'step', near: false, lift: 0, ...graphicPresets.balanced, custom: { detail: 'standard', motion: 'few', fire: 'on' } }; // custom: their own mix, kept while a preset is on
const knownParts = kept => Object.fromEntries(Object.entries(graphics).filter(([part, choices]) => choices.includes(kept?.[part])).map(([part]) => [part, kept[part]]));
try {
  const kept = JSON.parse(localStorage.getItem(viewKey));
  if (modes.includes(kept?.mode)) viewSettings.mode = kept.mode;
  if (typeof kept?.near === 'boolean') viewSettings.near = kept.near;
  if (kept?.lift >= LIFTS[0] && kept.lift <= LIFTS.at(-1)) viewSettings.lift = Number(kept.lift);
  Object.assign(viewSettings, kept?.saving ? graphicPresets.saving : knownParts(kept)); // saving: how it was kept before there were presets
  Object.assign(viewSettings.custom, knownParts(kept?.custom));
} catch {}
let clockOff = 0; // how far the server's clock is ahead of this device's

// ---- Sounds. Everyone hears only what they turned on themselves.
const radio = byId('radio');
let soundPanel = null;
const mySongs = createMySongs(() => soundPanel?.draw());
const songFailed = () => notify(t('soundFailed'));
// ---- Songs you show each other. Yours goes to the server while this page is open, and nowhere else.
const shareKey = 'body-doubling:share', musicAppKey = 'body-doubling:music-app';
let myShare = null, musicApp = null; // myShare: as in share.js
try {
  myShare = cleanShare(JSON.parse(sessionStorage.getItem(shareKey)), Date.now() + 60_000);
  musicApp = localStorage.getItem(musicAppKey);
} catch {}
if (!Object.hasOwn(musicApps, musicApp ?? '')) musicApp = null;
let settled = false; // whether the rest of this file is ready: who you are and who your friend is
const phoneMusic = createPhoneMusic();
const tunes = createTunes(() => soundPanel?.draw());
const sounds = createSounds(() => { if (settled) { endShare(); handSounds(); } taste?.send(); soundPanel?.draw(); }, mySongs, songFailed, () => Date.now() + clockOff, tunes, phoneMusic);
// The desktop program plays what was chosen on the computer. It hears of every change while both are open.
let handed = '';
function handSounds() {
  if (!deskOpen || !/Windows/.test(navigator.userAgent) || ws?.readyState !== WebSocket.OPEN) return;
  const now = JSON.stringify({ sounds: sounds.hand() });
  if (now === handed) return;
  handed = now;
  ws.send(now);
}
// What it offers to do is what was used last here, and the ones written here.
let choicesAre = '';
function handChoices() {
  if (!deskOpen || !/Windows/.test(navigator.userAgent) || ws?.readyState !== WebSocket.OPEN) return;
  const now = JSON.stringify({ choices: { ...recent, next: myAct, own } });
  if (now === choicesAre) return;
  choicesAre = now;
  ws.send(now);
}
// What the desktop program on this computer writes is in the same language.
function tellLang() {
  if (/Windows/.test(navigator.userAgent) && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ lang }));
}
langListeners.push(tellLang);
function tellShare() {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ share: myShare }));
}
function setShare(share) {
  myShare = share;
  try {
    if (share) sessionStorage.setItem(shareKey, JSON.stringify(share));
    else sessionStorage.removeItem(shareKey);
  } catch {}
  tellShare();
  hearSame();
  soundPanel?.draw();
}
const sameSong = (one, other) => Boolean(one?.song) && one.song === other?.song && Math.abs(one.at - other.at) < 1000;
function hearSame() {
  if (settled) sounds.both(sameSong(myShare, friend?.share));
}
// The server has looked up what your song is called.
function nameShare(named) {
  myShare = cleanShare(named, Date.now());
  try { sessionStorage.setItem(shareKey, JSON.stringify(myShare)); } catch {}
}
function useApp(app) {
  musicApp = app;
  try { localStorage.setItem(musicAppKey, app); } catch {}
  soundPanel?.draw();
}
// One of Nearo's songs is only shared while it plays here.
function endShare() {
  // Together, songs from Jamendo follow each other.
  const { together } = sounds.state();
  if (myShare?.song && together?.at !== myShare.at) setShare(together);
}
// The tapes stay where they are and look the same to both: the darker hood left, like the black cat, the lighter one right.
const palSideKey = 'body-doubling:tape-side';
const hoodOf = (look, index) => shirts[look?.shirt] ?? shirts[seatDefaults[index].look.shirt];
const lightness = hood => [.3, .59, .11].reduce((sum, part, i) => sum + part * parseInt(hood.slice(1 + i * 2, 3 + i * 2), 16), 0);
function hoods() {
  const mine = hoodOf(myLook, seat);
  let left = lightness(mine) < 128;
  try {
    if (!friend) left = JSON.parse(localStorage.getItem(palSideKey)) ?? left; // alone: as it was with your friend
  } catch {}
  if (!friend) return { left, mine, theirs: shirts[left ? 5 : 4] };
  const theirs = hoodOf(friend.look, 1 - seat);
  left = mine === theirs ? seat === 0 : lightness(mine) < lightness(theirs);
  try { localStorage.setItem(palSideKey, left); } catch {}
  return { left, mine, theirs };
}
const pals = {
  state() {
    if (!settled) return { shown: false, me: {}, friend: {} };
    const { left, mine, theirs } = hoods();
    return {
      shown: !accountsOn || sharing(),
      app: musicApp,
      left, // whether yours is the left one
      me: { share: myShare, colour: mine },
      friend: { share: friend?.share ?? null, name: cleanName(friend?.name) || partnerName(), colour: theirs },
    };
  },
  share(share) {
    if (share?.song) {
      sounds.joinSong(share.song);
      setShare(sounds.state().together);
    } else {
      if (share) useApp(share.app); // the app you copy links from is the one you use
      setShare(share);
    }
  },
  // Both tapes turn: the friend sees that you listen too.
  join({ song, at }) {
    sounds.joinSong(song, at);
    setShare({ song, at });
  },
  openIn: useApp,
};
soundPanel = mountSoundPanel(byId('sounds'), sounds, mySongs, tunes, pals, t, songFailed, Boolean(phoneMusic));
configReady.then(() => { if (tunesOn) tunes.allow(); });
applyStatic();
soundPanel.draw();
langListeners.push(soundPanel.draw);
const alarm = createAlarm(() => render());
const quietAlarm = createAlarm(() => render()); // when the music stops or goes on
const steps = [null, null];
// What someone is seen doing in the 3D room. A sip has its own way, see playReaction.
function hearDoing(index, what, before) {
  steps[index]?.stop();
  steps[index] = what === 'walk' ? sounds.action('walk') : null;
  if (what === 'cook') sounds.action('cook');
  else if (what === 'read' || what === 'focus') sounds.action('page');
  else if (what === 'sip' && Date.now() >= drinksUntil[index]) sounds.action('drink');
  else if (before === 'walk' && ['sit', 'rest', 'eat', 'phone', 'laptop'].includes(what)) sounds.action('sit');
}
// Rings when a focus or a break ran out by itself, not when someone ended it.
let heard = { end: turn.end, state: null };
function hearTime(state, now) {
  const was = heard;
  heard = { end: turn.end, state };
  const quietEnd = mute;
  if (mute && state !== 'focus') { mute = false; publish(); } // the next one rings again
  sounds.setFocus(state === 'focus');
  const { until, next } = quiet(turn, now, sounds.state().quiet);
  sounds.rest(until);
  quietAlarm(next);
  sounds.planRests(state === 'idle' ? [] : rests(turn, sounds.state().quiet));
  alarm(!sounds.state().alerts || state === 'idle' ? 0 : state === 'focus' ? turn.end : overAt(turn));
  if (!was.state || was.state === state || was.end !== turn.end) return;
  const over = state === 'break' ? turn.end : overAt(turn);
  if (now - over >= 90_000) return; // old news
  if (state !== 'break' || !quietEnd) sounds.alert(state === 'break' ? 'end' : 'back');
  if (state === 'break') stir(); // shows the buttons of the break
  else nextRound();
}

const room = createRoom(byId('scene'), viewSettings, { name: location.pathname, clock: () => Date.now() + clockOff, doing: hearDoing, lifted: lift => changeView({ lift }), drew: () => { bubbles.place(); seeKind(); } });
// The room over other apps, only in the Android app from version 5 on (android/…/Floating.java).
let floating = false, floatingNow = () => {};
if (window.nearoFloat) {
  nearoFloat.onmessage = event => {
    if (event.data.startsWith('own ')) { // written on its card, while this page slept
      addOwn(JSON.parse(event.data.slice(4)));
      return floatingNow();
    }
    if (event.data === 'write') { // from the card of versions 13 to 16
      showSheet('status', start);
      openStatus();
      showGroup('own');
      return writeOwn(null);
    }
    const before = floating;
    floating = event.data === 'on';
    if (floating && !before) setTimeout(() => floatingNow(), 500);
    byId('floating').hidden = !token && !floating;
    byId('floating').setAttribute('aria-pressed', String(floating));
    showViewSettings();
  };
  byId('floating').addEventListener('click', () => nearoFloat.postMessage(floating ? 'off' : 'on ' + token));
  nearoFloat.postMessage('lang ' + languages[lang][1]); // what the app itself writes is in the same one
  nearoFloat.postMessage('ask');
}
const partsNow = () => Object.fromEntries(Object.keys(graphics).map(part => [part, viewSettings[part]]));
const presetNow = () => Object.keys(graphicPresets).find(name => Object.entries(graphicPresets[name]).every(([part, choice]) => viewSettings[part] === choice)) ?? 'custom';
function showViewSettings() {
  for (const button of document.querySelectorAll('[data-turn]')) button.setAttribute('aria-pressed', String(button.dataset.turn === viewSettings.mode));
  for (const button of document.querySelectorAll('[data-lift]')) button.setAttribute('aria-pressed', String(Number(button.dataset.lift) === viewSettings.lift));
  setText(byId('turn-value'), t({ step: 'turnStep', smooth: 'turnSmooth', four: 'turnFour' }[viewSettings.mode]));
  const preset = presetNow();
  for (const button of document.querySelectorAll('[data-preset]')) button.setAttribute('aria-pressed', String(button.dataset.preset === preset));
  for (const part in graphics) for (const button of document.querySelectorAll(`#graphics-panel [data-${part}]`)) button.setAttribute('aria-pressed', String(button.dataset[part] === viewSettings[part]));
  setText(byId('floating-value'), t(floating ? 'partOn' : 'partOff'));
  setText(byId('graphics-value'), t({ saving: 'graphicSaving', balanced: 'graphicBalanced', fine: 'graphicFine', custom: 'graphicCustom' }[preset]));
  stage.toggleAttribute('data-still', viewSettings.fire === 'off');
  nearButton.setAttribute('aria-pressed', String(viewSettings.near));
}
function changeView(next) {
  room.changeSettings(next);
  try { localStorage.setItem(viewKey, JSON.stringify(viewSettings)); } catch {}
  showViewSettings();
}
const nearButton = byId('near');
nearButton.addEventListener('click', () => changeView({ near: !viewSettings.near }));
byId('turn-left').addEventListener('click', () => room.quarter(1));
byId('turn-right').addEventListener('click', () => room.quarter(-1));
byId('graphics-panel').addEventListener('click', event => {
  const chosen = event.target.closest('button')?.dataset ?? {}, part = Object.keys(graphics).find(part => chosen[part]);
  if (chosen.preset) changeView(chosen.preset === 'custom' ? viewSettings.custom : graphicPresets[chosen.preset]);
  else if (part) {
    changeView({ [part]: chosen[part] });
    if (presetNow() === 'custom') changeView({ custom: partsNow() });
  }
});
byId('turn-panel').addEventListener('click', event => {
  const { turn: mode, lift } = event.target.closest('button')?.dataset ?? {};
  if (mode) changeView({ mode });
  if (lift) changeView({ lift: Number(lift) });
});
showViewSettings();

const bubbleFor = { focus: '📖', break: '☕', phone: '📱', away: '🚶' };

// Cached up front: these nodes move into the floating window and back.
const seats = [0, 1].map(index => ({
  seat: document.querySelector('.seat-' + index),
  scene: byId('seat' + index + '-scene'),
  name: byId('seat' + index + '-name'),
  status: byId('seat' + index + '-status'),
  left: byId('seat' + index + '-left'),
  hit: byId('seat' + index + '-scene').querySelector('.hit'),
  sub: byId('seat' + index + '-sub'),
  icon: document.querySelector('.seat-' + index + ' .status .card-icon'),
  gone: document.querySelector('.seat-' + index + ' .gone'),
}));
const bubbles = createBubbles(stage, seats.map(({ scene }) => scene));
// The icons on the cards are the same small pixel drawings as in the bubbles.
function showIcon(el, emoji) {
  if (el.dataset.emoji !== emoji || !el.style.backgroundImage) el.style.backgroundImage = emoji ? pixels(emoji) : '';
  el.dataset.emoji = emoji;
}
for (const el of document.querySelectorAll('.card-acts .card-icon')) showIcon(el, el.dataset.emoji);
// ---- The light, the weather and time of day outside, and the radio. The light and the radio are only on this device.
const airKey = 'body-doubling:air';
const airParts = { ...airChoices, radio: radios };
const air = { light: 100, weather: 'clear', time: 'auto', radio: radios[0], at: 0 }; // at: when the weather or the time was last chosen, by the shared clock
try {
  const kept = JSON.parse(localStorage.getItem(airKey));
  if (kept?.light >= 0 && kept.light <= 100) air.light = Number(kept.light);
  for (const part of Object.keys(airParts)) if (airParts[part].includes(kept?.[part])) air[part] = kept[part];
  air.at = Number.isSafeInteger(kept?.at) ? kept.at : air.weather !== 'clear' || air.time !== 'auto' ? 1 : 0; // 1: chosen before this was kept
} catch {}
const airButtons = [...stage.querySelectorAll('.seg [data-weather], .seg [data-time], .seg [data-radio]')], lightInput = byId('light');
const airPart = button => Object.keys(airParts).find(part => part in button.dataset);
function showAir() {
  lightInput.value = air.light;
  lightInput.style.setProperty('--at', air.light + '%');
  for (const button of airButtons) button.setAttribute('aria-pressed', String(button.dataset[airPart(button)] === air[airPart(button)]));
}
function changeAir(next) {
  Object.assign(air, next);
  try { localStorage.setItem(airKey, JSON.stringify(air)); } catch {}
  showAir();
  render();
}
// Your other devices, the small room over other apps included, show the same.
function tellAir() {
  if (air.at && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ air: { weather: air.weather, time: air.time, at: air.at } }));
}
function hearAir(news) {
  const next = cleanAir(news, Infinity);
  if (next && next.at > air.at) changeAir(next);
}
lightInput.addEventListener('input', () => changeAir({ light: Number(lightInput.value) }));
for (const button of airButtons) button.addEventListener('click', () => {
  const part = airPart(button);
  changeAir({ [part]: button.dataset[part], ...(part in airChoices && { at: Date.now() + clockOff }) });
  if (part in airChoices) tellAir();
});
// What you see outside is what you hear.
const weatherSounds = { rain: 'rain', snow: 'breeze' };
for (const button of airButtons) if (button.dataset.weather) button.addEventListener('click', () => {
  for (const [weather, kind] of Object.entries(weatherSounds)) sounds.follow(kind, weather === button.dataset.weather);
});
showAir();

// ---- How the home is furnished: the same for both, so the server keeps it and says what it is now.
let decor = cleanDecor(null);
const decorPanel = byId('decor-panel'), decorNote = byId('decor-note'), paints = {};
for (const part of ['sofa', 'rug', 'wall']) {
  const name = Object.assign(document.createElement('h3'), { id: 'paint-' + part }), dots = document.createElement('div');
  dots.setAttribute('role', 'group');
  dots.setAttribute('aria-labelledby', name.id);
  paints[part] = { name, buttons: decorParts[part].map(choice => {
    const button = Object.assign(document.createElement('button'), { className: 'paint' });
    button.dataset[part] = choice;
    button.append(document.createElement('span'));
    return button;
  }) };
  dots.append(...paints[part].buttons);
  decorPanel.querySelector('.paints').append(name, dots);
}
function showDecor(focusing) {
  const set = setOf(decor);
  setText(byId('decor-value'), t(set ? 'decor' + capital(set) : 'decorMix'));
  for (const button of decorPanel.querySelectorAll('[data-set]')) button.setAttribute('aria-pressed', String(button.dataset.set === set));
  for (const [part, { name, buttons }] of Object.entries(paints)) {
    setText(name, t('part' + capital(part)));
    for (const button of buttons) {
      button.setAttribute('aria-pressed', String(button.dataset[part] === decor[part]));
      button.setAttribute('aria-label', t('paint' + capital(button.dataset[part])));
    }
  }
  for (const button of decorPanel.querySelectorAll('[data-set], .paint')) button.disabled = focusing;
  const { why, kind, calm } = byId('scene').dataset; // why: short, so a picture of the screen tells what went wrong
  const note = focusing ? 'decorFocus' : kind === 'pictures' ? 'decorStored' : calm ? 'decorCalm' : '', again = ['decorStored', 'decorCalm'].includes(note);
  decorNote.hidden = !note;
  if (note) setText(decorNote, t(note) + (again && why ? ` (${why})` : ''));
  byId('decor-3d').hidden = !again;
}
byId('decor-3d').addEventListener('click', () => room.again());
let shownKind = '';
function seeKind() { // 3D came or went while the panel is open
  const { kind, why } = byId('scene').dataset, now = kind + why;
  if (now === shownKind) return;
  shownKind = now;
  render();
}
decorPanel.addEventListener('click', event => {
  const { set, ...one } = event.target.closest('[data-set], .paint')?.dataset ?? {}, [part] = Object.keys(one);
  if (!set && !part || ws?.readyState !== WebSocket.OPEN) return;
  decor = set ? { ...sets[set] } : { ...decor, [part]: one[part] }; // seen at once; the server then says what it became
  ws.send(JSON.stringify({ decor }));
  render();
});

// ---- The yard: both are there or neither is. The server says where, and then both are seen walking.
let yard = false, umbrella = true;
const umbrellaGo = byId('umbrella');
const yardGo = byId('yard-go'), yardNote = byId('yard-note');
function showYard(focusing) {
  setText(byId('yard-name'), t(yard ? 'yardBack' : 'yardOut'));
  yardGo.querySelector('use').setAttribute('href', yard ? '#i-cabin' : '#i-fir');
  yardGo.disabled = focusing;
  umbrellaGo.hidden = !yard;
  umbrellaGo.setAttribute('aria-checked', String(umbrella));
  const note = focusing ? 'yardFocus' : byId('scene').dataset.kind === 'pictures' ? 'decorStored' : '';
  yardNote.hidden = !note;
  if (note) setText(yardNote, t(note));
}
yardGo.addEventListener('click', () => {
  if (ws?.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ yard: !yard }));
  closeSheet(true);
});

umbrellaGo.addEventListener('click', () => {
  if (ws?.readyState !== WebSocket.OPEN) return;
  umbrella = !umbrella; // each has their own, and the other one sees it
  ws.send(JSON.stringify({ umbrella }));
  render();
});

function timeOfDay(date = new Date()) {
  if (air.time !== 'auto') return air.time;
  const hour = date.getHours();
  if (hour >= 7 && hour < 17) return 'day';
  if (hour >= 17 && hour < 19) return 'evening';
  return 'night';
}

// What each person is seen doing. A status shows only while no timer runs.
const saidLabels = Object.fromEntries(Object.keys(statuses).map(kind => [kind, 'said' + kind[0].toUpperCase() + kind.slice(1)]));
let gone = null; // what the friend said when they left: { status, custom, at, name }
let cafe = null; // the café of this home while it is open: { count, friend }, friend when the other one is there
const shown = [null, null]; // per seat, for the room

const drinksUntil = [0, 0]; // while someone takes a sip, it shows instead of their status

function updateScene(lampOn) {
  const time = timeOfDay();
  stage.dataset.time = time;
  stage.dataset.weather = air.weather;
  const now = new Date();
  // The hands move every five minutes: at this size nobody sees less, and each move is a new picture.
  room.show({ time, weather: air.weather, clock: now.getHours() * 60 + Math.floor(now.getMinutes() / 5) * 5, lampOn: air.light > 10 && (lampOn || time !== 'day'), light: air.light / 100, radio: air.radio, decor, seats: shown.map((who, i) => ({ ...who, umbrella: i === seat ? umbrella : friend?.umbrella !== false })) });
}

// person: { name, tag, state, status, time, later }. The tag is the short name over their head.
// status matters only while idle: a running timer or break shows instead.
function updateSeat(index, { name, state, status, meanwhile, time = '', later = false }) {
  const { scene, hit, name: nameEl, status: statusEl, left } = seats[index];
  const idle = state === 'idle';
  const pose = idle && status.kind === 'phone' ? 'phone' : state;
  if (scene.dataset.state !== pose) scene.dataset.state = pose;
  shown[index] = poseOf(state, status, meanwhile);
  const doing = state === 'focus' ? actText(meanwhile) : { emoji: bubbleFor[state], words: '' };
  const drinking = Date.now() < drinksUntil[index];
  bubbles.say(index, drinking ? { emoji: '🥤', later, brief: true } : !idle ? { emoji: doing.emoji, words: doing.words, label: t(state), later }
    : status.kind === 'here' ? {} : { emoji: status.emoji, words: status.words, label: status.kind === 'custom' ? '' : status.text, later }); // just being here needs no bubble
  const text = (idle ? status.text : t(state) + (doing.words && ' · ' + doing.words)) + (later ? ' · ' + t('later') : '');
  setText(nameEl, name);
  setText(statusEl, text);
  // 💬 stands for no emoji, and just being here has none.
  showIcon(seats[index].icon, !idle ? doing.emoji : status.kind === 'here' || status.emoji === '💬' ? '' : status.emoji);
  if (hit.ariaLabel !== name + ' · ' + text) hit.ariaLabel = name + ' · ' + text;
  seats[index].sub.hidden = seats[index].gone.hidden = true;
  seats[index].seat.classList.remove('is-pet');
  left.hidden = !time;
  setText(left, time);
  return text;
}

// While the friend is away, your animal sits in their chair and follows your state.
// If they said what they were off to do, it acts that out under a thought bubble.
// The friend's name, if known, stays in the status so you know who is away.
function updatePet(index, state, friendName) {
  const { scene, hit, name, status, left, sub, gone: short, seat: card } = seats[index];
  if (scene.dataset.pet !== state) scene.dataset.pet = state;
  const out = cafe?.friend, plan = out ? { kind: 'cafe', emoji: '☕', words: '' } : gone && statusText(gone), said = plan && plan.kind !== 'here' ? plan.kind : '';
  if ((scene.dataset.said ?? '') !== said) { if (said) scene.dataset.said = said; else delete scene.dataset.said; }
  const pet = myPet();
  shown[index] = { cat: pet.animal, style: styleOf(pet), asleep: state === 'focus' || said === 'sleep', plans: said === 'sleep' || said === 'out' ? said : '' };
  card.classList.add('is-pet');
  const away = friendName || (said && t('friend')), offline = away && t(out ? 'friendInCafe' : 'friendOffline', away);
  bubbles.say(index, said ? { emoji: plan.emoji, words: plan.words } : {});
  const petName = t(pet.animal);
  setText(name, petName);
  setText(status, t({ idle: 'petIdle', focus: 'petFocus', break: 'petBreak' }[state]));
  sub.hidden = !away;
  const leftAt = said && !out && new Date(gone.at - clockOff).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const text = !said || out ? offline : offline + t('saidAt', said === 'custom' ? t('saidOwn', plan.text) : t(saidLabels[said]), leftAt);
  if (away) setText(sub, text);
  // The card says it short: where your friend is. The sentence is for screen readers.
  const [icon, who, at] = short.children;
  short.hidden = !away;
  showIcon(icon, said && plan.emoji !== '💬' ? plan.emoji : '');
  setText(who, said && !out ? away + (said === 'custom' ? ' · ' + plan.text : '') : offline);
  setText(at, leftAt || '');
  const label = petName + (said && ' · ' + text);
  if (hit.ariaLabel !== label) hit.ariaLabel = label;
  left.hidden = true;
  return said ? text : undefined;
}

// Until you are paired, the animal in the other chair holds up the invitation.
const askPair = byId('ask-pair');
function showAsk(friendHere, friendName) {
  if (!accountsOn) return;
  const { pair, asks = [] } = pairing ?? {}, invite = friendName ? t('inviteName', friendName) : t('inviteOther');
  setText(byId('pair-who'), pair ? partnerName() : invite);
  byId('pairing').classList.toggle('alone', !pair);
  askPair.hidden = Boolean(pair) || friendHere;
  setText(askPair, asks.length ? t('someoneWants') : '+ ' + invite);
  const { scene } = seats[1 - seat];
  if (askPair.parentNode !== scene) scene.append(askPair);
}

// The stored pictures know nobody's own clothes or animal. Whoever keeps seeing them is told once, or it looks like someone else's room.
const PATIENCE = 12_000; // 3D that comes back soon is not worth a word
let storedSince = 0, toldStored = false;
function tellStored(now) {
  const { kind, why } = byId('scene').dataset;
  if (kind !== 'pictures' || !why) storedSince = 0;
  else if (!storedSince) storedSince = now;
  else if (!toldStored && now - storedSince > PATIENCE && !document.hidden && !notice.classList.contains('shown')) {
    toldStored = true;
    showNotice('storedLooks', 12_000);
  }
}

// In the room a new version waits while you focus or use the mini window.
let waitingVersion = null;
onNewVersion = version => { waitingVersion = version; };

function render() {
  const now = Date.now();
  hearTime(stateOf(turn, now), now);
  const state = stateOf(turn, now); // a next round may just have begun
  noteDay();
  dayWheel.keepUp();
  if (waitingVersion) {
    if (state !== 'focus' && !pipWindow && !openSheet && !photos.isOpen() && !films.live() && !sounds.ringing()) return reloadFor(waitingVersion);
    if (notice.dataset.i18n !== 'updateLater') showNotice('updateLater');
  }
  // The timer shows only during a focus and its break; otherwise you are just together.
  stage.dataset.state = state;
  timer.hidden = state === 'idle';
  wall.hidden = state !== 'idle';
  if (state !== 'idle') setText(timer, turn.up ? clock(now - turn.up) : clock((state === 'focus' ? turn.end : overAt(turn)) - now));
  else setText(wall, new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }));
  pressStatus(state === 'idle');
  offerPhoto(state === 'idle' && myStatus.kind === 'out');
  setText(phase, state === 'idle' ? '' : state === 'focus' && !turn.up ? t('until', shortTime(turn.end)) : t(state));
  soundPanel.tick();
  running?.draw();
  setText(byId('start-label'), t({ focus: 'stop', break: again ? 'nextRound' : 'skipRest', idle: 'start' }[state]));
  more.hidden = state !== 'break';
  const mine = statusText({ status: myStatus.kind, custom: myStatus.custom });
  const shows = state === 'focus' ? actText(turn) : mine;
  setText(byId('now-emoji'), shows.emoji);
  setText(byId('now-label'), shows.kind === 'custom' ? shows.words : shows.text);
  // Only you see how long. Time spent in a focus and its break does not count.
  const since = Math.max(myStatus.since, overAt(turn));
  const myTime = state === 'idle' && myStatus.kind !== 'here' ? elapsed(now - since) : '';
  const myText = updateSeat(seat, { name: myName ? t('youNamed', myName) : t('you'), state, status: mine, meanwhile: turn, time: myTime });
  syncWakeLock(state === 'focus' || films.live());
  const friendState = friendStateAt(now);
  const friendHere = Boolean(friend) && (friend.online || friendState === 'phone');
  const friendLeft = friendState === 'focus' && !friend.up ? clock(friend.end - now) : '';
  const friendName = cleanName(friend?.name) || cleanName(gone?.name) || lastFriendName();
  const friendText = friendHere
    ? updateSeat(1 - seat, { name: friendName || t('friend'), state: friendState, status: statusText(friend), meanwhile: friend, time: friendLeft, later: friendWaits(now) })
    : updatePet(1 - seat, state, friendName) ?? t('nobody');
  // While you pick an animal, it is there to see, even if your friend is in: on your screen only.
  if (openSheet === lookPanel && lookChoices.petting) shown[1 - seat] = { cat: myPet().animal, style: styleOf(myPet()), asleep: false, plans: '', visiting: friendHere };
  for (const index of friendHere ? [0, 1] : [seat]) { delete seats[index].scene.dataset.pet; delete seats[index].scene.dataset.said; }
  showWhatYouSee(state, mine);
  setText(byId('me-name'), myName || t('you'));
  showAsk(friendHere, friendName);
  setText(byId('lang-value'), languages[lang][0]);
  setText(plain.me, t('you'));
  setText(plain.mine, mine.words && state === 'idle' ? mine.emoji + ' ' + myText : myText);
  setText(plain.friend, friendName || t('friend'));
  setText(plain.theirs, friendText + (friendLeft && ' · ' + friendLeft));
  giveHeld(state);
  if (friend) nameFromFriend(cleanName(friend.name));
  applyLook(seat, openSheet === lookPanel && lookChoices.hoodless ? { ...wearing(), hood: false } : myLook);
  applyLook(1 - seat, cleanLook(friend?.look));
  const canJoin = friendHere && friendState === 'focus' && state !== 'focus' && !friend.up && friend.end - now > 1000;
  if (join.hidden && canJoin) stir(); // a chance to join is worth showing the buttons for
  join.hidden = !canJoin;
  showCafe(!canJoin && undo.hidden);
  showInvites(state === 'focus');
  if (canJoin) setText(byId('join-left'), friendLeft);
  focusPanel.keepUp(canJoin ? { name: friendName || t('friend'), end: friend.end } : null);
  together.hidden = !(state === 'focus' && friendHere && friendState !== 'idle'
    && friend.end > now && !friend.up && !turn.up && Math.abs(friend.end - turn.end) < 1000);
  updateWavable(friendHere && friend.online);
  tellStored(now);
  phase.hidden = !together.hidden;
  const focusing = state === 'focus' || (friendHere && friendState === 'focus');
  showDecor(focusing);
  showYard(focusing);
  updateScene(focusing);
  photos.float(seats[1 - seat].scene, seats[seat].scene);
  films.draw();
  bubbles.place();
  toastButton.hidden = !canToast(); // also while the card is open
  if (openCard >= 0) placeCard();
}

// ---- The café, on a page of its own (cafe/app.js). Only for two who are paired.
const cafeRow = byId('cafe'), cafeGo = byId('cafe-go');
// Friends who wait for you at theirs. During a focus nothing shows until it is over.
const declined = new Set();
let invites = [], shownInvites = '';
function showInvites(focusing) {
  const shown = focusing ? [] : invites.filter(({ key }) => !declined.has(key)), next = JSON.stringify([lang, shown]);
  if (next === shownInvites) return;
  if (shown.some(({ key }) => !shownInvites.includes(key))) { stir(); sounds.alert('came'); }
  shownInvites = next;
  byId('knocks').replaceChildren(...shown.map(({ key, name }) => {
    const card = document.createElement('div'), who = document.createElement('b');
    const button = (icon, label, act) => {
      const el = Object.assign(document.createElement('button'), { ariaLabel: label, innerHTML: `<svg class="i" aria-hidden="true"><use href="#i-${icon}"/></svg>` });
      el.addEventListener('click', act);
      return el;
    };
    const from = cleanName(name) || t('friend');
    card.className = 'knock';
    card.innerHTML = '<svg class="i" aria-hidden="true"><use href="#i-cup"/></svg>';
    who.textContent = t('friendInCafe', from);
    const yes = button('check', t('cafeGo'), () => { noteDay(); location.href = '/cafe#' + key; });
    yes.className = 'yes';
    card.append(who, button('x', t('close'), () => { declined.add(key); showInvites(false); }), yes);
    return card;
  }));
}
function showCafe(room) {
  cafeRow.hidden = !(atHome && pairing?.pair);
  setText(byId('cafe-count'), cafe ? String(cafe.count) : '');
  const invited = Boolean(cafe?.friend);
  if (cafeGo.hidden && invited) stir();
  cafeGo.hidden = !invited || !room;
}
for (const door of [cafeRow, cafeGo]) door.addEventListener('click', () => { // the café starts with what you do here
  noteDay();
  try { sessionStorage.removeItem('nearo:cafe-status'); } catch {}
});

const reactTimers = { wave: [0, 0], heart: [0, 0] };
let lastReact = 0;
const menu = byId('react-menu'), toastButton = menu.querySelector('[data-kind=toast]'), myMenu = byId('my-menu'), petMenu = byId('pet-menu'), cardTail = byId('card-tail');

// After a wave or heart, both buttons are disabled for 3 seconds so the
// cooldown is visible instead of taps being silently ignored.
const reactCooldown = 3000;
let cooldownTimer = 0;
function updateCooldown() {
  const left = lastReact + reactCooldown - Date.now();
  for (const button of menu.querySelectorAll('button')) button.disabled = left > 0;
  clearTimeout(cooldownTimer);
  if (left > 0) cooldownTimer = setTimeout(updateCooldown, left);
}

// ---- Tapping something sends your own person there, except while you focus.
const freeToWalk = () => stateOf(turn, Date.now()) !== 'focus';
const canToast = () => freeToWalk() && friendStateAt(Date.now()) !== 'focus' && room.canToast(seat);
let petting = 0;
function goPet(index) {
  if (Date.now() < petting) return; // already on the way
  const wait = freeToWalk() ? room.petFrom(seat) : null;
  if (wait === null) return room.pet(index);
  petting = Date.now() + wait + 4600;
  setTimeout(() => { // when the hand is there; the card would cover it
    if (Date.now() >= petting) return;
    if (openCard === index) closeCard(false);
    room.pet(index);
  }, wait + 900);
}
function goToast(index) {
  const wait = room.toast(index);
  if (wait === null) return playReaction(index, 'drink');
  setTimeout(() => sounds.action('clink'), wait + 1050);
  setTimeout(() => sounds.action('drink'), wait + 2500);
}
let warmUntil = 0;
byId('hearth').addEventListener('click', () => {
  const { playing, kinds } = sounds.state(), burns = playing.room && kinds.fire.on, there = Date.now() < warmUntil;
  const wait = freeToWalk() && !there ? room.warm(seat) : null;
  if (wait !== null) {
    petting = 0;
    warmUntil = Date.now() + wait + 9000;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ react: 'warm' }));
  } else if (there) { warmUntil = 0; room.back(seat); }
  // The first tap lights the sound, the second puts it out. Lit again, a paused mix that already has the fire goes on.
  if (!burns) sounds.adjust('fire', {});
  else if (wait === null) sounds.toggle('fire');
});

function playReaction(index, kind) {
  if (kind === 'warm') return void room.warm(index);
  if (kind === 'toast') return goToast(index);
  if (kind === 'drink') {
    drinksUntil[index] = Date.now() + 4000;
    room.drink(index);
    sounds.action('drink');
    return render();
  }
  room.react(index, kind === 'heart' ? 'heart' : 'wave');
  if (index !== seat) sounds.alert(kind === 'heart' ? 'heart' : 'wave');
  if (kind === 'heart' && room.pet(index)) return; // an animal in the 3D room has its own heart
  const scene = seats[index].scene;
  const key = kind === 'heart' ? 'heart' : 'wave';
  delete scene.dataset[key];
  scene.getBoundingClientRect(); // restart the animation if it is already playing
  scene.dataset[key] = '';
  clearTimeout(reactTimers[key][index]);
  reactTimers[key][index] = setTimeout(() => { delete scene.dataset[key]; }, 2000);
}

function updateWavable(canWave) {
  seats.forEach(({ seat: el, scene, hit }, index) => {
    const on = canWave && index === 1 - seat;
    if (el.classList.contains('wavable') === on) return;
    el.classList.toggle('wavable', on);
    scene.classList.toggle('wavable', on);
    if (on) hit.setAttribute('aria-haspopup', 'menu');
    else hit.removeAttribute('aria-haspopup');
    if (openCard === index) closeCard(false);
  });
}

// ---- The small card over a person: who they are, what they do, and what you can do.
let openCard = -1;

function placeCard() {
  const { seat: card, scene, hit } = seats[openCard], home = stage.getBoundingClientRect();
  const body = hit.getBoundingClientRect(), tag = scene.querySelector('.bubble').getBoundingClientRect();
  // Your own bubble stays, since your card doesn't repeat it; the others step aside for the card.
  const top = (tag.height && openCard === seat ? Math.min(tag.top, body.top) : body.top) - home.top - card.offsetHeight - 12, half = card.offsetWidth / 2 + 8;
  const middle = body.left + body.width / 2 - home.left, left = Math.max(half, Math.min(home.width - half, middle));
  card.style.left = left + 'px';
  // No room above: go below, so the card never covers a face.
  card.style.top = (top >= 8 ? top : Math.min(home.height - card.offsetHeight - 8, body.bottom - home.top + 12)) + 'px';
  card.toggleAttribute('data-below', top < 8);
  cardTail.style.left = Math.max(6, Math.min(card.offsetWidth - 21, middle - left + card.offsetWidth / 2 - 7)) + 'px';
}

function showCard(index) {
  closeCard(false);
  const { seat: card, scene, hit } = seats[index];
  if (index === seat) { card.append(myMenu); myMenu.hidden = false; }
  else if (card.classList.contains('wavable')) { card.append(menu); menu.hidden = false; toastButton.hidden = !canToast(); }
  else if (card.classList.contains('is-pet')) { card.append(petMenu); petMenu.hidden = false; goPet(index); }
  openCard = index;
  card.append(cardTail);
  cardTail.removeAttribute('hidden');
  card.classList.toggle('is-me', index === seat);
  scene.classList.toggle('carded', index !== seat);
  card.classList.add('open');
  hit.setAttribute('aria-expanded', 'true');
  placeCard();
  updateCooldown();
  if (index === seat) (myMenu.querySelector('button:not(:disabled)')).focus({ preventScroll: true });
  else if (!menu.hidden) (menu.querySelector('button:not(:disabled)') ?? menu).focus({ preventScroll: true });
  else if (!petMenu.hidden) petMenu.firstChild.focus({ preventScroll: true });
}

function closeCard(refocus) {
  if (openCard < 0) return;
  const { seat: card, scene, hit } = seats[openCard];
  menu.hidden = myMenu.hidden = petMenu.hidden = true;
  card.classList.remove('open');
  scene.classList.remove('carded');
  hit.setAttribute('aria-expanded', 'false');
  openCard = -1;
  if (refocus) hit.focus({ preventScroll: true });
}

function react(kind) {
  const index = openCard;
  closeCard(true);
  if (index < 0 || !seats[index].seat.classList.contains('wavable')) return;
  const now = Date.now();
  if (now - lastReact < reactCooldown || ws?.readyState !== WebSocket.OPEN) return;
  lastReact = now;
  updateCooldown();
  ws.send(JSON.stringify({ react: kind }));
  if (friendWaits(now)) showNotice('waitsForFriend');
  else playReaction(seat, kind);
}

menu.addEventListener('click', event => {
  event.stopPropagation();
  const kind = event.target.closest('button')?.dataset.kind;
  if (kind) react(kind);
});
menu.addEventListener('keydown', event => {
  event.stopPropagation();
  const items = [...menu.querySelectorAll('button:not([hidden])')];
  const at = items.indexOf(event.target);
  if (event.key === 'Escape') closeCard(true);
  else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    items[(at + (event.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length].focus();
  }
});

seats.forEach(({ hit }, index) => {
  hit.addEventListener('click', () => { if (openCard === index) closeCard(true); else showCard(index); });
});

let wakeLock = null;
let wakeLockPending = false;

async function syncWakeLock(focusing) {
  if (!isPhone || !('wakeLock' in navigator)) return;
  const want = focusing && !document.hidden;
  if (want && !wakeLock && !wakeLockPending) {
    wakeLockPending = true;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch {}
    wakeLockPending = false;
  } else if (!want && wakeLock) {
    const lock = wakeLock;
    wakeLock = null;
    lock.release().catch(() => {});
  }
}

function isAway() {
  return isPhone && document.hidden && turn.end > Date.now();
}

// Their waves wait until their focus ends, because they asked for that.
const friendWaits = now => Boolean(friend?.later) && stateOf(friend, now) === 'focus';

function friendStateAt(now) {
  const state = stateOf(friend, now);
  return friend?.away && state === 'focus' ? 'phone' : state;
}

let choseAt = 0; // when something was last chosen on this page or at the café, for when the desktop program is open too
try {
  choseAt = Number(sessionStorage.getItem('nearo:cafe-chose')) || 0;
  sessionStorage.removeItem('nearo:cafe-chose');
} catch {}
function publish() {
  try { localStorage.setItem(roomKey, JSON.stringify({ id, ...turn, again, mute })); } catch {}
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ...turn, away: isAway(), name: myName, look: myLook, status: myStatus.kind, custom: myStatus.custom, later: seen('focus').later, ...(choseAt && { ago: Date.now() - choseAt }) }));
}

// ---- Your own status. It stays until you change it, also after a reload.
// custom: the last of your own words and emoji.
const statusKey = 'body-doubling:status', ownKey = 'body-doubling:own-statuses';
const statusRow = byId('status-row'), ownRow = byId('own-row'), ownForm = byId('own-form'), ownMotions = byId('own-motions'), ownWords = byId('own-words'), ownFace = byId('own-face');
let myStatus = { kind: 'here', since: Date.now(), custom: null };
try {
  const kept = JSON.parse(localStorage.getItem(statusKey));
  if (Number.isSafeInteger(kept?.since)) myStatus = { kind: ['sleep', 'out'].includes(kept.kind) ? 'here' : cleanStatus(kept.kind, kept.custom), // opening the page again means you are back
     since: Math.min(kept.since, Date.now()), custom: cleanCustom(kept.custom) };
} catch {}
// The ones you wrote, newest first. Only on this device.
const OWN = 15, same = (a, b) => a?.words === b?.words && a?.emoji === b?.emoji;
let own = [];
try { own = JSON.parse(localStorage.getItem(ownKey)).map(cleanCustom).filter(Boolean); } catch {}
if (myStatus.custom && !own.some(one => same(one, myStatus.custom))) own.unshift(myStatus.custom);
function keepOwn(list) {
  own = list.slice(0, OWN);
  try { localStorage.setItem(ownKey, JSON.stringify(own)); } catch {}
  handChoices();
  drawOwn();
}
// Written in a floating room, newest first.
function addOwn(written) {
  const fresh = written.map(cleanCustom).filter(one => one && !own.some(other => same(one, other)));
  if (fresh.length) keepOwn([...fresh, ...own]);
}

// ---- Pictures of yourself doing each thing, made from the room in the look you wear.
const doing = Object.keys(statuses);
let pictureLook = '';
const pictureOf = {}; // what they do -> the picture, or null where there is none
function fillTile(tile) {
  const { does, emoji } = tile.dataset, picture = pictureOf[does];
  if (!picture) return tile.replaceChildren(does && picture === undefined ? '' : emoji || statuses[does] || ''); // still coming, or the emoji does
  const copy = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
  copy.getContext('2d').drawImage(picture, 0, 0);
  tile.replaceChildren(copy);
}
function drawTiles() {
  const worn = myLook ?? seatDefaults[seat].look, look = JSON.stringify(worn);
  if (pictureLook === look && doing.every(does => does in pictureOf)) return;
  if (pictureLook !== look) for (const does of doing) delete pictureOf[does];
  pictureLook = look;
  room.portraits(doing.map(does => ({ who: { look: worn, does }, done: picture => {
    if (pictureLook !== look) return;
    pictureOf[does] = picture;
    for (const tile of stage.querySelectorAll(`[data-does=${does}]`)) fillTile(tile);
    if (doing.every(does => does in pictureOf)) handTiles();
  } })));
}
function faceFor(tile, emoji) {
  const does = ownDoes(emoji);
  tile.dataset.does = does === 'here' ? '' : does;
  tile.dataset.emoji = emoji;
  fillTile(tile);
}

// ---- The panel: two tabs of tiles, and a page to write one.
let editing = null; // the one being changed; null for a new one
let chosenEmoji = '', emojiByHand = false;
function drawOwn() {
  ownRow.replaceChildren(...own.map(one => tileOf('custom', one)));
  if (own.length < OWN) {
    ownRow.insertAdjacentHTML('afterbegin', '<button id="own-new" class="tile-new"><span class="tile-picture" aria-hidden="true">+</span><span class="label"></span></button>');
    ownRow.firstChild.lastChild.textContent = t('statusNew');
  }
  pressStatus(stateOf(turn, Date.now()) === 'idle');
}
// Everything to choose from, under tabs. The panel serves two ends: what you are doing now, and what
// you do during a focus, either the one that runs or, coming from the focus panel, the next (picking).
let picking = false, group = 'recent', drawnFor = null;
const forFocus = () => picking || stateOf(turn, Date.now()) === 'focus';
const actKey = 'body-doubling:act';
let myAct = cleanAct(), recent = { now: ['here', 'rest', 'laptop', 'eat', 'phone', 'read', 'game', 'out'], focus: ['write', 'code', 'read', 'laptop', 'draw', 'music', 'gym', 'yoga'].map(act => ({ act, own: null })) };
try {
  const kept = JSON.parse(localStorage.getItem(actKey));
  myAct = cleanAct(kept);
  const now = kept.now.filter(kind => Object.hasOwn(statuses, kind)), focus = kept.focus.map(cleanAct);
  if (now.length === 8 && focus.length === 8) recent = { now, focus };
} catch {}
const sameAct = (a, b) => a.act === b.act && (a.act !== 'custom' || same(a.own, b.own));
// What was used last comes first, but nothing moves while it can be seen anyway.
function remember(list, one, seen, equal = Object.is) {
  const at = list.findIndex(other => equal(other, one));
  return at >= 0 && at < seen ? list : [one, ...list.filter((_, i) => i !== at)].slice(0, 8);
}
const keepActs = () => { try { localStorage.setItem(actKey, JSON.stringify({ ...myAct, ...recent })); } catch {} handChoices(); };
const shortLabels = { phone: 'tilePhone', laptop: 'tileLaptop', out: 'tileOut' };
function tileOf(kind, custom) {
  const button = document.createElement('button'), face = document.createElement('span'), label = document.createElement('span');
  button.dataset.status = kind;
  face.className = 'tile-picture doing';
  face.ariaHidden = 'true';
  label.className = 'label';
  if (custom) {
    button.dataset.own = own.findIndex(one => same(one, custom));
    button.translate = false;
    faceFor(face, custom.emoji);
    label.textContent = custom.words;
  } else {
    face.dataset.does = kind;
    fillTile(face);
    label.textContent = t(shortLabels[kind] ?? statusLabels[kind]);
  }
  button.append(face, label);
  return button;
}
function drawGroup() {
  const focus = forFocus();
  drawnFor = focus;
  const list = group === 'recent' ? (focus ? recent.focus : recent.now.map(act => ({ act }))) : Object.keys(groups[group] ?? {}).filter(kind => !focus || fitsFocus(kind)).map(act => ({ act }));
  statusRow.replaceChildren(...list.map(({ act, own }) => tileOf(act, own)));
  statusRow.scrollTop = 0;
}
// The ones used last, on the focus panel, and the way to all of them.
const focusActs = document.querySelector('[data-focus=acts]');
function drawActs() {
  const all = document.createElement('button');
  all.id = 'all-acts';
  all.className = 'tile-new';
  all.innerHTML = '<span class="tile-picture" aria-hidden="true">⋯</span><span class="label"></span>';
  all.lastChild.textContent = t('allActs');
  focusActs.replaceChildren(...recent.focus.slice(0, 3).map(one => {
    const button = tileOf(one.act, one.own);
    button.setAttribute('aria-pressed', String(sameAct(one, myAct)));
    return button;
  }), all);
}
focusActs.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.id !== 'all-acts') return choose(button.dataset.status, recent.focus[[...focusActs.children].indexOf(button)].own, true);
  showSheet('status', start);
  picking = true;
  openStatus();
  byId('status-panel').focus({ preventScroll: true });
});
const backToFocus = () => { showSheet('focus', start); byId('focus-panel').focus({ preventScroll: true }); };
byId('status-back').addEventListener('click', backToFocus);
function choose(kind, custom = null, next = forFocus()) {
  if (!next) {
    if (kind !== 'custom') { recent.now = remember(recent.now, kind, 8); keepActs(); }
    return pickStatus(kind, custom ?? undefined);
  }
  myAct = cleanAct({ act: kind, own: custom });
  recent.focus = remember(recent.focus, myAct, 3, sameAct);
  keepActs();
  if (stateOf(turn, Date.now()) === 'focus') {
    turn = { ...turn, ...myAct };
    choseAt = Date.now();
    publish();
    render();
  } else if (picking) backToFocus();
  else drawActs();
}
function pressStatus(idle) {
  const focus = forFocus(), one = focus ? (picking ? myAct : turn) : { act: myStatus.kind, own: myStatus.custom };
  if (drawnFor !== focus) drawGroup();
  for (const button of byId('status-pick').querySelectorAll('[data-status]')) {
    const pressed = (focus || idle) && button.dataset.status === one.act && (one.act !== 'custom' || same(own[button.dataset.own], one.own));
    if (button.getAttribute('aria-pressed') !== String(pressed)) {
      button.setAttribute('aria-pressed', String(pressed));
      button.querySelector('.edit')?.remove();
      if (pressed && button.dataset.own && button.closest('#own-row')) button.insertAdjacentHTML('beforeend', '<svg class="i edit" aria-hidden="true"><use href="#i-pen"/></svg>');
    }
  }
}
function showGroup(name) {
  group = name;
  ownForm.hidden = true;
  byId('status-pick').hidden = false;
  statusRow.hidden = name === 'own';
  ownRow.hidden = name !== 'own';
  for (const tab of byId('status-tabs').children) tab.setAttribute('aria-selected', String(tab.dataset.group === name));
  if (name !== 'own') drawGroup();
  pressStatus(stateOf(turn, Date.now()) === 'idle');
}
function chooseEmoji(emoji) {
  chosenEmoji = emoji;
  faceFor(ownFace, emoji);
  for (const button of ownMotions.children) button.setAttribute('aria-pressed', String(button.dataset.motion === ownDoes(emoji)));
  const chosen = ownMotions.querySelector('[aria-pressed=true]');
  if (chosen && !emojiByHand) ownMotions.scrollTop = chosen.offsetTop - ownMotions.offsetTop - 10;
}
function writeOwn(one) {
  editing = one;
  emojiByHand = Boolean(one);
  ownWords.value = one?.words ?? '';
  ownMotions.replaceChildren(...motions.filter(([kind]) => !forFocus() || fitsFocus(kind)).map(([kind, emoji]) => {
    const button = tileOf(kind);
    delete button.dataset.status;
    Object.assign(button, { type: 'button' });
    Object.assign(button.dataset, { motion: kind, emoji });
    return button;
  }));
  chooseEmoji(one?.emoji ?? '💬');
  byId('own-remove').hidden = !one;
  byId('status-pick').hidden = true;
  ownForm.hidden = false;
  chooseEmoji(chosenEmoji); // now that it can scroll
  ownWords.focus({ preventScroll: true });
}
function openStatus() {
  drawOwn();
  byId('status-back').hidden = !picking;
  showGroup(!forFocus() && myStatus.kind === 'custom' ? 'own' : 'recent');
  drawTiles();
}

// A sip is a moment, not a status: you keep doing what you were doing.
const drink = byId('drink');
drink.addEventListener('click', () => {
  drink.disabled = true;
  setTimeout(() => { drink.disabled = false; }, 4200);
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ react: 'drink' }));
  playReaction(seat, 'drink');
});

byId('pat').addEventListener('click', () => { goPet(1 - seat); playReaction(1 - seat, 'heart'); }); // only you see it

function pickStatus(kind, custom = myStatus.custom) {
  choseAt = Date.now();
  const now = Date.now(), unchanged = kind === myStatus.kind && JSON.stringify(custom) === JSON.stringify(myStatus.custom);
  if (stateOf(turn, now) === 'break') turn = noTurn; // picking a status ends the break
  if (!unchanged) myStatus = { kind, since: now, custom };
  try { localStorage.setItem(statusKey, JSON.stringify(myStatus)); } catch {}
  publish();
  render();
}
statusRow.addEventListener('click', event => {
  const kind = event.target.closest('button')?.dataset.status;
  if (kind) choose(kind, own[event.target.closest('button').dataset.own]);
});
ownRow.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.id === 'own-new') return writeOwn(null);
  const one = own[button.dataset.own];
  if (button.getAttribute('aria-pressed') === 'true') writeOwn(one); // the one you are on: change it
  else choose('custom', one);
});
byId('status-tabs').addEventListener('click', event => {
  const name = event.target.closest('button')?.dataset.group;
  if (name) showGroup(name);
});
byId('own-back').addEventListener('click', () => { showGroup('own'); byId('status-tab-own').focus({ preventScroll: true }); });
ownForm.addEventListener('click', event => {
  const emoji = event.target.closest('button[data-motion]')?.dataset.emoji;
  if (!emoji) return;
  emojiByHand = true;
  chooseEmoji(emoji);
});
ownWords.addEventListener('input', () => { if (!emojiByHand) chooseEmoji(emojiFor(ownWords.value)); });
byId('own-remove').addEventListener('click', () => {
  const gone = editing;
  keepOwn(own.filter(one => !same(one, gone)));
  if (myStatus.kind === 'custom' && same(myStatus.custom, gone)) pickStatus('here', null);
  recent.focus = recent.focus.map(one => (one.act === 'custom' && same(one.own, gone) ? cleanAct() : one)).filter((one, i, all) => all.findIndex(other => sameAct(one, other)) === i);
  for (const act of Object.keys(statuses)) if (recent.focus.length < 8 && fitsFocus(act) && !recent.focus.some(one => one.act === act)) recent.focus.push({ act, own: null });
  if (myAct.act === 'custom' && same(myAct.own, gone)) { if (forFocus() && !picking) choose('write'); else myAct = cleanAct(); }
  keepActs();
  showGroup('own');
});
ownForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!ownWords.value.trim() && chosenEmoji === '💬') return ownWords.focus(); // an emoji alone will do, but this one says nothing
  const custom = fromWords(ownWords.value, chosenEmoji);
  if (!custom) return ownWords.focus();
  const at = editing ? own.findIndex(one => same(one, editing)) : -1, others = own.filter(one => !same(one, editing) && !same(one, custom));
  others.splice(Math.max(0, at), 0, custom);
  keepOwn(others);
  choose('custom', custom);
  showGroup('own');
  byId('status-tab-own').focus({ preventScroll: true }); // the keyboard goes away
});

// ---- What you see: the room, the time, and whether waves wait until your focus ends.
// Each status, and focusing, remembers its own choice. Only on this device.
const seenKey = 'body-doubling:seen';
let seenBy = {};
try { seenBy = JSON.parse(localStorage.getItem(seenKey)) ?? {}; } catch {}
const seen = kind => {
  const kept = Object.hasOwn(seenBy, kind) ? seenBy[kind] : null;
  return { room: kept?.room !== false, time: kept?.time !== false, later: kind === 'focus' && kept?.later !== false, film: ['off', 'large'].includes(kept?.film) ? kept.film : 'small' };
};
const seenKind = () => (stateOf(turn, Date.now()) === 'focus' ? 'focus' : myStatus.kind);
const plain = { box: byId('plain'), me: byId('plain-me'), mine: byId('plain-mine'), friend: byId('plain-friend'), theirs: byId('plain-theirs') };
const filmSize = byId('film-size'), seeTitle = byId('see-title'), seeButtons = [...document.querySelectorAll('[data-see]')], reactButton = document.querySelector('[data-see=now]'), reactText = byId('see-react');

function showWhatYouSee(state, status) {
  const now = seen(seenKind());
  if (plain.box.hidden !== now.room) {
    plain.box.hidden = now.room;
    if (!now.room) closeCard(false);
  }
  stage.classList.toggle('no-room', !now.room); // hidden, the room also stops drawing
  stage.classList.toggle('no-time', !now.time);
  reactButton.hidden = state !== 'focus';
  setText(reactText, t(now.later ? 'reactAfter' : 'reactNow'));
  setText(seeTitle, t('seeing', state === 'focus' ? t('focusing') : status.text));
  filmSize.hidden = !sharing();
  for (const button of filmSize.querySelectorAll('button')) button.setAttribute('aria-pressed', String(button.dataset.film === now.film));
  for (const button of seeButtons) button.setAttribute('aria-pressed', String(button.dataset.see === 'now' ? !now.later : now[button.dataset.see]));
}
function see(change) {
  const kind = seenKind();
  seenBy = { ...seenBy, [kind]: { ...seen(kind), ...change } };
  try { localStorage.setItem(seenKey, JSON.stringify(seenBy)); } catch {}
  publish();
  render();
}
byId('view-panel').addEventListener('click', event => {
  const film = event.target.closest('[data-film]')?.dataset.film;
  if (film) return see({ film });
  const button = event.target.closest('[data-see]'), part = button?.dataset.see;
  if (!part) return;
  const on = button.getAttribute('aria-pressed') !== 'true';
  see(part === 'now' ? { later: !on } : { [part]: on });
});
byId('all-off').addEventListener('click', () => see({ room: false, time: false, later: true, film: 'off' }));
byId('show-room').addEventListener('click', () => see({ room: true }));

// Waves and hearts that arrived while you did not want to be disturbed. Kept in the
// browser: a new version may reload the page the moment the focus ends.
const heldKey = roomKey + ':held';
let held = { wave: 0, heart: 0 };
try {
  const kept = JSON.parse(localStorage.getItem(heldKey));
  for (const kind of ['wave', 'heart']) if (Number.isSafeInteger(kept?.[kind])) held[kind] = kept[kind];
} catch {}
function hold(kind) {
  held[kind]++;
  try { localStorage.setItem(heldKey, JSON.stringify(held)); } catch {}
}
function giveHeld(state) {
  if (!(held.wave || held.heart) || (state === 'focus' && seen('focus').later)) return;
  const { wave, heart } = held;
  held = { wave: 0, heart: 0 };
  try { localStorage.removeItem(heldKey); } catch {}
  notify(t('held', wave, heart), 9000);
  if (wave) playReaction(1 - seat, 'wave');
  if (heart) playReaction(1 - seat, 'heart');
}

// ---- Your day: how long you did what, on the wheel behind the clock on the wall.
const day = createDay();
const ownDay = 'custom:'; // a status you wrote yourself is kept with its emoji and words
// The break after a focus is rest, too.
const timerAt = time => ({ focus: 'focus', break: 'rest', idle: null })[stateOf(turn, time)];
function noteDay() {
  const { kind, custom } = myStatus;
  day.note({ timerAt, turns: turn.end ? [turn.end, overAt(turn)] : [], status: kind === 'custom' ? ownDay + JSON.stringify(custom) : kind });
}
// Checked for colour-blind eyes: most kinds that follow each other stay apart. Some can't, so pieces carry their emoji too.
const dayColours = { focus: '#00a888', rest: '#338ced', eat: '#d28e05', cook: '#9887ef', phone: '#e24d8b', laptop: '#e76624', custom: '#0aac23', gym: '#b8483a', yoga: '#2fa3b5', sleep: '#5560c4', out: '#7a9440', write: '#1f8a78', read: '#a8713a', drink: '#b08a52', draw: '#c74fa8', game: '#6d4fd0', guitar: '#c9632f', clean: '#5f9ab0', water: '#4f9a3c', bath: '#4fb3d9', code: '#d9502e', knit: '#d0588a', nap: '#7688c9', music: '#b58a1e', here: '#8a7868', walk: '#8fae3c' };
function describeDay(kind) {
  if (kind === 'focus') return { label: t('dayFocus'), emoji: bubbleFor.focus, colour: dayColours.focus, order: 0 };
  let custom = null;
  if (kind.startsWith(ownDay)) try { custom = JSON.parse(kind.slice(ownDay.length)); } catch {}
  const { kind: known, emoji, words, text } = statusText({ status: custom ? 'custom' : kind, custom });
  return { label: text, emoji, colour: dayColours[known], order: Object.keys(dayColours).indexOf(known) };
}
const dayPanel = byId('day-panel');
function showFocused() {
  noteDay();
  setText(byId('day-value'), elapsed(totals(since(day.recent(), midnight(Date.now()))).get('focus') ?? 0));
}
const dayViewKey = 'body-doubling:day-view';
let dayView = null;
try { dayView = localStorage.getItem(dayViewKey); } catch {}
const dayWheel = createDayWheel(dayPanel, {
  t,
  language: () => languages[lang][1],
  recent: () => { noteDay(); return day.recent(); },
  view: dayView,
  onView: view => { try { localStorage.setItem(dayViewKey, view); } catch {} },
  describe: describeDay,
  length: ms => elapsed(ms) || t('dayUnderMinute'),
});
langListeners.push(() => { if (!dayPanel.hidden) dayWheel.draw(); });

// ---- Looks. Kept in this browser; the one you wear is sent to the friend.
// savedLooks is null until someone picks a look: their seat keeps its default until then.
let savedLooks = storedLook();
let myLook = cleanLook(savedLooks);

function applyLook(index, look) {
  const worn = look ?? seatDefaults[index].look, colour = shirts[worn.shirt];
  const { scene } = seats[index];
  if (scene.dataset.hair !== worn.hair) scene.dataset.hair = worn.hair;
  if (scene.style.getPropertyValue('--shirt') !== colour) scene.style.setProperty('--shirt', colour);
  if (!shown[index].cat) shown[index].look = worn;
  seats[index].seat.style.setProperty('--dot', colour);
}

// The animal that sits with you while the friend is away. It is yours, whichever seat you have
// and whichever outfit you put on, and it is saved with your outfits. Before it could be dressed,
// only its kind was kept, in this browser.
let oldPet = null;
try { oldPet = localStorage.getItem('body-doubling:pet'); } catch {}
function myPet() {
  if (savedLooks?.pet) return savedLooks.pet;
  const usual = (savedLooks?.outfits[0] ?? seatDefaults[seat].look).hair === 'long' ? 'capybara' : 'cat';
  return { animal: animals.includes(oldPet) ? oldPet : usual, styles: {} };
}

const lookPanel = byId('look-panel');
const wearing = () => myLook ?? seatDefaults[seat].look;
const lookChoices = mountLookPanel(lookPanel, {
  t,
  outfits: () => savedLooks ?? cleanSaved({ ...seatDefaults[seat].look, slot: 0 }),
  wear,
  pet: myPet,
  kept: () => keptLooks().looks,
  keep: looks => saveKeptLooks({ ...keptLooks(), looks }),
  portraits: list => room.portraits(list),
  looked() {
    render();
    room.changeSettings({ dressing: lookChoices.petting ? 1 - seat : seat }); // turns to their front
  },
});
langListeners.push(() => { if (openSheet === lookPanel) lookChoices.draw(); });
langListeners.push(drawOwn);
applyStatic();

// The room comes close to you or your pet (side) while you choose, and goes back afterwards.
function dress(on, side) {
  if (on && !stage.classList.contains('dressing')) lookChoices.open(side); else if (!on) lookChoices.close();
  stage.classList.toggle('dressing', on);
  render();
  room.changeSettings({ dressing: on ? (lookChoices.petting ? 1 - seat : seat) : null });
}
function putOn(next) {
  savedLooks = cleanSaved(next);
  myLook = cleanLook(savedLooks);
  try { localStorage.setItem(lookKey, JSON.stringify(savedLooks)); } catch {}
}
function wear(next) {
  putOn(next);
  pushLook(savedLooks);
  publish();
  render();
}

let opened = false; // whether this page was connected before
let met = false; // whether we know since connecting who was here, so a face shows surprise only at a real arrival
function connect() {
  if (!settled) {
    settled = true;
    taste = syncTaste(sounds);
    if (cameTaste !== undefined) taste.came(cameTaste);
    else taste.send();
    endShare();
    soundPanel.draw();
  }
  const url = new URL(location.pathname, location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('id', id);
  if (isPhone) url.searchParams.set('phone', '1');
  // The token shows the server who this is: a home only opens for the two who live there.
  ws = token ? new WebSocket(url, ['nearo', token]) : new WebSocket(url);
  ws.addEventListener('open', () => {
    photos.load();
    if (opened) taste.ask().catch(() => {});
    opened = true;
    retry = 1000;
    met = false;
    films.connected();
    publish();
    tellAir();
    tellLang();
    if (myShare) tellShare();
  });
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.type === 'presence') {
      if (isNewVersion(message.version)) onNewVersion(message.version);
      if (Number.isSafeInteger(message.now)) clockOff = message.now - Date.now();
      if ((message.seat === 0 || message.seat === 1) && message.seat !== seat) {
        seat = message.seat;
        if (openSheet === lookPanel) dress(true);
        closeCard(false);
      }
      const came = met && !friend?.online && message.friend?.online;
      yard = message.yard === true;
      umbrella = message.umbrella !== false;
      room.go(yard, met); // already there when the page opens
      met = true;
      if (deskOpen !== (message.desk === true)) handed = choicesAre = '';
      deskOpen = message.desk === true;
      handSounds();
      handChoices();
      friend = message.friend;
      if (myShare?.app && message.mine?.app === myShare.app && message.mine.id === myShare.id && message.mine.title !== myShare.title) nameShare(message.mine);
      hearSame();
      radio.classList.toggle('shared', Boolean(friend?.share));
      soundPanel.draw();
      if (message.decor) decor = cleanDecor(message.decor);
      hearAir(message.air);
      gone = message.left ?? null;
      cafe = message.cafe ?? null;
      invites = message.invites ?? [];
      if (came) room.react(seat, 'surprised');
      if (came && stateOf(turn, Date.now()) !== 'focus') sounds.alert('came');
      render();
    } else if (message.type === 'set') {
      // Chosen on the desktop program. Times are kept, so this page counts on from there.
      const { status } = message, custom = cleanCustom(message.custom), unchanged = status === myStatus.kind && (status !== 'custom' || same(custom, myStatus.custom));
      const next = cleanTurn(message, Date.now()) ?? noTurn;
      if (next.end !== turn.end) again = false;
      turn = next;
      if (!unchanged) myStatus = { kind: status, since: Date.now(), custom: custom ?? myStatus.custom };
      addOwn([status === 'custom' && custom, turn.act === 'custom' && turn.own]); // it may have been written there
      if (stateOf(turn, Date.now()) === 'focus') recent.focus = remember(recent.focus, cleanAct(turn), 8, sameAct);
      else if (!unchanged && status !== 'custom') recent.now = remember(recent.now, status, 8);
      keepActs();
      try { localStorage.setItem(statusKey, JSON.stringify(myStatus)); } catch {}
      publish();
      render();
    } else if (message.type === 'wrote') { // in a floating room of yours
      addOwn(message.own);
    } else if (message.type === 'look') { // chosen on another device, or on this one
      const look = cleanSaved(message.look);
      if (lookSaves || !look || JSON.stringify(look) === JSON.stringify(savedLooks)) return;
      putOn(look);
      if (openSheet === lookPanel) lookChoices.draw();
      render();
    } else if (message.type === 'music') { // from any of your devices
      taste?.came(message.music);
    } else if (message.type === 'took') {
      sounds.took(message.part);
    } else if (message.type === 'pairing') {
      pairingChanged().catch(() => {});
    } else if (message.type === 'film') {
      films.hear(message.film);
    } else if (message.type === 'photos') {
      photos.load();
    } else if (message.type === 'react') {
      const { kind, mine } = message;
      if (mine) playReaction(seat, kind); // sent from the desktop program
      else if (kind in held && seenKind() === 'focus' && seen('focus').later) hold(kind);
      else playReaction(1 - seat, kind);
    }
  });
  ws.addEventListener('close', event => {
    friend = null;
    radio.classList.remove('shared');
    soundPanel.draw();
    render();
    const messages = { 4003: 'full', 4004: 'otherTab', 4005: 'busy' };
    if (event.code === 4006 || event.code === 4007) return void putOut(event.code).catch(() => setTimeout(connect, 8000));
    if (event.code === 4004) day.stop();
    if (messages[event.code]) {
      showNotice(messages[event.code]);
      return;
    }
    setTimeout(connect, retry);
    retry = Math.min(retry * 2, 8000);
  });
}

// ---- Starting and stopping. The panel behind the button is in focus-panel.js.
// The day is noted before each change, so the time until now keeps its kind (noted: it just was).
let undone = null, undoTimer = 0; // the focus you just stopped, for a few seconds
function setTurn(next, goOn = false, noted = false) {
  if (!noted) noteDay();
  if (!next.end) { // back to what you were doing, counted from now
    myStatus.since = Date.now();
    try { localStorage.setItem(statusKey, JSON.stringify(myStatus)); } catch {}
  }
  turn = next;
  again = goOn;
  choseAt = Date.now();
  undone = null;
  undo.hidden = true;
  closeCard(false);
  publish();
  render();
}
function begin(rhythm, onHour) {
  noteDay();
  setTurn({ ...turnFor(rhythm, Date.now(), onHour), ...myAct }, Boolean(focusPanel.again()), true);
  closeSheet();
  if (isPhone) showNotice('hint');
}
function joinFriend() {
  if (!friend || friend.up || friend.end <= Date.now()) return;
  setTurn({ end: friend.end, up: 0, rest: friend.rest ?? noTurn.rest, from: friend.from ?? 0, ...myAct });
  closeSheet();
}
// Called while a break runs out by itself: publish() here, render() is under way.
function nextRound() {
  const round = again && focusPanel.again();
  if (!round) return;
  turn = { ...turnFor(round[0], Date.now(), round[1]), ...myAct };
  choseAt = Date.now();
  publish();
}
function stopFocus() {
  const now = Date.now();
  // Counting up ends when you say so, and then comes the break. Stopping a set
  // length early, or a count of under a minute, is a stop, which a slip can undo.
  if (turn.up && now - turn.up >= 60_000) return setTurn({ end: now, up: 0, rest: restAfter(now - turn.up) });
  const before = { turn, again };
  setTurn(noTurn);
  undone = before;
  undo.hidden = false;
  stir();
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { undo.hidden = true; undone = null; }, 8000);
}
const focusPanel = mountFocusPanel(byId('focus-panel'), {
  t, time: shortTime, begin, join: joinFriend,
  resized() { if (openSheet?.id === 'focus-panel') stage.style.setProperty('--sheet', openSheet.offsetHeight + 'px'); },
});
langListeners.push(() => focusPanel.draw());
start.addEventListener('click', () => {
  const state = stateOf(turn, Date.now()), round = again && focusPanel.again();
  if (state === 'focus') stopFocus();
  else if (state === 'idle') { if (openSheet?.id === 'focus-panel') closeSheet(true); else showSheet('focus', start); }
  else if (round) begin(...round);
  else setTurn(noTurn);
});
more.addEventListener('click', () => setTurn({ ...turn, end: Date.now() + 5 * 60_000 }, again));
byId('undo-stop').addEventListener('click', () => { if (undone) setTurn(undone.turn, undone.again); });
join.addEventListener('click', joinFriend);

// ---- Pairing: the panel in the menu, and moving to another home when it changes.
const pairingBody = byId('pairing-body'), pairingStatus = byId('pairing-status'), inviteLink = byId('invite-link');
const aloneKey = 'body-doubling:alone-told';
let pairingStep = '', invite = null;
function sayPairing(key) {
  if (key) pairingStatus.dataset.i18n = key;
  else delete pairingStatus.dataset.i18n;
  setText(pairingStatus, key ? t(key) : '');
}
function drawPairing() {
  const pair = pairing?.pair, asks = pairing?.asks ?? [];
  setText(byId('pairing-now'), t(pair ? 'paired' : asks.length ? 'someoneWants' : 'notPaired'));
  const el = (tag, text, props) => Object.assign(document.createElement(tag), { textContent: text }, props);
  const button = (key, action, look = 'subtle') => {
    const made = el('button', t(key), { className: look + ' wide' });
    made.addEventListener('click', async () => {
      made.disabled = true;
      try { await action(); } catch (error) { sayPairing(error.key ?? 'accountError'); }
      made.disabled = false;
    });
    return made;
  };
  const step = next => () => { pairingStep = next; sayPairing(); drawPairing(); };
  const hint = text => el('p', text, { className: 'muted' });
  const invitation = async () => {
    await ensureAccount();
    if (!(invite?.expires > Date.now())) {
      const response = await post('/api/invite');
      if (response.status === 429) return sayPairing('signInBusy');
      if (!response.ok) throw new Error(response.status);
      invite = await response.json();
    }
    step('invite')();
  };
  const haveCode = () => { location.href = '/invite'; };
  const answer = (id, method) => async () => {
    const response = await api('/api/asks/' + id, { method });
    if (!response.ok && response.status !== 404) return sayPairing(response.status === 409 ? 'pairTaken' : 'accountError');
    if (method === 'POST' && response.ok) return pairingChanged();
    await readPairing();
    drawPairing();
  };
  let title, parts;
  if (pair && pairingStep === 'unpair') {
    title = t('unpairAsk', partnerName());
    parts = [hint(t('unpairHint')), button('unpairPhotos', () => showSheet('album')), button('unpair', async () => {
      unpairing = true;
      const response = await api('/api/pairing', { method: 'DELETE' });
      if (!response.ok) { unpairing = false; throw new Error(response.status); }
      await pairingChanged();
    }, 'bad'), button('unpairKeep', step(''), 'primary')];
  } else if (pair) {
    title = t('pairedWith', partnerName());
    parts = [button('unpair', step('unpair'))];
  } else if (asks.length) {
    title = t('pairing');
    parts = asks.map(({ id, name }) => {
      const ask = el('div', '', { className: 'ask' });
      ask.append(el('h2', name ? t('wantsToPair', name) : t('someoneWants')), hint(t('pairMeans')), button('accept', answer(id, 'POST'), 'primary'), button('refuse', answer(id, 'DELETE')));
      return ask;
    });
  } else if (pairingStep === 'invite') {
    title = t('giveCode');
    const code = el('p', spaced(invite.code), { id: 'invite-code', translate: false });
    parts = [code, hint(t('giveHint')), button('copyInvite', async () => {
      try {
        await navigator.clipboard.writeText(t('inviteText', invite.link, spaced(invite.code)));
        inviteLink.hidden = true;
        sayPairing('inviteCopied');
      } catch {
        inviteLink.value = invite.link;
        inviteLink.hidden = false;
        inviteLink.select();
        sayPairing('inviteBelow');
      }
    }, 'primary')];
  } else if (pairingStep === 'unpaired') {
    title = t('unpaired');
    parts = [button('inviteAgain', invitation, 'primary')];
  } else {
    title = t('notPaired');
    parts = [button('inviteOther', invitation, 'primary'), button('haveInvite', haveCode)];
  }
  if (pairingStep !== 'invite') inviteLink.hidden = true;
  setText(byId('pairing-title'), title);
  pairingBody.replaceChildren(...parts);
}
const noteFor = note => { try { sessionStorage.setItem(noteKey, note); } catch {} };
// Goes to the home as it is now. A running timer comes along.
const wasPaired = Boolean(pairing?.pair);
let unpairing = false;
let moving = false; // unpairing is told twice: by the answer and by the closed connection
function moveHome() {
  if (moving) return;
  moving = true;
  if (atHome && wasPaired && !pairing.pair) noteFor(unpairing ? 'unpaired' : 'alone');
  const path = homePath();
  roomIdentity(path);
  try { localStorage.setItem(roomStoreKey(path), JSON.stringify({ ...JSON.parse(localStorage.getItem(roomStoreKey(path))), ...turn, again })); } catch {}
  location.replace(path);
}
async function pairingChanged() {
  const before = pairing;
  await readPairing();
  const moved = pairing.home !== before?.home;
  if (moved && (atHome || location.pathname === homePath())) {
    if (pairing.pair) noteFor('paired');
    return moveHome();
  }
  photos.load();
  const asked = pairing.asks.length > (before?.asks.length ?? 0);
  if (moved && pairing.pair) notify(t('pairedNow', partnerName()), 8000);
  drawPairing();
  if (asked && openSheet?.id !== 'pairing-panel') showSheet('pairing', byId('menu'));
}
// The server closed this room for us: someone else's home, or one whose pairing ended.
async function putOut(code) {
  if (!token && !signUpOn) return location.replace(code === 4006 ? '/pair?home' : '/');
  await ensureAccount();
  await readPairing();
  if (homePath() === location.pathname) return location.reload(); // it is ours after all
  if (code === 4006) {
    // Not a room of ours, so it does not belong in our list.
    const room = loadRooms().find(entry => entry.path === location.pathname);
    saveRooms(loadRooms().filter(entry => entry.path !== location.pathname));
    if (room) pushRemove(room);
    if (!pairing.pair) return location.replace('/pair?home');
  }
  moveHome();
}
if (accountsOn) {
  byId('pairing').hidden = false;
  for (const door of [byId('pairing'), askPair]) door.addEventListener('click', () => { pairingStep = ''; sayPairing(); drawPairing(); readPairing().then(drawPairing, () => {}); });
  langListeners.push(drawPairing);
  drawPairing();
}

setupSignIns();
setupReadingKey({ byId, api, t, ensureAccount, dayName });
const books = setupBooks({
  byId, api, t, ensureAccount, signedIn: () => Boolean(token),
  people: () => ({
    mine: { name: myName || t('you'), look: wearing() },
    theirs: pairing?.pair ? { name: partnerName(), look: cleanLook(friend?.look) ?? seatDefaults[1 - seat].look } : null,
  }),
  portraits: list => room.portraits(list),
});
langListeners.push(() => { if (openSheet?.id === 'books-panel') books.draw(); });
setupFriends({ byId, api, t });
configReady.then(() => { if (!accountsOn) byId('bookshelf').remove(); byId('reading-row').hidden = byId('friends-row').hidden = !accountsOn; });
byId('invite').addEventListener('click', () => copyMyLink(showNotice, link));

// Short messages over the room. These stay until something else is said; the rest fade.
const lasting = ['full', 'otherTab', 'busy', 'updateLater', 'copyBelow'];
let noticeTimer = 0;
function notify(text, ms = 4500) {
  delete notice.dataset.i18n;
  notice.textContent = text;
  notice.classList.add('shown');
  clearTimeout(noticeTimer);
  if (ms) noticeTimer = setTimeout(() => notice.classList.remove('shown'), ms);
}
function showNotice(key, ms) {
  notify(t(key), lasting.includes(key) ? 0 : ms);
  notice.dataset.i18n = key;
}

const stageHome = stage.parentNode;
const stageNext = stage.nextSibling;
const pipButton = byId('pip');
const pipNote = byId('pip-note');
let pipWindow = null;

// On Windows the small room can stand on the desktop without a frame (desktop/). The page can't see whether
// this computer has it, so it only tries where that is likely, and takes the browser's window otherwise.
const deskKey = 'body-doubling:desk-here';
let deskOpen = false; // it is open, here or on another computer
function callDesk() { // resolves to whether something answered: the browser's question or the program takes the focus
  let known = false;
  try { known = localStorage.getItem(deskKey) !== null; } catch {}
  if (!(deskOpen || known) || !/Windows/.test(navigator.userAgent)) return Promise.resolve(false);
  return new Promise(resolve => {
    const answer = there => {
      clearTimeout(timer);
      window.removeEventListener('blur', yes);
      try { if (there) localStorage.setItem(deskKey, '1'); else localStorage.removeItem(deskKey); } catch {}
      resolve(there);
    };
    const yes = () => answer(true), timer = setTimeout(answer, 1500, false);
    window.addEventListener('blur', yes);
    location.href = 'nearo:show';
  });
}

function restoreStage() {
  closeCard(false);
  closeSheet();
  stageHome.insertBefore(stage, stageNext);
  pipNote.hidden = true;
  pipButton.hidden = false;
  pipWindow = null;
  room.moved();
}

async function openPip() {
  if (pipWindow) return;
  const win = await documentPictureInPicture.requestWindow({ width: 340, height: 400 });
  for (const sheet of document.styleSheets) {
    const link = win.document.createElement('link');
    link.rel = 'stylesheet';
    link.href = sheet.href;
    win.document.head.append(link);
  }
  win.document.title = t('title');
  win.document.body.className = 'mini';
  closeCard(false);
  closeSheet();
  win.document.body.append(stage);
  pipWindow = win;
  room.moved();
  applyStatic(win.document);
  pipNote.hidden = false;
  pipButton.hidden = true;
  stir();
  win.addEventListener('pagehide', restoreStage);
}

if ('documentPictureInPicture' in window && !isPhone) {
  pipButton.hidden = false;
  pipButton.addEventListener('click', async () => {
    if (!pipWindow && await callDesk()) return;
    openPip().catch(() => showNotice('pipFail'));
  });
  byId('pip-back').addEventListener('click', () => pipWindow?.close());
}

// ---- The controls hide by themselves. A tap brings them back, a tap on an empty
// place puts them away at once, and dragging only turns the room.
let openSheet = null, opener = null, calm = 0, press = null;
const awake = () => stage.classList.contains('awake');
const tapHintKey = 'body-doubling:knows-tap';

function stir() {
  stage.classList.add('awake');
  clearTimeout(calm);
  if (!window.keepControls) calm = setTimeout(() => { if (openSheet) stir(); else rest(); }, 5000); // keepControls: for tests
}
function rest() {
  clearTimeout(calm);
  closeCard(false);
  closeSheet();
  if (pipWindow) return; // the mini window always shows its few buttons
  stage.classList.remove('awake');
  try {
    if (localStorage.getItem(tapHintKey)) return;
    localStorage.setItem(tapHintKey, '1');
  } catch {}
  if (!notice.classList.contains('shown')) showNotice('tapHint');
}

function showSheet(name, from) {
  const next = byId(name + '-panel');
  closeCard(false);
  closeSheet();
  openSheet = next;
  opener = from?.closest('.sheet, .seat') ? byId(name === 'decor' || from.closest('#decor-panel') ? 'view' : 'menu') : from;
  openSheet.hidden = false;
  openSheet.scrollTop = 0;
  stage.classList.add('sheeted');
  opener?.setAttribute('aria-expanded', 'true');
  if (openSheet === lookPanel) dress(true, from?.dataset.side);
  if (openSheet === dayPanel) dayWheel.draw();
  if (openSheet.id === 'status-panel') openStatus();
  if (openSheet.id === 'focus-panel') { drawActs(); drawTiles(); }
  if (name === 'album') {
    showAlbum();
    photos.fillGrid();
  }
  if (name === 'books') books.open();
  if (name === 'focus') focusPanel.open();
  if (name === 'cam') films.look();
  if (from?.id === 'radio') soundPanel.show('songs');
  if (name === 'menu') showFocused();
  stage.classList.toggle('airing', ['view', 'decor', 'status', 'focus'].includes(name));
  stage.style.setProperty('--sheet', openSheet.offsetHeight + 'px');
  openSheet.focus({ preventScroll: true });
}
function closeSheet(refocus) {
  if (!openSheet) return;
  if (openSheet === lookPanel) dress(false);
  picking = false;
  if (openSheet.id === 'cam-panel') films.leave();
  openSheet.hidden = true;
  openSheet = null;
  stage.classList.remove('sheeted', 'airing');
  opener?.setAttribute('aria-expanded', 'false');
  if (refocus) opener?.focus({ preventScroll: true });
}

// ---- Photos for the other one. Only at home, with someone to send them to.
const sharing = () => Boolean(atHome && token && pairing?.pair);
const photos = createPhotos({
  stage, api, t, notify, paired: sharing,
  friend: () => cleanName(friend?.name) || partnerName(),
  waits: () => seenKind() === 'focus' && seen('focus').later,
  now: () => Date.now() + clockOff,
  came: () => { notify(t('photoCame', cleanName(friend?.name) || partnerName())); sounds.alert('wave'); },
  reacted: kind => playReaction(1 - seat, kind),
  changed: () => { showAlbumDoor(); if (started) render(); },
});
// ---- Live pictures of the two of you. Only at home, like the photos.
const films = createFilm({
  stage, t, notify, paired: sharing, isPhone,
  friend: () => friend,
  name: () => cleanName(friend?.name) || partnerName(),
  size: () => seen(seenKind()).film,
  setSize: film => see({ film }),
  seat: () => (seen(seenKind()).room ? seats[1 - seat].scene : null),
  send(data) {
    if (ws?.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(data));
    return true;
  },
  changed: () => { if (started) render(); },
});
byId('cam-go').addEventListener('click', () => { if (films.press()) closeSheet(true); });
// Everything of Nearo's own that goes on behind other apps. Music from another app is not Nearo's to end.
const appVersion = Number(/NearoApp\/(\d+)/.exec(navigator.userAgent)?.[1] ?? 0);
// The floating room's own card, from version 13 on, shows what only this page knows: see android/…/FloatActs.java.
const hasCard = Boolean(window.nearoFloat) && appVersion >= 13;
let cardIs = '';
function handCard() {
  if (!hasCard) return;
  const [rhythm, onHour] = focusPanel.chosen();
  const seen = ({ act, own }) => (own ? { act, own: { ...own, does: ownDoes(own.emoji) } } : { act });
  const next = JSON.stringify({ rhythm, onHour, act: seen(myAct), now: recent.now.map(act => ({ act })), focus: recent.focus.map(seen), own: own.map(custom => seen({ act: 'custom', own: custom })),
    writing: fitting });
  if (next !== cardIs) nearoFloat.postMessage('card ' + (cardIs = next));
}
// Its pictures, as one strip. Drawn again on another day, because the room may have changed.
const cardTilesKey = 'nearo:card-tiles';
const cardTiles = () => JSON.stringify(myLook ?? seatDefaults[seat].look) + new Date().toDateString();
function handTiles() {
  const names = doing.filter(does => pictureOf[does]);
  if (!hasCard || !names.length) return;
  const strip = Object.assign(document.createElement('canvas'), { width: 80 * names.length, height: 80 }), ink = strip.getContext('2d');
  ink.imageSmoothingEnabled = false;
  names.forEach((does, i) => ink.drawImage(pictureOf[does], i * 80, 0, 80, 80));
  nearoFloat.postMessage('tiles ' + names.join() + ' ' + strip.toDataURL('image/png').split(',')[1]);
  try { localStorage.setItem(cardTilesKey, cardTiles()); } catch {}
}
if (hasCard) {
  const renew = () => {
    if (document.hidden || !floating || ['look-panel', 'books-panel'].includes(openSheet?.id)) return; // these draw pictures of their own
    handCard();
    let last = null;
    try { last = localStorage.getItem(cardTilesKey); } catch {}
    if (last === cardTiles()) return;
    if (doing.every(does => does in pictureOf) && pictureLook === JSON.stringify(myLook ?? seatDefaults[seat].look)) handTiles();
    else drawTiles();
  };
  setTimeout(renew, 4000); // the room first
  setInterval(renew, 20_000);
  document.addEventListener('visibilitychange', () => { if (document.hidden) handCard(); });
  floatingNow = renew;
}
const playsPart = part => ({ on: () => sounds.state().playing[part], set: on => (on ? sounds.pause(part) : sounds.took(part)) });
const running = window.nearoFloat ? createRunning({ stage, parts: {
  floating: { has: () => Boolean(token) || floating, on: () => floating, set: on => nearoFloat.postMessage(on ? 'on ' + token : 'off') },
  film: { has: () => !byId('cam').hidden, on: () => films.live(), set: on => (on ? showSheet('cam', byId('running-row')) : films.press()) }, // you see yourself before they do
  music: { has: () => sounds.state().song !== 'phone', ...playsPart('music') },
  room: { has: () => true, ...playsPart('room') },
  // From version 12 on the app asks whether to ring (MainActivity.java).
  ring: { has: () => appVersion >= 12 && !turn.up && stateOf(turn, Date.now()) === 'focus', on: () => !mute, set: on => { mute = !on; publish(); }, value: () => shortTime(turn.end) },
} }) : null;
let started = false; // the room draws only once all of this file has run
// The picture on the wall leads to today's photos, or straight to the album without anyone to share with.
function showAlbumDoor() {
  const link = album();
  if (link && !sharing()) byId('album').href = link;
  else byId('album').removeAttribute('href');
}
const takers = [...stage.querySelectorAll('[data-take]')], outPhoto = byId('photo-out');
for (const button of takers) button.addEventListener('click', () => byId('photo-camera').click());
// The small camera is always in the status panel; heading out also asks for one.
function offerPhoto(out) {
  const can = sharing() && cameraFits;
  for (const button of takers) {
    const hidden = !can || (button === outPhoto ? !out : out);
    if (button.hidden === hidden) continue;
    button.hidden = hidden;
    if (openSheet?.id === 'status-panel') stage.style.setProperty('--sheet', openSheet.offsetHeight + 'px');
  }
  byId('photo-any').parentNode.hidden = !can;
}

// ---- The album: a tap on the picture on the wall opens it, or asks for its link first.
const albumLink = byId('album-link'), albumMessage = byId('album-message');
function showAlbum() {
  const link = album();
  // With someone to share photos with, the picture on the wall opens today's photos first.
  for (const [el, on] of [[byId('album'), !sharing()], [byId('album-open'), true]]) {
    if (link && on) el.href = link;
    else el.removeAttribute('href');
  }
  byId('album-open').hidden = !link;
  byId('album-remove').hidden = !link;
  byId('album-change').hidden = !link || !sharing();
  editAlbum(!link || !sharing());
  albumLink.value = link;
  setText(albumMessage, '');
}
byId('album-form').addEventListener('submit', event => {
  event.preventDefault();
  const link = cleanAlbum(albumLink.value);
  if (!link) return setText(albumMessage, t('albumBad'));
  keepAlbum(link);
  showAlbum();
  closeSheet(true);
  showNotice('albumSaved');
});
function editAlbum(on) {
  byId('album-edit').hidden = !on;
  byId('album-change').setAttribute('aria-expanded', String(on));
}
byId('album-change').addEventListener('click', () => editAlbum(byId('album-edit').hidden));
byId('album-remove').addEventListener('click', () => {
  keepAlbum('');
  showAlbum();
  albumLink.focus();
});
showAlbum();

stage.addEventListener('pointerdown', event => { press = { x: event.clientX, y: event.clientY }; }, true);
stage.addEventListener('click', event => {
  const slipped = event.detail && press && Math.hypot(event.clientX - press.x, event.clientY - press.y) >= 6;
  if (slipped && event.target.closest('#scene')) return; // turning the room
  const asleep = !awake();
  stir();
  if (!asleep || event.target.closest('button[data-object], .hit, #photo-new, #photo-view, #cam, #their, #knocks')) return; // people, animals and things in the room answer at once, but a link that leaves Nearo waits
  event.stopPropagation(); // the first tap only brings the buttons back
  event.preventDefault();
}, true);
stage.addEventListener('click', event => {
  const { target } = event;
  if (!target.isConnected || target.closest('#photo-view') || target.closest('.sheet button, .sheet input, .sheet label') && !target.closest('[data-close], [data-open]')) return;
  if (target.closest('[data-close]')) return closeSheet(true);
  const button = target.closest('[data-open]');
  if (button) return openSheet === byId(button.dataset.open + '-panel') ? closeSheet(true) : showSheet(button.dataset.open, button);
  if (!target.closest('button, a, .sheet, .seat, .bar')) rest();
});
stage.addEventListener('input', stir);
// With a keyboard the buttons must be there to be reached.
for (const place of [document, stage]) place.addEventListener('keydown', event => {
  if (byId('room-view').hidden) return;
  stir();
  if (event.key !== 'Escape') return;
  if (openCard >= 0) closeCard(true);
  else closeSheet(true);
});
// iPhones lay the keyboard over the page: lift the panels above it.
window.visualViewport?.addEventListener('resize', () => {
  const { height, offsetTop, scale } = visualViewport;
  stage.style.setProperty('--keyboard', scale > 1.01 ? '0px' : Math.max(0, Math.round(innerHeight - height - offsetTop)) + 'px');
});

document.addEventListener('visibilitychange', () => {
  publish();
  render();
});
document.title = t('title');
langListeners.push(() => {
  photos.draw();
  showViewSettings();
  document.title = t('title');
  if (pipWindow) {
    pipWindow.document.title = t('title');
    applyStatic(pipWindow.document);
  }
  render();
});
started = true;
photos.draw();
stir();
{
  const kept = keptLooks();
  if (kept.looks.length && !kept.told) {
    showNotice('keptTold', 12_000);
    saveKeptLooks({ ...kept, told: true });
  }
}
try {
  const note = sessionStorage.getItem(noteKey);
  sessionStorage.removeItem(noteKey);
  if (note === 'paired' && pairing?.pair) notify(t('pairedNow', partnerName()), 8000);
  // Alone at home: say so once, and whenever someone asks to pair.
  if (atHome && pairing && !pairing.pair && (note === 'unpaired' || note === 'alone' || pairing.asks.length || !localStorage.getItem(aloneKey))) {
    pairingStep = note === 'unpaired' ? note : '';
    drawPairing();
    showSheet('pairing', byId('menu'));
    localStorage.setItem(aloneKey, '1');
  }
  if (['googleAdded', 'googleTaken', 'signInCancelled', 'signInFail'].includes(note)) showNotice(note, 8000);
} catch {}
setInterval(render, 250);
connect();
