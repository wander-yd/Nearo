// The café page: up to four people at their tables, one status each, and focusing together.
// The two who are paired come here from their home. Timer, status and day go on where they were,
// because this page keeps them in the same places as ../app.js.
import { pixels } from '/bubbles.js';
import { createDay } from '/day.js';
import { mountFocusPanel } from '/focus-panel.js';
import { cleanLook, presets } from '/looks.js';
import { createMySongs } from '/my-songs.js';
import { createPhoneMusic } from '/phone-music.js';
import { graphicPresets, graphics, modes } from '/room/room.js';
import { mountSoundPanel } from '/sound-panel.js';
import { createAlarm, createSounds } from '/sounds.js';
import { cafeStatuses, cleanCafeStatus } from '/status.js';
import { browserLanguage, languages, strings } from '/strings.js';
import { createTunes } from '/tunes.js';
import { cleanTurn, noTurn, overAt, quiet, restAfter, rests, stateOf, turnFor } from '/turns.js';
import { createPicture } from './picture.js';

const byId = id => document.getElementById(id);
const stored = name => { try { return localStorage.getItem('body-doubling:' + name); } catch { return null; } };
const storedJson = name => { try { return JSON.parse(stored(name)); } catch { return null; } };
const store = (name, value) => { try { localStorage.setItem('body-doubling:' + name, typeof value === 'string' ? value : JSON.stringify(value)); } catch {} };
const goHome = () => location.replace(home ?? '/');

const lang = Object.hasOwn(strings, stored('lang') ?? '') ? stored('lang') : browserLanguage(navigator.language);
const t = (key, ...args) => (typeof strings[lang][key] === 'function' ? strings[lang][key](...args) : strings[lang][key]);
function applyStatic(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', t(el.dataset.i18nLabel));
}
document.documentElement.lang = languages[lang][1];
document.title = t('cafe') + ' · ' + t('title');
applyStatic();

const token = stored('token'), home = /^\/r\/[a-f0-9]{24}$/.exec(stored('home') ?? '')?.[0];
if (!token || !home) {
  goHome();
  await new Promise(() => {});
}

const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const clock = ms => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(part => String(part).padStart(2, '0')).join(':');
};
const shortTime = moment => new Date(moment).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const isPhone = matchMedia('(pointer: coarse)').matches;
const stage = byId('stage'), notice = byId('notice');
let noticeTimer = 0;
function notify(text, ms = 4500) {
  notice.textContent = text;
  notice.classList.add('shown');
  clearTimeout(noticeTimer);
  if (ms) noticeTimer = setTimeout(() => notice.classList.remove('shown'), ms);
}

// ---- What you do: the same turn of focus as at home, and a status only for here.
const roomKey = home, myName = stored('name') ?? '';
let turn = cleanTurn(storedJson(roomKey), Date.now()) ?? noTurn, again = storedJson(roomKey)?.again === true;
let status = cleanCafeStatus(sessionStorage.getItem('nearo:cafe-status'));
let ws = null, retry = 1000, clockOff = 0, me = '', people = [];
const mine = () => people.find(person => person.id === me);
const others = () => people.filter(person => person.id !== me);
const away = () => isPhone && document.hidden && turn.end > Date.now();
function publish() {
  store(roomKey, { ...storedJson(roomKey), ...turn, again });
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ...turn, away: away(), name: myName, look: cleanLook(storedJson('look')), status }));
}

const day = createDay();
const timerAt = time => ({ focus: 'focus', break: 'rest', idle: null })[stateOf(turn, time)];
function noteDay() { // a drink is not one of the statuses at home, so the day keeps it like one of your own
  const kind = status === 'drink' ? 'custom:' + JSON.stringify({ emoji: cafeStatuses.drink, words: t('cafeDrink') }) : status;
  day.note({ timerAt, turns: turn.end ? [turn.end, overAt(turn)] : [], status: kind });
}

