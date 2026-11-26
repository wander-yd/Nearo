const strings = {
  zh: {
    title: '一起专注', myRooms: '我的房间', newRoom: '新房间', enter: '进入', remove: '移除',
    removeConfirm: name => '从你的列表中移除「' + name + '」？对方不受影响。',
    nobody: '没人在', someone: '有人在线', roomName: '房间名字', roomN: n => '房间 ' + n,
    pip: '小窗', invite: '复制邀请链接', roomAria: '双人房间', reactMenu: '和朋友互动',
    wave: '挥手', heart: '送爱心', you: '你', friend: '朋友', myName: '你的名字',
    youNamed: name => name + '（你）', namedHere: name => name + ' 在线',
    idle: '在这里', focus: '专注中', break: '休息中', phone: '离开了页面', offline: '离线',
    timerAria: '专注计时器', remaining: '剩余时间', start: '开始专注', stop: '结束专注',
    together: '🔗 一起专注中', pipNote: '正在小窗中显示', pipBack: '收回',
    join: '加入朋友的番茄钟', hint: '专注时保持这个页面开着', linkLabel: '邀请链接',
    full: '房间已满，你仍可单人专注。', otherTab: '房间已在另一个标签页打开。',
    busy: '服务器忙，请稍后再试。', copied: '已复制邀请链接',
    copyBelow: '复制下方链接发给朋友', pipFail: '无法打开小窗。',
    switchTo: 'EN', switchLabel: 'Switch to English',
  },
  en: {
    title: 'Focus Together', myRooms: 'My rooms', newRoom: 'New room', enter: 'Open', remove: 'Remove',
    removeConfirm: name => 'Remove "' + name + '" from your list? It won\'t affect the other person.',
    nobody: 'Nobody here', someone: 'Someone\'s here', roomName: 'Room name', roomN: n => 'Room ' + n,
    pip: 'Mini window', invite: 'Copy invite link', roomAria: 'Two-person room', reactMenu: 'Say hi to your friend',
    wave: 'Wave', heart: 'Send a heart', you: 'You', friend: 'Friend', myName: 'Your name',
    youNamed: name => name + ' (you)', namedHere: name => name + ' is here',
    idle: 'Around', focus: 'Focusing', break: 'On a break', phone: 'Stepped away', offline: 'Offline',
    timerAria: 'Focus timer', remaining: 'Time left', start: 'Start focus', stop: 'End focus',
    together: '🔗 Focusing together', pipNote: 'Showing in the mini window', pipBack: 'Bring back',
    join: 'Join their timer', hint: 'Keep this page open while you focus', linkLabel: 'Invite link',
    full: 'This room is full. You can still focus on your own.', otherTab: 'This room is open in another tab.',
    busy: 'The server is busy. Please try again later.', copied: 'Invite link copied',
    copyBelow: 'Copy the link below and send it to your friend', pipFail: 'Couldn\'t open the mini window.',
    switchTo: '中文', switchLabel: '切换到中文',
  },
};
const langKey = 'body-doubling:lang';
let lang;
try { lang = localStorage.getItem(langKey); } catch {}
if (!(lang in strings)) lang = /^zh\b/i.test(navigator.language ?? '') ? 'zh' : 'en';
const t = (key, ...args) => {
  const value = strings[lang][key];
  return typeof value === 'function' ? value(...args) : value;
};
const langListeners = [];
const myNameKey = 'body-doubling:name';
const cleanName = value => Array.from(
  new Intl.Segmenter().segment(String(value ?? '').replace(/\p{Cc}/gu, '').trim()),
  part => part.segment).slice(0, 20).join('').trim();
let myName = '';
try { myName = cleanName(localStorage.getItem(myNameKey)); } catch {}

// Fill text marked with data-i18n / data-i18n-label in a document.
function applyStatic(doc = document) {
  doc.documentElement.lang = lang === 'zh' ? 'zh-Hans' : 'en';
  for (const el of doc.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of doc.querySelectorAll('[data-i18n-label]')) el.setAttribute('aria-label', t(el.dataset.i18nLabel));
  for (const el of doc.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of doc.querySelectorAll('.lang-toggle')) {
    el.textContent = t('switchTo');
    el.setAttribute('aria-label', t('switchLabel'));
  }
}

function setLang(next) {
  lang = next;
  try { localStorage.setItem(langKey, lang); } catch {}
  written = new WeakMap();
  applyStatic();
  for (const listener of langListeners) listener();
}

