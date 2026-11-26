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
    if (roomPath.test(lastRoom ?? '')) rooms.push({ path: lastRoom, name: '房间 1', last: Date.now() });
  }
  return rooms.filter(room => roomPath.test(room?.path ?? '') && typeof room.name === 'string');
}

function saveRooms(rooms) {
  try { localStorage.setItem(roomsKey, JSON.stringify(rooms)); } catch {}
}

function nextName(rooms) {
  const used = new Set(rooms.map(room => room.name));
  let n = 1;
  while (used.has('房间 ' + n)) n++;
  return '房间 ' + n;
}

function goToNewRoom() {
  location.href = '/r/' + hex(12);
}

if (location.pathname === '/') {
  const rooms = loadRooms().sort((a, b) => b.last - a.last);
  saveRooms(rooms);
  const wantList = new URLSearchParams(location.search).has('list');
  if (!rooms.length && !wantList) goToNewRoom();
  else if (rooms.length === 1 && !wantList) location.replace(rooms[0].path);
  else showRoomList(rooms);
  await new Promise(() => {});
}

function showRoomList(rooms) {
  document.getElementById('room-view').hidden = true;
  document.getElementById('rooms-view').hidden = false;
  document.title = '我的房间 · 一起专注';
  const list = document.getElementById('room-list');
  const draw = () => {
    list.replaceChildren(...rooms.map(room => {
      const item = document.createElement('li');
      const title = document.createElement('span');
      title.className = 'room-title';
      title.textContent = room.name;
      const enter = document.createElement('button');
      enter.className = 'enter';
      enter.textContent = '进入';
      enter.addEventListener('click', () => { location.href = room.path; });
      const remove = document.createElement('button');
      remove.className = 'subtle';
      remove.textContent = '移除';
      remove.addEventListener('click', () => {
        if (!confirm('从你的列表中移除「' + room.name + '」？对方不受影响。')) return;
        rooms.splice(rooms.indexOf(room), 1);
        saveRooms(rooms);
        draw();
      });
      item.append(title, enter, remove);
      return item;
    }));
  };
  draw();
  document.getElementById('list-new-room').addEventListener('click', goToNewRoom);
}

{
  const rooms = loadRooms();
  let room = rooms.find(entry => entry.path === location.pathname);
  if (!room) {
    room = { path: location.pathname, name: nextName(rooms) };
    rooms.push(room);
  }
  room.last = Date.now();
  saveRooms(rooms);
  try { localStorage.setItem(lastRoomKey, location.pathname); } catch {}

  const nameInput = document.getElementById('room-name');
  nameInput.value = room.name;
  const saveName = () => {
    const name = nameInput.value.trim().slice(0, 30);
    if (!name) { nameInput.value = room.name; return; }
    const latest = loadRooms();
    const entry = latest.find(item => item.path === room.path);
    if (entry) entry.name = name; else latest.push({ ...room, name });
    room.name = name;
    saveRooms(latest);
  };
  nameInput.addEventListener('change', saveName);
  nameInput.addEventListener('keydown', event => { if (event.key === 'Enter') nameInput.blur(); });
  document.getElementById('my-rooms').addEventListener('click', () => { location.href = '/?list'; });
}

const duration = 25 * 60_000;
const breakLength = 5 * 60_000;
const labels = { idle: '在这里', focus: '专注中', break: '休息中', phone: '离开了页面' };
const isPhone = matchMedia('(pointer: coarse)').matches;
const byId = id => document.getElementById(id);
const timer = byId('timer');
const start = byId('start');
const notice = byId('notice');
const hint = byId('hint');
const join = byId('join');
const together = byId('together');
const link = byId('link');
const roomKey = 'body-doubling:' + location.pathname;

let saved;
try { saved = JSON.parse(localStorage.getItem(roomKey)); } catch {}
const id = saved?.id ?? hex(16);
let end = saved?.end ?? 0;
let friend = null;
let seat = 0;
let ws;
let retry = 1000;

function stateFor(deadline, now) {
  if (!deadline) return 'idle';
  if (deadline > now) return 'focus';
  return now - deadline < breakLength ? 'break' : 'idle';
}

// Cached up front: these nodes move into the floating window and back.
const seats = [0, 1].map(index => ({
  seat: document.querySelector('.seat-' + index),
  scene: byId('seat' + index + '-scene'),
  name: byId('seat' + index + '-name'),
  status: byId('seat' + index + '-status'),
  left: byId('seat' + index + '-left'),
}));

// Remember what we last wrote instead of reading the DOM back: browser
// translation replaces the text, and rewriting it makes labels flicker.
const written = new WeakMap();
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

function updateSeat(index, name, state, online = true, remaining = '') {
  const { scene, name: nameEl, status, left } = seats[index];
  scene.dataset.state = state;
  setText(nameEl, name);
  setText(status, online ? labels[state] : '离线');
  const shown = online ? remaining : '';
  left.hidden = !shown;
  setText(left, shown);
}

