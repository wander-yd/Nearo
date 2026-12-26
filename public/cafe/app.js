// The café page: up to four people at their tables, one status each, and focusing together.
// The two who are paired come here from their home. Timer, status and day go on where they were,
// because this page keeps them in the same places as ../app.js. Friends come with a link or a code,
// without an account: they knock, and nothing about them is kept but their name and look on their device.
// Only when they become friends with someone here does this page make an account for them.
import { pixels } from '/bubbles.js';
import { createDay } from '/day.js';
import { mountFocusPanel } from '/focus-panel.js';
import { cleanLook, guestLooks, presets } from '/looks.js';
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

const lang = Object.hasOwn(strings, stored('lang') ?? '') ? stored('lang') : browserLanguage(navigator.language);
const t = (key, ...args) => (typeof strings[lang][key] === 'function' ? strings[lang][key](...args) : strings[lang][key]);
function applyStatic(root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of root.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', t(el.dataset.i18nLabel));
}
document.documentElement.lang = languages[lang][1];
document.title = t('cafe') + ' · ' + t('title');
applyStatic();

let token = stored('token');
const home = /^\/r\/[a-f0-9]{24}$/.exec(stored('home') ?? '')?.[0];
const sixDigits = text => /^\d{6}$/.exec(String(text ?? '').replace(/\D/g, ''))?.[0] ?? '';
const spaced = code => code.slice(0, 3) + ' ' + code.slice(3);
// The code stands behind a # in the link, so it is not sent along when the page is loaded.
const linked = sixDigits(location.hash);
// Or a friend invited them: then the door is open already.
const invitation = token && /^#([a-f0-9]{32})$/.exec(location.hash)?.[1];
async function isOwn(code) {
  try {
    const response = await fetch('/api/cafe', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ code }), signal: AbortSignal.timeout(8000) });
    return (await response.json()).own === true;
  } catch { return false; }
}
const passKey = 'nearo:cafe-pass';
let pass = '';
try { pass = sessionStorage.getItem(passKey) ?? ''; } catch {}
function keepPass(next) {
  pass = next;
  try { if (next) sessionStorage.setItem(passKey, next); else sessionStorage.removeItem(passKey); } catch {}
}
if (invitation) { // this tab may hold an older pass; a reload later goes by the new one
  keepPass('');
  history.replaceState(null, '', location.pathname);
}
const guest = Boolean(invitation) || !token || !home || Boolean(pass) || Boolean(linked) && !await isOwn(linked);

const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
const clock = ms => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(part => String(part).padStart(2, '0')).join(':');
};
const shortTime = moment => new Date(moment).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const isPhone = matchMedia('(pointer: coarse)').matches;
const stage = byId('stage'), notice = byId('notice');
stage.toggleAttribute('data-guest', guest);
stage.toggleAttribute('data-host', !guest);
if (guest) byId('home').querySelector('.label').textContent = t('cafeLeave');
let noticeTimer = 0;
function notify(text, ms = 4500) {
  notice.textContent = text;
  notice.classList.add('shown');
  clearTimeout(noticeTimer);
  if (ms) noticeTimer = setTimeout(() => notice.classList.remove('shown'), ms);
}

// ---- What you do: the same turn of focus as at home, and a status only for here.
const roomKey = guest ? 'cafe-turn' : home, myName = stored('name') ?? '';
let turn = cleanTurn(storedJson(roomKey), Date.now()) ?? noTurn, again = storedJson(roomKey)?.again === true;
let status = cleanCafeStatus(sessionStorage.getItem('nearo:cafe-status') ?? (guest ? null : storedJson('status')?.kind));
// What the two from the home choose here goes home with them: the status (a drink is only for here), and
// when it was, so that the desktop program or the floating room does not take it back.
function chose(kind) {
  if (guest) return;
  const kept = storedJson('status');
  store('status', { ...kept, kind: kind ?? kept?.kind ?? 'here', since: Date.now() });
  try { sessionStorage.setItem('nearo:cafe-chose', Date.now()); } catch {}
}
let ws = null, retry = 1000, clockOff = 0, me = '', people = [];
const others = () => people.filter(person => person.id !== me);
const away = () => isPhone && document.hidden && turn.end > Date.now();
function publish() {
  store(roomKey, { ...storedJson(roomKey), ...turn, again });
  if (me && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ ...turn, away: away(), status, ...(!guest && { name: myName, look: cleanLook(storedJson('look')) }) }));
}