document.addEventListener('click', event => {
  if (event.target.closest?.('.lang-toggle')) setLang(lang === 'zh' ? 'en' : 'zh');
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

const duration = 25 * 60_000;
const breakLength = 5 * 60_000;

function stateFor(deadline, now) {
  if (!deadline) return 'idle';
  if (deadline > now) return 'focus';
  return now - deadline < breakLength ? 'break' : 'idle';
}

// Remember what we last wrote instead of reading the DOM back: browser
// translation replaces the text, and rewriting it makes labels flicker.
let written = new WeakMap();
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
        saveRooms(rooms);
        draw();
      });
      item.append(info, enter, remove);
      return item;
    }));
  };
  draw();
  document.getElementById('list-new-room').addEventListener('click', goToNewRoom);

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
        const state = stateFor(other.end, now);
        if (other.away && state === 'focus') text = t('phone');
        else text = (other.name ? t('namedHere', other.name) : t('someone')) + ' · ' + t(state);
        if (state === 'focus') remaining = clock(other.end - now);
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
  const myNameInput = document.getElementById('my-name');
  myNameInput.value = myName;
  myNameInput.addEventListener('change', () => {
    myName = cleanName(myNameInput.value);
    myNameInput.value = myName;
    try { localStorage.setItem(myNameKey, myName); } catch {}
    publish();
    render();
  });
  myNameInput.addEventListener('keydown', event => { if (event.key === 'Enter') myNameInput.blur(); });
  nameInput.addEventListener('keydown', event => { if (event.key === 'Enter') nameInput.blur(); });
  document.getElementById('my-rooms').addEventListener('click', () => { location.href = '/?list'; });
}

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


// Cached up front: these nodes move into the floating window and back.
const seats = [0, 1].map(index => ({
  seat: document.querySelector('.seat-' + index),
  scene: byId('seat' + index + '-scene'),
  name: byId('seat' + index + '-name'),
  status: byId('seat' + index + '-status'),
  left: byId('seat' + index + '-left'),
}));

function updateSeat(index, name, state, online = true, remaining = '') {
  const { scene, name: nameEl, status, left } = seats[index];
  scene.dataset.state = state;
  setText(nameEl, name);
  setText(status, online ? t(state) : t('offline'));
  const shown = online ? remaining : '';
  left.hidden = !shown;
  setText(left, shown);
}

function render() {
  const now = Date.now();
  const state = stateFor(end, now);
  const display = clock(state === 'focus' ? end - now : duration);
  setText(timer, display);
  setText(start, state === 'focus' ? t('stop') : t('start'));
  updateSeat(seat, myName ? t('youNamed', myName) : t('you'), state);
  hint.hidden = !(isPhone && state === 'focus');
  syncWakeLock(state === 'focus');
  const friendState = friendStateAt(now);
  const friendHere = Boolean(friend) && (friend.online || friendState === 'phone');
  const friendLeft = friendState === 'focus' ? clock(friend.end - now) : '';
  updateSeat(1 - seat, cleanName(friend?.name) || t('friend'), friendState, friendHere, friendLeft);
  const canJoin = friendHere && friendState === 'focus' && state !== 'focus' && friend.end - now > 1000;
  join.hidden = !canJoin;
  if (canJoin) setText(byId('join-left'), friendLeft);
  together.hidden = !(state === 'focus' && friendHere && friendState !== 'idle'
    && friend.end > now && Math.abs(friend.end - end) < 1000);
  updateWavable(friendHere && friend.online);
}

const reactTimers = { wave: [0, 0], heart: [0, 0] };
let lastReact = 0;
const menu = byId('react-menu');
let menuSeat = -1;

function playReaction(index, kind) {
  const scene = seats[index].scene;
  const key = kind === 'heart' ? 'heart' : 'wave';
  delete scene.dataset[key];
  void scene.offsetWidth; // restart the animation if it is already playing
  scene.dataset[key] = '';
  clearTimeout(reactTimers[key][index]);
  reactTimers[key][index] = setTimeout(() => { delete scene.dataset[key]; }, 2000);
}