// ---- Sounds: what you turned on at home, also for the timer.
let soundPanel = null;
const mySongs = createMySongs(() => soundPanel?.draw());
const songFailed = () => notify(t('soundFailed'));
const phoneMusic = createPhoneMusic(), tunes = createTunes(() => soundPanel?.draw());
const sounds = createSounds(() => soundPanel?.draw(), mySongs, songFailed, () => Date.now() + clockOff, tunes, phoneMusic);
const pals = { state: () => ({ shown: false, me: {}, friend: {} }) }; // showing each other songs is for at home
soundPanel = mountSoundPanel(byId('sounds'), sounds, mySongs, tunes, pals, t, songFailed, Boolean(phoneMusic));
fetch('/api/config').then(response => response.json()).then(config => { if (config.tunes) tunes.allow(); }).catch(() => {});
applyStatic(byId('sounds'));
soundPanel.draw();
const alarm = createAlarm(() => render()), quietAlarm = createAlarm(() => render()); // the second: when the music stops or goes on
let heard = { end: turn.end, state: null };
function hearTime(state, now) {
  const was = heard;
  heard = { end: turn.end, state };
  sounds.setFocus(state === 'focus');
  const { until, next } = quiet(turn, now, sounds.state().quiet);
  sounds.rest(until);
  quietAlarm(next);
  sounds.planRests(state === 'idle' ? [] : rests(turn, sounds.state().quiet));
  alarm(!sounds.state().alerts || state === 'idle' ? 0 : state === 'focus' ? turn.end : overAt(turn));
  if (!was.state || was.state === state || was.end !== turn.end) return;
  if (now - (state === 'break' ? turn.end : overAt(turn)) >= 90_000) return; // old news
  sounds.alert(state === 'break' ? 'end' : 'back');
  if (state === 'break') return stir();
  const round = again && focusPanel.again(); // the next round begins by itself
  if (round) { turn = turnFor(round[0], Date.now(), round[1]); publish(); }
}

// ---- The picture, with the light and the way of drawing chosen at home.
const kept = storedJson('view'), view = { mode: modes.includes(kept?.mode) ? kept.mode : 'step', ...(kept?.saving ? graphicPresets.saving : graphicPresets.balanced) };
for (const [part, choices] of Object.entries(graphics)) if (!kept?.saving && choices.includes(kept?.[part])) view[part] = kept[part];
stage.toggleAttribute('data-still', view.fire === 'off');
const air = storedJson('air') ?? {};
const weather = ['rain', 'snow'].includes(air.weather) ? air.weather : 'clear';
const light = air.light >= 0 && air.light <= 100 ? air.light / 100 : 1;
function timeOfDay() {
  if (['day', 'evening', 'night'].includes(air.time)) return air.time;
  const hour = new Date().getHours();
  return hour >= 7 && hour < 17 ? 'day' : hour >= 17 && hour < 19 ? 'evening' : 'night';
}
const picture = createPicture(byId('scene'), view, { clock: () => Date.now() + clockOff, drew: kind => { stage.dataset.kind = kind; } });
byId('turn-left').addEventListener('click', () => picture.quarter(1));
byId('turn-right').addEventListener('click', () => picture.quarter(-1));
const seats = [...document.querySelectorAll('.person')].map(el => ({ el, hit: el.querySelector('.hit'), icon: el.querySelector('.bubble-emoji'), name: el.querySelector('.bubble-name') }));

const poses = { here: 'sit', laptop: 'laptop', drink: 'drink', eat: 'eat', phone: 'phone' };
const labels = { here: 'statusHere', laptop: 'statusLaptop', drink: 'cafeDrink', eat: 'statusEat', phone: 'statusPhone' };
const defaults = [presets.black, presets.white, { ...presets.black, hood: false, extras: [], shirt: 2 }, { ...presets.white, hood: false, extras: [], shirt: 1 }];
// What someone is doing now: { emoji, text, pose }.
function doing(person, now) {
  const state = stateOf(person, now), kind = cleanCafeStatus(person.status);
  if (state === 'focus') return person.away ? { emoji: '📱', text: t('phone'), pose: 'phone' } : { emoji: '📖', text: t('focus'), pose: 'focus' };
  if (state === 'break') return { emoji: '☕', text: t('break'), pose: 'drink' };
  return { emoji: cafeStatuses[kind], text: t(labels[kind]), pose: poses[kind] };
}
const nameOf = person => person.name || t('friend');