const day = guest && !home ? { note() {}, stop() {} } : createDay(); // a friend's own Nearo counts their day, nothing else does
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
  if (me || guest) picture.show({ time, weather, light, clock: at.getHours() * 60 + Math.floor(at.getMinutes() / 5) * 5, seats: sitting });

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
  if (openSheet?.id === 'person-panel') { if (others().some(person => person.id === met)) drawTie(); else closeSheet(); }
  soundPanel.tick();
  showFriends(state);
  giveHeld(state);
  keepAwake(state === 'focus');
}

const tell = data => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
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
// ---- Friends. Both have to say so; people from one home are not asked, they are paired.
let madeAccount = false;
async function ensureAccount() {
  const create = async () => {
    token = stored('token'); // another tab may have made one meanwhile
    if (token) return;
    let self = stored('self');
    if (!/^[a-f0-9]{32}$/.test(self ?? '')) {
      self = [...crypto.getRandomValues(new Uint8Array(16))].map(byte => byte.toString(16).padStart(2, '0')).join('');
      store('self', self);
    }
    const name = stored('name') || comeName.value.trim() || stored('cafe-name') || '';
    const response = await fetch('/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, rooms: [], self, look: storedJson('look') ?? guestLooks[look], pass }), signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(response.status);
    ({ token } = await response.json());
    store('token', token);
    madeAccount = true;
  };
  if (!token) await (navigator.locks ? navigator.locks.request('nearo-account', create) : create());
}
async function befriend(id) {
  try { if (guest) await ensureAccount(); } catch { return notify(t('accountError')); }
  tell({ befriend: id, ...(guest && { token }) });
}
const tie = byId('tie'), tieMain = byId('tie-main'), tieEnd = byId('tie-end'), tieBlock = byId('tie-block');
let sure = ''; // the button that was tapped once
function drawTie() {
  const person = people.find(one => one.id === met), how = person?.tie;
  tie.hidden = !how;
  if (!how) return;
  setText(tieMain.querySelector('span'), t({ friend: 'friends', asked: 'friendAsked', blocked: 'friendBarred' }[how] ?? 'friendAdd'));
  tieMain.querySelector('use').setAttribute('href', how === 'friend' ? '#i-check' : '#i-friend');
  tieMain.disabled = how !== 'none' && how !== 'asks';
  tieEnd.hidden = how !== 'friend';
  tieBlock.hidden = !person.known || how === 'blocked';
  setText(tieEnd, t(sure === 'end' ? 'friendRemoveSure' : 'friendRemove'));
  setText(tieBlock, t(sure === 'block' ? 'friendBlockSure' : 'friendBlock'));
}
tieMain.addEventListener('click', () => { befriend(met); closeSheet(true); });
for (const [button, name, message] of [[tieEnd, 'end', 'unfriend'], [tieBlock, 'block', 'block']]) button.addEventListener('click', () => {
  if (sure !== name) { sure = name; return drawTie(); }
  tell({ [message]: met });
  closeSheet(true);
});
byId('person-panel').addEventListener('click', event => {
  const kind = event.target.closest('.greet [data-kind]')?.dataset.kind;
  if (kind) react(kind);
});
seats.forEach(({ hit, el }, i) => {
  const open = () => {
    const person = people.find(other => other.seat === i);
    if (!person) return;
    if (person.id === me) return showSheet('status', hit);
    met = person.id;
    sure = '';
    drawTie();
    setText(byId('person-name'), nameOf(person));
    document.querySelector('[data-kind=heart]').hidden = guest || person.guest; // hearts stay between the two
    showSheet('person', hit);
  };
  hit.addEventListener('click', open);
  el.querySelector('.bubble').addEventListener('click', open);
});

// ---- Friends at the door, and the invitation. Only the two from the home have these.
let code = '', waiting = [], atDoor = false; // atDoor: whether they looked who knocks during a focus
const signed = (tag, icon, label, act, className = '') => {
  const button = Object.assign(document.createElement(tag), { className, ariaLabel: label });
  button.innerHTML = `<svg class="i" aria-hidden="true"><use href="#i-${icon}"/></svg>`;
  button.addEventListener('click', act);
  return button;
};
let drawnWho = '', drawnKnocks = '', drawnPals = '';
// Your own friends, to invite with one tap. mates says who is invited and who is here.
let friends = [], mates = { invited: [], here: [] };
async function readFriends() {
  try {
    const response = await fetch('/api/friends', { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(8000) });
    if (response.ok) ({ friends } = await response.json());
  } catch {} // the link is still there
  render();
}
function drawPals() {
  const list = friends.filter(({ id }) => !mates.here.includes(id)), full = people.filter(person => person.guest).length >= 2;
  const next = JSON.stringify([list, mates.invited, full]);
  if (next === drawnPals) return;
  drawnPals = next;
  byId('pals').hidden = !list.length;
  byId('pals').replaceChildren(...list.map(({ id, name }) => {
    const row = document.createElement('li'), who = document.createElement('b'), button = document.createElement('button'), asked = mates.invited.includes(id);
    who.translate = false;
    who.textContent = name || t('friend');
    button.className = asked ? 'subtle' : 'primary';
    button.textContent = t(asked ? 'cafeAsked' : 'cafeInvite');
    button.ariaLabel = button.textContent + ' · ' + who.textContent;
    button.disabled = asked || full;
    button.addEventListener('click', () => { tell({ invite: id }); notify(t('cafeAskedNote')); });
    row.append(who, button);
    return row;
  }));
}
// Cards for whoever knocks, and for whoever wants to be friends.
function showCards(knocks, asks) {
  const full = people.filter(person => person.guest).length >= 2, next = JSON.stringify([knocks, asks, full]);
  if (next === drawnKnocks) return;
  drawnKnocks = next;
  const card = (face, name, no, yes) => {
    const el = Object.assign(document.createElement('div'), { className: 'knock' });
    el.append(face, Object.assign(document.createElement('b'), { textContent: name, translate: false }), no, yes);
    return el;
  };
  byId('knocks').replaceChildren(...knocks.map(({ id, name, pick }) => {
    const yes = signed('button', 'check', t('cafeLetIn', name), () => tell({ admit: id }), 'yes');
    yes.disabled = full;
    return card(Object.assign(new Image(), { src: `/cafe/pictures/look-${Number(pick)}.webp`, alt: '' }), name, signed('button', 'x', t('cafeNotNow', name), () => tell({ refuse: id })), yes);
  }), ...asks.map(({ id, name }) => card(signed('span', 'friend').firstChild, name,
    signed('button', 'x', t('friendNo', name), () => tell({ ignore: id })), signed('button', 'check', t('friendYes', name), () => befriend(id), 'yes'))));
}
function showFriends(state) {
  const asks = state === 'focus' ? [] : others().filter(person => person.tie === 'asks').map(person => ({ id: person.id, name: nameOf(person) }));
  if (guest) return showCards([], asks);
  byId('code').hidden = !code;
  setText(byId('code').querySelector('span'), spaced(code));
  for (const plus of document.querySelectorAll('.plus')) plus.hidden = people.some(person => person.seat === Number(plus.dataset.at));
  // During a focus only the door lights up; who it is shows after a tap on it.
  if (!waiting.length) atDoor = false;
  const show = waiting.length && (state !== 'focus' || atDoor) ? waiting : [];
  byId('at-door').hidden = !waiting.length || show.length > 0;
  showCards(show, asks);
  if (openSheet?.id !== 'invite-panel') { drawnWho = ''; return; }
  drawPals();
  const list = people.map(person => ({ ...person, does: doing(person.id === me ? { ...turn, status } : person, Date.now()).emoji }));
  const next = JSON.stringify([code, list.map(({ id, name, does }) => [id, name, does])]);
  if (next === drawnWho) return;
  drawnWho = next;
  setText(byId('invite-title'), people.length + ' / 4');
  setText(byId('invite-code'), spaced(code));
  byId('who').replaceChildren(...list.map(person => {
    const row = document.createElement('li'), name = document.createElement('b'), icon = document.createElement('span');
    icon.textContent = person.does;
    name.translate = false;
    name.textContent = person.id === me ? t('you') : nameOf(person);
    row.append(icon, name);
    if (person.guest) row.append(signed('button', 'x', t('cafeRemove', nameOf(person)), () => tell({ remove: person.id }), 'round'));
    return row;
  }));
}
byId('at-door').addEventListener('click', () => { atDoor = true; render(); });
byId('recode').addEventListener('click', () => tell({ recode: true }));
byId('copy').addEventListener('click', async () => {
  const link = location.origin + '/cafe#' + code;
  try {
    await navigator.clipboard.writeText(link);
    notify(t('cafeCopied'));
  } catch { notify(link, 20_000); }
});

// ---- Focusing. The panel is the one from home.
let undone = null, undoTimer = 0, leader = null;
function setTurn(next, goOn = false) {
  noteDay();
  turn = next;
  chose();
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
    chose(kind === 'drink' ? undefined : kind);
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
  if (stage.hasAttribute('data-outside')) return;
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
  if (name === 'invite') { render(); readFriends(); }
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
  if (!asleep || event.target.closest('.person, #come, #knocks, #at-door')) return; // people answer at once
  event.stopPropagation(); // the first tap only brings the buttons back
  event.preventDefault();
}, true);
stage.addEventListener('click', ({ target }) => {
  if (target.closest('[data-close]')) return closeSheet(true);
  const button = target.closest('[data-open]');
  if (button) return openSheet?.id === button.dataset.open + '-panel' ? closeSheet(true) : showSheet(button.dataset.open, button);
  if (target.isConnected && !target.closest('button, a, .sheet, .person, .bar, #come, #knocks')) rest();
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
  tell({ leave: true });
  if (guest) { keepPass(''); if (!home) return outside('cafeOut'); }
  location.href = home;
});
// A friend's way in: pick a look and a name, knock, and wait.
const come = byId('come'), comeName = byId('come-name'), comeCode = byId('come-code'), comeGo = byId('come-go');
let look = 0, knocking = '';
function pickLook(next) {
  look = guestLooks[next] ? next : 0;
  for (const button of come.querySelectorAll('[data-look]')) button.setAttribute('aria-pressed', String(Number(button.dataset.look) === look));
}
function outside(why = '') { // back in front of the door
  knocking = '';
  me = '';
  people = [];
  settled = false;
  closeSheet();
  stage.toggleAttribute('data-outside', true);
  come.hidden = false;
  for (const field of come.querySelectorAll('input, .looks button')) field.disabled = false;
  setText(byId('come-status'), why && t(why));
  setText(comeGo, t('cafeKnock'));
  if (turn.end) { turn = noTurn; store(roomKey, turn); }
}
if (guest) {
  comeName.value = stored('cafe-name') ?? myName;
  comeCode.value = linked && spaced(linked);
  pickLook(Number(stored('cafe-look')));
  byId('come-home').hidden = !home;
  come.querySelectorAll('[data-look]').forEach((button, i) => { button.ariaLabel = t('cafeLook', i + 1); });
  come.addEventListener('click', event => {
    const picked = event.target.closest('[data-look]')?.dataset.look;
    if (picked) pickLook(Number(picked));
  });
  come.addEventListener('submit', event => {
    event.preventDefault();
    if (knocking) { // enough waiting
      const old = ws;
      ws = null;
      old?.close();
      return outside();
    }
    const name = comeName.value.trim(), typed = sixDigits(comeCode.value);
    if (!name) return comeName.focus();
    if (!typed) { setText(byId('come-status'), t('cafeNoSuch')); return comeCode.focus(); }
    store('cafe-name', name);
    store('cafe-look', String(look));
    for (const field of come.querySelectorAll('input, .looks button')) field.disabled = true;
    setText(byId('come-status'), t('cafeWaiting'));
    setText(comeGo, t('cafeCancel'));
    knocking = typed;
    connect();
  });
}
const reasons = { 4003: 'cafeFull', 4005: 'busy', 4008: 'cafeNoSuch', 4009: 'cafeRefused', 4010: 'cafeNobody', 4011: 'cafeOut', 4012: 'cafeTries' };