function updateWavable(canWave) {
  seats.forEach(({ seat: el }, index) => {
    const on = canWave && index === 1 - seat;
    if (el.classList.contains('wavable') === on) return;
    el.classList.toggle('wavable', on);
    if (on) {
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-haspopup', 'menu');
      el.setAttribute('data-i18n-label', 'reactMenu');
      el.setAttribute('aria-label', t('reactMenu'));
    } else {
      if (menuSeat === index) closeMenu(false);
      el.removeAttribute('tabindex');
      el.removeAttribute('role');
      el.removeAttribute('aria-haspopup');
      el.removeAttribute('aria-label');
      el.removeAttribute('data-i18n-label');
    }
  });
}

function onOutside(event) {
  // Taps on the seat itself are handled by its click toggle.
  if (!seats[menuSeat]?.seat.contains(event.target)) closeMenu(false);
}

function openMenu(index) {
  if (!seats[index].seat.classList.contains('wavable')) return;
  seats[index].seat.append(menu);
  menu.hidden = false;
  menuSeat = index;
  seats[index].seat.setAttribute('aria-expanded', 'true');
  menu.ownerDocument.addEventListener('pointerdown', onOutside, true);
  menu.querySelector('button').focus();
}

function closeMenu(refocus) {
  if (menuSeat < 0) return;
  const el = seats[menuSeat].seat;
  menu.ownerDocument.removeEventListener('pointerdown', onOutside, true);
  menu.hidden = true;
  el.removeAttribute('aria-expanded');
  menuSeat = -1;
  if (refocus) el.focus();
}

function react(kind) {
  const index = menuSeat;
  closeMenu(true);
  if (index < 0 || !seats[index].seat.classList.contains('wavable')) return;
  const now = Date.now();
  if (now - lastReact < 3000 || ws?.readyState !== WebSocket.OPEN) return;
  lastReact = now;
  ws.send(JSON.stringify({ react: kind }));
  playReaction(seat, kind);
}

menu.addEventListener('click', event => {
  event.stopPropagation();
  const kind = event.target.closest('button')?.dataset.kind;
  if (kind) react(kind);
});
menu.addEventListener('keydown', event => {
  event.stopPropagation();
  const items = [...menu.querySelectorAll('button')];
  const at = items.indexOf(event.target);
  if (event.key === 'Escape') closeMenu(true);
  else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    event.preventDefault();
    items[(at + (event.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length].focus();
  }
});

seats.forEach(({ seat: el }, index) => {
  el.addEventListener('click', () => {
    if (menuSeat === index) closeMenu(false);
    else openMenu(index);
  });
  el.addEventListener('keydown', event => {
    if (event.target !== el || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    openMenu(index);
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
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ end, away: isAway(), name: myName }));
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
    } else if (message.type === 'react') {
      playReaction(1 - seat, message.kind);
    }
  });
  ws.addEventListener('close', event => {
    friend = null;
    render();
    const messages = { 4003: 'full', 4004: 'otherTab', 4005: 'busy' };
    if (messages[event.code]) {
      showNotice(messages[event.code]);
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
    showNotice('copied');
    link.hidden = true;
  } catch {
    showNotice('copyBelow');
    link.value = location.href;
    link.hidden = false;
    link.select();
  }
});

byId('new-room').addEventListener('click', goToNewRoom);

function showNotice(key) {
  notice.dataset.i18n = key;
  notice.textContent = t(key);
}

const stage = byId('stage');
const stageHome = stage.parentNode;
const stageNext = stage.nextSibling;
const pipButton = byId('pip');
const pipNote = byId('pip-note');
let pipWindow = null;

function restoreStage() {
  closeMenu(false);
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
  win.document.title = t('title');
  win.document.body.className = 'mini';
  closeMenu(false);
  win.document.body.append(stage);
  pipWindow = win;
  applyStatic(win.document);
  pipNote.hidden = false;
  pipButton.hidden = true;
  win.addEventListener('pagehide', restoreStage);
}

if ('documentPictureInPicture' in window && !isPhone) {
  pipButton.hidden = false;
  pipButton.addEventListener('click', () => openPip().catch(() => {
    showNotice('pipFail');
  }));
  byId('pip-back').addEventListener('click', () => pipWindow?.close());
}

document.addEventListener('visibilitychange', () => {
  publish();
  render();
});
document.title = t('title');
langListeners.push(() => {
  document.title = t('title');
  if (pipWindow) {
    pipWindow.document.title = t('title');
    applyStatic(pipWindow.document);
  }
  render();
});
render();
setInterval(render, 250);
connect();