function render() {
  const now = Date.now();
  hearTime(stateOf(turn, now), now);
  const state = stateOf(turn, now), at = new Date(now);
  noteDay();
  if (waitingVersion && state !== 'focus' && !openSheet && !sounds.ringing()) return reload(waitingVersion);
  stage.dataset.state = state;
  byId('timer').hidden = state === 'idle';
  byId('wall').hidden = state !== 'idle';
  if (state === 'idle') setText(byId('wall'), shortTime(now));
  else setText(byId('timer'), clock(turn.up && state === 'focus' ? now - turn.up : (state === 'focus' ? turn.end : overAt(turn)) - now));
  setText(byId('phase'), state === 'idle' ? '' : t(state));
  setText(byId('start-label'), t({ focus: 'stop', break: again ? 'nextRound' : 'skipRest', idle: 'start' }[state]));
  byId('more').hidden = state !== 'break';
  setText(byId('now-emoji'), cafeStatuses[status]);
  setText(byId('now-label'), t(labels[status]));
  for (const button of byId('status-row').children) button.setAttribute('aria-pressed', String(button.dataset.status === status));

  const sitting = seats.map((seat, i) => {
    const person = people.find(other => other.seat === i);
    seat.el.hidden = !person;
    if (!person) return null;
    const own = person.id === me, does = doing(own ? { ...turn, status } : person, now), name = own ? t('you') : nameOf(person);
    seat.el.classList.toggle('gone', !own && !person.online && !person.away);
    if (seat.icon.textContent !== does.emoji) { seat.icon.textContent = does.emoji; seat.icon.style.backgroundImage = pixels(does.emoji); }
    setText(seat.name, own ? '' : nameOf(person));
    if (seat.hit.ariaLabel !== name + ' · ' + does.text) seat.hit.ariaLabel = name + ' · ' + does.text;
    return { look: cleanLook(person.look) ?? defaults[i], pose: does.pose };
  });
  const time = timeOfDay();
  Object.assign(stage.dataset, { time, weather });
  if (me) picture.show({ time, weather, light, clock: at.getHours() * 60 + Math.floor(at.getMinutes() / 5) * 5, seats: sitting });

  // Somebody's focus to join: the one that lasts longest, so nobody is cut short.
  const running = others().filter(person => !person.up && stateOf(person, now) === 'focus' && person.end - now > 1000).sort((a, b) => b.end - a.end)[0];
  leader = state === 'focus' ? null : running ?? null;
  if (byId('join').hidden && leader) stir();
  byId('join').hidden = !leader;
  if (leader) setText(byId('join-left'), clock(leader.end - now));
  focusPanel.keepUp(leader ? { name: nameOf(leader), end: leader.end } : null);
  const shared = state === 'focus' && !turn.up && others().some(person => !person.up && Math.abs(person.end - turn.end) < 1000);
  byId('together').hidden = !shared;
  byId('phase').hidden = shared;
  if (openSheet?.id === 'person-panel' && !others().some(person => person.id === met)) closeSheet();
  soundPanel.tick();
  giveHeld(state);
  keepAwake(state === 'focus');
}