function render() {
  const now = Date.now();
  const state = stateFor(end, now);
  const display = clock(state === 'focus' ? end - now : duration);
  setText(timer, display);
  setText(start, state === 'focus' ? '结束专注' : '开始专注');
  updateSeat(seat, '你', state);
  hint.hidden = !(isPhone && state === 'focus');
  syncWakeLock(state === 'focus');
  const friendState = friendStateAt(now);
  const friendHere = Boolean(friend) && (friend.online || friendState === 'phone');
  const friendLeft = friendState === 'focus' ? clock(friend.end - now) : '';
  updateSeat(1 - seat, '朋友', friendState, friendHere, friendLeft);
  const canJoin = friendHere && friendState === 'focus' && state !== 'focus' && friend.end - now > 1000;
  join.hidden = !canJoin;
  if (canJoin) setText(byId('join-left'), friendLeft);
  together.hidden = !(state === 'focus' && friendHere && friendState !== 'idle'
    && friend.end > now && Math.abs(friend.end - end) < 1000);
  updateWavable(friendHere && friend.online);
}

let waveTimers = [0, 0];
let lastWave = 0;

function playWave(index) {
  const scene = seats[index].scene;
  scene.dataset.wave = '';
  clearTimeout(waveTimers[index]);
  waveTimers[index] = setTimeout(() => { delete scene.dataset.wave; }, 2000);
}

function updateWavable(canWave) {
  seats.forEach(({ seat: el }, index) => {
    const on = canWave && index === 1 - seat;
    if (el.classList.contains('wavable') === on) return;
    el.classList.toggle('wavable', on);
    if (on) {
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', '向朋友挥手');
    } else {
      el.removeAttribute('tabindex');
      el.removeAttribute('role');
      el.removeAttribute('aria-label');
    }
  });
}

function wave(index) {
  if (!seats[index].seat.classList.contains('wavable')) return;
  const now = Date.now();
  if (now - lastWave < 3000 || ws?.readyState !== WebSocket.OPEN) return;
  lastWave = now;
  ws.send(JSON.stringify({ wave: true }));
  playWave(seat);
}

seats.forEach(({ seat: el }, index) => {
  el.addEventListener('click', () => wave(index));
  el.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    wave(index);
  });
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
  return isPhone && document.hidden && end > Date.now();
}

function friendStateAt(now) {
  const state = stateFor(friend?.end, now);
  return friend?.away && state === 'focus' ? 'phone' : state;
}

function publish() {
  try { localStorage.setItem(roomKey, JSON.stringify({ id, end })); } catch {}
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ end, away: isAway() }));
}

function connect() {
  const url = new URL(location.pathname, location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('id', id);
  if (isPhone) url.searchParams.set('phone', '1');
  ws = new WebSocket(url);
  ws.addEventListener('open', () => {
    retry = 1000;
    publish();
  });
  ws.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.type === 'presence') {
      if (message.seat === 0 || message.seat === 1) seat = message.seat;
      friend = message.friend;
      render();
    } else if (message.type === 'wave') {
      playWave(1 - seat);
    }
  });
  ws.addEventListener('close', event => {
    friend = null;
    render();
    const messages = {
      4003: '房间已满，你仍可单人专注。',
      4004: '房间已在另一个标签页打开。',
      4005: '服务器忙，请稍后再试。',
    };
    if (messages[event.code]) {
      notice.textContent = messages[event.code];
      return;
    }
    setTimeout(connect, retry);
    retry = Math.min(retry * 2, 8000);
  });
}

start.addEventListener('click', () => {
  const now = Date.now();
  end = end > now ? now : now + duration;
  publish();
  render();
});

join.addEventListener('click', () => {
  if (!friend || friend.end <= Date.now()) return;
  end = friend.end;
  publish();
  render();
});

byId('invite').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    notice.textContent = '已复制邀请链接';
    link.hidden = true;
  } catch {
    notice.textContent = '复制下方链接发给朋友';
    link.value = location.href;
    link.hidden = false;
    link.select();
  }
});

byId('new-room').addEventListener('click', goToNewRoom);

const stage = byId('stage');
const stageHome = stage.parentNode;
const stageNext = stage.nextSibling;
const pipButton = byId('pip');
const pipNote = byId('pip-note');
let pipWindow = null;

function restoreStage() {
  stageHome.insertBefore(stage, stageNext);
  pipNote.hidden = true;
  pipButton.hidden = false;
  pipWindow = null;
}

async function openPip() {
  if (pipWindow) return;
  const win = await documentPictureInPicture.requestWindow({ width: 340, height: 210 });
  for (const sheet of document.styleSheets) {
    const link = win.document.createElement('link');
    link.rel = 'stylesheet';
    link.href = sheet.href;
    win.document.head.append(link);
  }
  win.document.title = '一起专注';
  win.document.body.className = 'mini';
  win.document.body.append(stage);
  pipWindow = win;
  pipNote.hidden = false;
  pipButton.hidden = true;
  win.addEventListener('pagehide', restoreStage);
}

if ('documentPictureInPicture' in window && !isPhone) {
  pipButton.hidden = false;
  pipButton.addEventListener('click', () => openPip().catch(() => {
    notice.textContent = '无法打开小窗。';
  }));
  byId('pip-back').addEventListener('click', () => pipWindow?.close());
}

document.addEventListener('visibilitychange', () => {
  publish();
  render();
});
render();
setInterval(render, 250);
connect();