let greeted = new Set(), settled = false; // whether we know since connecting who was here
function connect() {
  const url = new URL('/cafe', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  if (isPhone) url.searchParams.set('phone', '1');
  const mine = ws = new WebSocket(url, guest ? ['nearo-cafe', pass || knocking] : ['nearo', token]);
  ws.addEventListener('open', () => {
    retry = 1000;
    settled = false;
    if (guest && !pass) tell({ knock: { name: comeName.value.trim(), look, ...(token && { token }) } });
  });
  ws.addEventListener('message', event => {
    if (ws !== mine) return;
    const message = JSON.parse(event.data);
    if (message.type === 'cafe') {
      isNew(message.version);
      if (Number.isSafeInteger(message.now)) clockOff = message.now - Date.now();
      const first = !settled, knocked = new Set(waiting.map(one => one.id));
      const asked = new Set(people.filter(person => person.tie === 'asks').map(person => person.id));
      ({ me, people, code = '', waiting = [], pals: mates = mates } = message);
      // Their name follows a moment after them.
      const came = others().filter(person => person.name && !greeted.has(person.id)), news = settled && came[0];
      greeted = new Set(others().filter(person => person.name).map(person => person.id));
      settled = true;
      if (news && stateOf(turn, Date.now()) !== 'focus') {
        sounds.alert('came');
        notify(t('cafeCame', news.name));
      }
      if (first) publish(); // what goes on here since before
      if ((waiting.some(one => !knocked.has(one.id)) || people.some(one => one.tie === 'asks' && !asked.has(one.id))) && stateOf(turn, Date.now()) !== 'focus') { sounds.alert('came'); stir(); }
      render();
    } else if (message.type === 'in') { // the door opened, or they came back
      keepPass(message.pass);
      knocking = '';
      come.hidden = true;
      stage.toggleAttribute('data-outside', false);
      stir();
    } else if (message.type === 'friend') {
      if (message.problem) return notify(t(message.problem === 'full' ? 'friendsFull' : 'accountError'));
      if (stateOf(turn, Date.now()) !== 'focus') notify(t('friendNow', message.name || t('friend')) + (madeAccount ? ' · ' + t('friendKeep') : ''), madeAccount ? 12_000 : undefined);
    } else if (message.type === 'react') {
      const { from, to, kind } = message;
      if (to === me && stateOf(turn, Date.now()) === 'focus') { held[kind]++; return; }
      showReaction(from, to, kind);
      if (to === me) sounds.alert(kind);
    }
  });
  ws.addEventListener('close', ({ code }) => {
    if (ws !== mine) return;
    if (guest && (reasons[code] || !pass)) {
      if (code !== 4005 && code !== 4012) keepPass('');
      return outside(reasons[code] ?? (knocking ? 'accountError' : 'cafeOut'));
    }
    if (code === 4006 || code === 4007) return location.replace('/'); // not paired, or no longer
    if (code === 4004) { day.stop(); return notify(t('otherTab'), 0); }
    if (code === 4005) return notify(t('busy'), 0);
    setTimeout(connect, retry);
    retry = Math.min(retry * 2, 8000);
  });
}
document.addEventListener('visibilitychange', () => { publish(); render(); });
setInterval(() => fetch('/api/ping', { cache: 'no-store' }).catch(() => {}), 10 * 60_000); // free hosting sleeps without visits
stir();
if (invitation) {
  stage.toggleAttribute('data-outside', true);
  knocking = invitation;
} else if (guest && !pass) outside();
render();
setInterval(render, 250);
if (!guest || pass || invitation) connect();