// ---- Waves and hearts. Those that come during your focus wait until it is over.
let met = '', reacted = 0, held = { wave: 0, heart: 0 }; // met: whose panel is open
function showReaction(from, to, kind) {
  const giver = people.find(person => person.id === from), taker = people.find(person => person.id === to);
  if (!giver || !taker) return;
  picture.react(giver.seat, taker.seat, kind);
  const { el } = seats[giver.seat];
  delete el.dataset[kind];
  el.getBoundingClientRect(); // starts the movement again if it still runs
  el.dataset[kind] = '';
  setTimeout(() => { delete el.dataset[kind]; }, 2000);
}
function react(kind) {
  const to = people.find(person => person.id === met), now = Date.now();
  closeSheet(true);
  if (!to || now - reacted < 3000 || ws?.readyState !== WebSocket.OPEN) return;
  reacted = now;
  ws.send(JSON.stringify({ react: kind, to: to.id }));
  if (stateOf(to, now) === 'focus') notify(t('waitsForFriend'));
}
function giveHeld(state) {
  if (state === 'focus' || !(held.wave || held.heart)) return;
  notify(t('held', held.wave, held.heart), 9000);
  held = { wave: 0, heart: 0 };
}
byId('person-panel').addEventListener('click', event => {
  const kind = event.target.closest('[data-kind]')?.dataset.kind;
  if (kind) react(kind);
});
seats.forEach(({ hit, el }, i) => {
  const open = () => {
    const person = people.find(other => other.seat === i);
    if (!person) return;
    if (person.id === me) return showSheet('status', hit);
    met = person.id;
    setText(byId('person-name'), nameOf(person));
    showSheet('person', hit);
  };
  hit.addEventListener('click', open);
  el.querySelector('.bubble').addEventListener('click', open);
});

// ---- Focusing. The panel is the one from home.
let undone = null, undoTimer = 0, leader = null;
function setTurn(next, goOn = false) {
  noteDay();
  turn = next;
  again = goOn;
  undone = null;
  byId('undo').hidden = true;
  publish();
  render();
}
function stopFocus() {
  const now = Date.now();
  if (turn.up && now - turn.up >= 60_000) return setTurn({ end: now, up: 0, rest: restAfter(now - turn.up) });
  const before = [turn, again];
  setTurn(noTurn);
  undone = before;
  byId('undo').hidden = false;
  stir();
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { byId('undo').hidden = true; undone = null; }, 8000);
}
function joinIn() {
  if (leader) setTurn({ end: leader.end, up: 0, rest: leader.rest, from: leader.from ?? 0 });
  closeSheet();
}
const begin = (rhythm, onHour) => { setTurn(turnFor(rhythm, Date.now(), onHour), Boolean(focusPanel.again())); closeSheet(); };
const focusPanel = mountFocusPanel(byId('focus-panel'), { t, time: shortTime, begin, join: joinIn, resized() {} });
byId('start').addEventListener('click', () => {
  const state = stateOf(turn, Date.now()), round = again && focusPanel.again();
  if (state === 'focus') stopFocus();
  else if (state === 'idle') { if (openSheet?.id === 'focus-panel') closeSheet(true); else showSheet('focus', byId('start')); }
  else if (round) begin(...round);
  else setTurn(noTurn);
});
byId('more').addEventListener('click', () => setTurn({ ...turn, end: Date.now() + 5 * 60_000 }, again));
byId('undo-stop').addEventListener('click', () => { if (undone) setTurn(...undone); });
byId('join').addEventListener('click', joinIn);

byId('status-row').append(...Object.entries(cafeStatuses).map(([kind, emoji]) => {
  const button = document.createElement('button'), face = document.createElement('span'), label = document.createElement('span');
  button.dataset.status = kind;
  face.textContent = emoji;
  face.ariaHidden = 'true';
  label.textContent = t(labels[kind]);
  button.append(face, label);
  button.addEventListener('click', () => {
    noteDay();
    status = kind;
    try { sessionStorage.setItem('nearo:cafe-status', kind); } catch {}
    publish();
    closeSheet(true);
    render();
  });
  return button;
}));

// ---- The controls hide by themselves, as at home.
let openSheet = null, opener = null, calm = 0;
function stir() {
  stage.classList.add('awake');
  clearTimeout(calm);
  if (!window.keepControls) calm = setTimeout(() => { if (openSheet) stir(); else rest(); }, 5000);
}
function rest() {
  clearTimeout(calm);
  closeSheet();
  stage.classList.remove('awake');
}
function showSheet(name, from) {
  closeSheet();
  openSheet = byId(name + '-panel');
  opener = from;
  openSheet.hidden = false;
  stage.classList.add('sheeted');
  if (from.hasAttribute('aria-controls')) from.setAttribute('aria-expanded', 'true');
  if (name === 'focus') focusPanel.open();
  openSheet.focus({ preventScroll: true });
}
function closeSheet(refocus) {
  if (!openSheet) return;
  openSheet.hidden = true;
  openSheet = null;
  stage.classList.remove('sheeted');
  if (opener.hasAttribute('aria-controls')) opener.setAttribute('aria-expanded', 'false');
  if (refocus) opener.focus({ preventScroll: true });
}
stage.addEventListener('click', event => {
  const asleep = !stage.classList.contains('awake');
  stir();
  if (!asleep || event.target.closest('.person')) return; // people answer at once
  event.stopPropagation(); // the first tap only brings the buttons back
  event.preventDefault();
}, true);
stage.addEventListener('click', ({ target }) => {
  if (target.closest('[data-close]')) return closeSheet(true);
  const button = target.closest('[data-open]');
  if (button) return openSheet?.id === button.dataset.open + '-panel' ? closeSheet(true) : showSheet(button.dataset.open, button);
  if (target.isConnected && !target.closest('button, a, .sheet, .person, .bar')) rest();
});
stage.addEventListener('input', stir);
document.addEventListener('keydown', event => { stir(); if (event.key === 'Escape') closeSheet(true); });

let wakeLock = null, asking = false;
async function keepAwake(focusing) {
  if (!isPhone || !('wakeLock' in navigator) || asking || focusing && !document.hidden === Boolean(wakeLock)) return;
  if (!focusing) { wakeLock?.release().catch(() => {}); wakeLock = null; return; }
  if (document.hidden) return;
  asking = true;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch {}
  asking = false;
}

// ---- New versions: reload once, but never in the middle of a focus.
const myVersion = document.querySelector('meta[name=nearo-version]').content;
let waitingVersion = null;
function isNew(version) {
  if (typeof version !== 'string' || !/^[\w-]+$/.test(myVersion) || version === myVersion) return;
  try { if (sessionStorage.getItem('body-doubling:reloaded-for') === version) return; } catch {} // it did not help before
  waitingVersion = version;
}
function reload(version) {
  try { sessionStorage.setItem('body-doubling:reloaded-for', version); } catch {}
  location.reload();
}

// ---- The connection
byId('home').addEventListener('click', () => {
  noteDay();
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ leave: true }));
  location.href = home;
});
let greeted = new Set(), settled = false; // whether we know since connecting who was here
function connect() {
  const url = new URL('/cafe', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  if (isPhone) url.searchParams.set('phone', '1');
  ws = new WebSocket(url, ['nearo', token]);
  ws.addEventListener('open', () => { retry = 1000; settled = false; publish(); });
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.type === 'cafe') {
      isNew(message.version);
      if (Number.isSafeInteger(message.now)) clockOff = message.now - Date.now();
      ({ me, people } = message);
      // Their name follows a moment after them.
      const came = others().filter(person => person.name && !greeted.has(person.id)), news = settled && came[0];
      greeted = new Set(others().filter(person => person.name).map(person => person.id));
      settled = true;
      if (news && stateOf(turn, Date.now()) !== 'focus') {
        sounds.alert('came');
        notify(t('cafeCame', news.name));
      }
      render();
    } else if (message.type === 'react') {
      const { from, to, kind } = message;
      if (to === me && stateOf(turn, Date.now()) === 'focus') { held[kind]++; return; }
      showReaction(from, to, kind);
      if (to === me) sounds.alert(kind);
    }
  });
  ws.addEventListener('close', ({ code }) => {
    if (code === 4006 || code === 4007) return goHome(); // not paired, or no longer
    if (code === 4004) { day.stop(); return notify(t('otherTab'), 0); }
    if (code === 4005) return notify(t('busy'), 0);
    setTimeout(connect, retry);
    retry = Math.min(retry * 2, 8000);
  });
}
document.addEventListener('visibilitychange', () => { publish(); render(); });
setInterval(() => fetch('/api/ping', { cache: 'no-store' }).catch(() => {}), 10 * 60_000); // free hosting sleeps without visits
stir();
render();
setInterval(render, 250);
connect();
