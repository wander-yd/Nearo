import { createRoom, modes, seats as seatDefaults } from '/room/room.js';
import { cleanLook, cleanSaved, extras, hairColours, hairs, presets, shirts, tops } from '/looks.js';

const strings = {
  zh: {
    title: 'Nearo', myRooms: '我的房间', enter: '进入', remove: '移除',
    removeConfirm: name => '从你的列表中移除「' + name + '」？对方不受影响。',
    nobody: '没人在', someone: '有人在线', roomName: '房间名字', roomN: n => '房间 ' + n,
    pip: '小窗', invite: '复制我的链接', roomAria: '双人房间', reactMenu: '和朋友互动',
    wave: '挥手', heart: '送爱心', drink: '喝口水', you: '你', friend: '朋友', myName: '你的名字',
    youNamed: name => name + '（你）', namedHere: name => name + ' 在线',
    statusAria: '你在做什么', statusHere: '在这里', statusRest: '休息', statusEat: '吃东西', statusCook: '煮饭', statusPhone: '玩手机', statusLaptop: '用电脑',
    minutes: n => n + ' 分钟', hours: (h, m) => h + ' 小时' + (m ? ' ' + m + ' 分钟' : ''),
    focus: '专注中', break: '休息中', phone: '离开了页面',
    youTag: '（你）', startEarly: '提早开始专注',
    pet: '小猫', petIdle: '陪着你', petFocus: '在你旁边睡觉', petBreak: '陪你玩', friendOffline: name => name + ' 离线',
    timerAria: '专注计时器', remaining: '剩余时间', start: '开始专注', stop: '结束专注',
    together: '🔗 一起专注中', pipNote: '正在小窗中显示', pipBack: '收回',
    join: '加入朋友的番茄钟', hint: '专注时保持这个页面开着', linkLabel: '你的链接',
    full: '房间已满，你仍可单人专注。', otherTab: '房间已在另一个标签页或设备打开。',
    linkDevice: '连接其他设备', pairTitle: '在另一台设备上扫描',
    pairHint: '用另一台设备的相机扫描二维码，或在那台设备打开本网站的 /pair 页面，输入下面的配对码。',
    pairExpires: time => time + ' 后过期', pairExpired: '配对码已过期。', pairAgain: '重新产生', pairDone: '完成',
    claimTitle: '连接到你的账号', claimHint: '输入另一台设备上显示的 8 位配对码。', claimSubmit: '连接',
    claimFail: '配对码不正确或已过期。', claimBusy: '尝试次数太多，请 10 分钟后再试。',
    linking: '正在连接…', accountError: '暂时连不上服务器，请稍后再试。',
    busy: '服务器忙，请稍后再试。', copied: '已复制你的链接',
    copyMyLink: '复制我的链接', ownTitle: '这是你的链接',
    updateLater: '有新版本，专注结束后会自动更新。',
    welcomeTitle: '欢迎来到 Nearo', solo: '先自己专注',
    welcomeHint: '把你的链接发给朋友，朋友打开后你们就会在同一个房间。也可以先自己专注。',
    myLook: '我的形象', lookAria: '选择你的形象', lookDone: '完成',
    lookSlot: '形象', slot0: '本人', slot1: 'Wander',
    lookKept: '原来的', keptN: n => '这部设备 ' + n, keptRemove: '不用留了', keptConfirm: '不再保留这部设备原来的形象？删除后找不回来。',
    keptTold: '这部设备原来的形象还留着，在「我的形象」里可以换回来。',
    lookPreset: '现成造型', black: '黑猫', white: '白猫', wander: 'Wander',
    lookHair: '发型', buzz: '寸头', short: '短发', long: '长发', messy: '蓬松',
    lookHairColour: '发色', hair0: '黑色头发', hair1: '深棕色头发', hair2: '棕色头发', hair3: '灰棕色头发', hair4: '金色头发', hair5: '紫色头发',
    lookTop: '衣服', hoodie: '连帽衫', jacket: '外套',
    lookShirt: '颜色', shirt0: '绿色衣服', shirt1: '紫色衣服', shirt2: '蓝色衣服', shirt3: '橘色衣服', shirt4: '黑色衣服', shirt5: '白色衣服', shirt6: '炭灰色衣服',
    lookHood: '帽子', hoodUp: '戴上', hoodDown: '放下',
    lookExtras: '配件', ears: '猫耳', headphones: '耳机', ribbons: '飘带', charm: '小猫吊饰',
    view: '画面', viewAria: '画面设置', turnAria: '怎么转', turnLeft: '向左转', turnRight: '向右转', near: '近看',
    turnStep: '一格一格转', turnSmooth: '顺滑地转', turnFour: '四个方向',
    saving: '省电模式', savingHint: '省电模式：房间平时静止，有变化才更新。',
    ownHint: '把这个链接发给朋友。朋友打开后，你们会进入只属于你们俩的房间，以后每次都是同一个。',
    opening: '正在打开房间…',
    copyBelow: '复制下方链接发给朋友', pipFail: '无法打开小窗。',
    switchTo: 'EN', switchLabel: 'Switch to English',
  },
  en: {
    title: 'Nearo', myRooms: 'My rooms', enter: 'Open', remove: 'Remove',
    removeConfirm: name => 'Remove "' + name + '" from your list? It won\'t affect the other person.',
    nobody: 'Nobody here', someone: 'Someone\'s here', roomName: 'Room name', roomN: n => 'Room ' + n,
    pip: 'Mini window', invite: 'Copy my link', roomAria: 'Two-person room', reactMenu: 'Say hi to your friend',
    wave: 'Wave', heart: 'Send a heart', drink: 'Take a sip', you: 'You', friend: 'Friend', myName: 'Your name',
    youNamed: name => name + ' (you)', namedHere: name => name + ' is here',
    statusAria: 'What you are doing', statusHere: 'Here', statusRest: 'Resting', statusEat: 'Eating', statusCook: 'Cooking', statusPhone: 'On the phone', statusLaptop: 'On the laptop',
    minutes: n => n + ' min', hours: (h, m) => h + ' h' + (m ? ' ' + m + ' min' : ''),
    focus: 'Focusing', break: 'On a break', phone: 'Stepped away',
    youTag: '(you)', startEarly: 'Start focus now',
    pet: 'Kitty', petIdle: 'Keeping you company', petFocus: 'Napping beside you', petBreak: 'Playing with you', friendOffline: name => name + ' is offline',
    timerAria: 'Focus timer', remaining: 'Time left', start: 'Start focus', stop: 'End focus',
    together: '🔗 Focusing together', pipNote: 'Showing in the mini window', pipBack: 'Bring back',
    join: 'Join their timer', hint: 'Keep this page open while you focus', linkLabel: 'Your link',
    full: 'This room is full. You can still focus on your own.', otherTab: 'This room is open in another tab or device.',
    linkDevice: 'Link another device', pairTitle: 'Scan on your other device',
    pairHint: 'Scan the QR code with your other device\'s camera, or open /pair on this site there and enter the code below.',
    pairExpires: time => 'Expires in ' + time, pairExpired: 'This code has expired.', pairAgain: 'New code', pairDone: 'Done',
    claimTitle: 'Link to your account', claimHint: 'Enter the 8-digit code shown on your other device.', claimSubmit: 'Link',
    claimFail: 'That code is wrong or has expired.', claimBusy: 'Too many tries. Please wait 10 minutes.',
    linking: 'Linking…', accountError: 'Can\'t reach the server right now. Please try again later.',
    busy: 'The server is busy. Please try again later.', copied: 'Your link is copied',
    copyMyLink: 'Copy my link', ownTitle: 'This is your link',
    updateLater: 'A new version is ready. It will load when your focus ends.',
    welcomeTitle: 'Welcome to Nearo', solo: 'Focus on my own first',
    welcomeHint: 'Send your link to a friend. When they open it, you two share a room. You can also start focusing on your own.',
    myLook: 'My look', lookAria: 'Choose your look', lookDone: 'Done',
    lookSlot: 'Look', slot0: 'Me', slot1: 'Wander',
    lookKept: 'Earlier', keptN: n => 'This device ' + n, keptRemove: 'Don\'t keep', keptConfirm: 'Stop keeping this device\'s earlier looks? This can\'t be undone.',
    keptTold: 'This device\'s earlier look is kept. Find it under My look.',
    lookPreset: 'Start from', black: 'Black cat', white: 'White cat', wander: 'Wander',
    lookHair: 'Hair', buzz: 'Buzz cut', short: 'Short', long: 'Long', messy: 'Messy',
    lookHairColour: 'Hair colour', hair0: 'Black hair', hair1: 'Dark brown hair', hair2: 'Brown hair', hair3: 'Grey-brown hair', hair4: 'Blond hair', hair5: 'Purple hair',
    lookTop: 'Clothes', hoodie: 'Hoodie', jacket: 'Jacket',
    lookShirt: 'Colour', shirt0: 'Green shirt', shirt1: 'Purple shirt', shirt2: 'Blue shirt', shirt3: 'Orange shirt', shirt4: 'Black shirt', shirt5: 'White shirt', shirt6: 'Charcoal shirt',
    lookHood: 'Hood', hoodUp: 'Up', hoodDown: 'Down',
    lookExtras: 'Extras', ears: 'Cat ears', headphones: 'Headphones', ribbons: 'Ribbons', charm: 'Cat charm',
    view: 'View', viewAria: 'View settings', turnAria: 'How the room turns', turnLeft: 'Turn left', turnRight: 'Turn right', near: 'Closer',
    turnStep: 'Step by step', turnSmooth: 'Smooth', turnFour: 'Four directions',
    saving: 'Save power', savingHint: 'Save power: the room stays still and updates only when something changes.',
    ownHint: 'Send this link to a friend. When they open it, you two get a room of your own, and it is the same room every time.',
    opening: 'Opening the room…',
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
  try { localStorage.setItem(roomStoreKey(path), JSON.stringify({ id, end: saved?.end ?? 0 })); } catch {}
  return id;
}

function setRoomIdentity(path, id) {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(roomStoreKey(path))); } catch {}
  if (saved?.id === id) return;
  try { localStorage.setItem(roomStoreKey(path), JSON.stringify({ id, end: saved?.end ?? 0 })); } catch {}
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
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && token) headers.Authorization = 'Bearer ' + token;
  if (method === 'PUT' || method === 'DELETE') headers['X-Save'] = pageId + '.' + ++saveNumber;
  return fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
    // Saves to the account must survive the page closing right after a change.
    keepalive: method !== 'GET',
  });
}

function setToken(next) {
  token = next;
  try {
    if (next) localStorage.setItem(tokenKey, next);
    else localStorage.removeItem(tokenKey);
  } catch {}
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

// Your two looks live in this browser and, with an account, on it too.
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
  for (const look of [cleanLook(saved), saved.other]) {
    if (look && ![...Object.values(presets), ...looks].some(known => sameLook(known, look))) looks.push(look);
  }
  saveKeptLooks({ told: false, looks });
}
function forgetSyncedLooks() {
  const saved = storedLook(), kept = keptLooks();
  saveKeptLooks({ ...kept, looks: kept.looks.filter(look => !sameLook(look, saved) && !sameLook(look, saved?.other)) });
}

function pushLook(look) {
  if (token && look) quietly(api('/api/me/look', { method: 'PUT', body: look }));
}

function pushName(name) {
  if (token) quietly(api('/api/me/name', { method: 'PUT', body: { name } }));
}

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
  const remoteName = cleanName(data.name);
  if (remoteName) {
    myName = remoteName;
    try { localStorage.setItem(myNameKey, myName); } catch {}
  } else if (myName) {
    pushName(myName);
  }
  return true;
}

let accountsOn = false;
const configReady = fetch('/api/config', { signal: AbortSignal.timeout(4000) })
  .then(response => response.json()).then(config => { accountsOn = Boolean(config.accounts); })
  .catch(() => {});

// Gives this browser an account of its own, with everything it has so far. Two
// tabs opened together must not make one each, so they take turns.
async function ensureAccount() {
  await configReady;
  if (token || !accountsOn) return;
  const create = async () => {
    try { token = localStorage.getItem(tokenKey); } catch {}
    if (token) return;
    const everything = () => ({ name: myName, rooms: loadRooms().map(roomPayload), self: selfId(), look: storedLook() });
    const sent = everything();
    const response = await api('/api/account', { method: 'POST', body: sent, auth: false });
    if (!response.ok) throw new Error(response.status);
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
  for (const id of ['room-view', 'rooms-view', 'pair-view', 'link-view']) document.getElementById(id).hidden = id !== view;
}

// /pair#12345678 on the new device.
async function showPairClaim() {
  showOnly('pair-view');
  document.title = t('claimTitle') + ' · ' + t('title');
  const input = document.getElementById('pair-input');
  const status = document.getElementById('pair-status');
  const submit = document.getElementById('pair-submit');
  const claim = async () => {
    const code = input.value.replace(/\D/g, '');
    if (code.length !== 8) { status.textContent = t('claimFail'); return; }
    submit.disabled = true;
    status.textContent = t('linking');
    try {
      const rooms = loadRooms().map(roomPayload), before = storedLook();
      const response = await api('/api/pair/claim', { method: 'POST', body: { code, rooms, self: selfId() } });
      if (response.ok) {
        // Kept first: the account's look replaces this device's as soon as it syncs.
        if (before) keepLooks(before);
        setToken((await response.json()).token);
        if (await syncAccount()) forgetSyncedLooks();
        location.replace('/?list');
        return;
      }
      status.textContent = t(response.status === 429 ? 'claimBusy' : response.status === 404 || response.status === 400 ? 'claimFail' : 'accountError');
    } catch {
      status.textContent = t('accountError');
    }
    submit.disabled = false;
  };
  document.getElementById('pair-form').addEventListener('submit', event => {
    event.preventDefault();
    claim();
  });
  const fromLink = location.hash.slice(1).replace(/\D/g, '');
  history.replaceState(null, '', '/pair');
  if (fromLink.length === 8) {
    input.value = fromLink.slice(0, 4) + ' ' + fromLink.slice(4);
    claim();
  }
}

// The "link another device" panel on the room list.
function setupLinkDevice() {
  const button = document.getElementById('link-device');
  const panel = document.getElementById('pair-panel');
  const qr = document.getElementById('pair-qr');
  const codeEl = document.getElementById('pair-code');
  const expiry = document.getElementById('pair-expiry');
  const again = document.getElementById('pair-again');
  const message = document.getElementById('pair-message');
  let expires = 0;
  let timer = 0;
  configReady.then(() => { button.hidden = !accountsOn; });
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
  button.addEventListener('click', open);
  again.addEventListener('click', open);
  document.getElementById('pair-done').addEventListener('click', () => {
    clearInterval(timer);
    panel.hidden = true;
    location.reload();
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
  if (!document.getElementById('pair-view').hidden && pairInput.value.trim()) return; // typing a pair code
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

if (location.pathname === '/pair') {
  await showPairClaim();
  await new Promise(() => {});
}
await syncAccount();

const duration = 25 * 60_000;
const breakLength = 5 * 60_000;

function stateFor(deadline, now) {
  if (!deadline) return 'idle';
  if (deadline > now) return 'focus';
  return now - deadline < breakLength ? 'break' : 'idle';
}

// ---- Statuses: what someone is doing while no timer runs.
const statusLabels = { here: 'statusHere', rest: 'statusRest', eat: 'statusEat', cook: 'statusCook', phone: 'statusPhone', laptop: 'statusLaptop' };
const cleanStatus = value => (Object.hasOwn(statusLabels, value ?? '') ? value : 'here');

function elapsed(ms) {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return '';
  return minutes < 60 ? t('minutes', minutes) : t('hours', Math.floor(minutes / 60), minutes % 60);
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

// Someone's personal link: go to the room for the two of us, or explain our own link.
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
    else showOwnLink(say);
  } catch {
    say('accountError');
  }
  await new Promise(() => {});
}

// Your own link, with a copy button. The first visit shows it as a welcome,
// with a way to start a room alone.
function showOwnLink(say, welcome = false) {
  document.title = t(welcome ? 'welcomeTitle' : 'ownTitle') + ' · ' + t('title');
  document.getElementById('own-link').hidden = false;
  if (welcome) {
    const heading = document.querySelector('#own-link h2');
    heading.dataset.i18n = 'welcomeTitle';
    heading.textContent = t('welcomeTitle');
    const hint = document.querySelector('#own-link .muted');
    hint.dataset.i18n = 'welcomeHint';
    hint.textContent = t('welcomeHint');
    const solo = document.getElementById('solo');
    solo.hidden = false;
    solo.addEventListener('click', goToNewRoom);
  }
  const message = document.getElementById('link-message');
  delete message.dataset.i18n;
  message.textContent = '';
  const input = document.getElementById('own-link-input');
  myLink().then(url => { input.value = url; input.hidden = false; }).catch(() => say('accountError'));
  document.getElementById('own-link-copy').addEventListener('click', () => copyMyLink(say, input));
}

if (location.pathname === '/') {
  const rooms = loadRooms().sort((a, b) => b.last - a.last);
  saveRooms(rooms);
  const wantList = new URLSearchParams(location.search).has('list');
  if (!rooms.length && !wantList) {
    showOnly('link-view');
    const message = document.getElementById('link-message');
    showOwnLink(key => { message.dataset.i18n = key; message.textContent = t(key); }, true);
    await new Promise(() => {});
  }
  else if (rooms.length === 1 && !wantList) location.replace(rooms[0].path);
  else showRoomList(rooms);
  await new Promise(() => {});
}

function showRoomList(rooms) {
  showOnly('rooms-view');
  setupLinkDevice();
  if (rooms.length) ensureAccount().catch(() => {});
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
        const state = stateFor(other.end, now);
        if (other.away && state === 'focus') text = t('phone');
        else {
          text = other.name ? t('namedHere', other.name) : t('someone');
          const status = cleanStatus(other.status);
          if (state !== 'idle') text += ' · ' + t(state);
          else if (status !== 'here') text += ' · ' + t(statusLabels[status]);
        }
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

// A room keeps the name it was given automatically ("Room 3") until someone
// renames it by hand; while it is automatic it follows the friend's name.
// Rooms saved before the auto flag count as automatic if they look like "Room N".
const isAutoName = room => room.auto ?? /^(房间|Room) \d+$/.test(room.name);
let nameFromFriend = () => {};
let lastFriendName = () => '';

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
  lastFriendName = () => room.friend
    || (isAutoName(room) && !/^(房间|Room) \d+$/.test(room.name) ? room.name : '');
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
  document.getElementById('my-rooms').addEventListener('click', () => { location.href = '/?list'; });
}

const isPhone = matchMedia('(pointer: coarse)').matches;
const byId = id => document.getElementById(id);
const timer = byId('timer');
const phase = byId('phase'); // kept: byId cannot find it while the stage is in the mini window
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


// ---- How the room looks and turns on this device.
const viewKey = 'body-doubling:view';
const viewSettings = { mode: 'step', near: false, saving: false };
try {
  const kept = JSON.parse(localStorage.getItem(viewKey));
  if (modes.includes(kept?.mode)) viewSettings.mode = kept.mode;
  for (const key of ['near', 'saving']) if (typeof kept?.[key] === 'boolean') viewSettings[key] = kept[key];
} catch {}
let clockOff = 0; // how far the server's clock is ahead of this device's
const room = createRoom(byId('scene'), viewSettings, { name: location.pathname, clock: () => Date.now() + clockOff });
function showViewSettings() {
  for (const button of document.querySelectorAll('[data-turn]')) button.setAttribute('aria-pressed', String(button.dataset.turn === viewSettings.mode));
  byId('saving').setAttribute('aria-pressed', String(viewSettings.saving));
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
byId('saving').addEventListener('click', () => changeView({ saving: !viewSettings.saving }));
byId('view-panel').addEventListener('click', event => {
  const mode = event.target.closest('[data-turn]')?.dataset.turn;
  if (mode) changeView({ mode });
});
byId('view').addEventListener('click', () => {
  const panel = byId('view-panel');
  panel.hidden = !panel.hidden;
  byId('view').setAttribute('aria-expanded', String(!panel.hidden));
});
showViewSettings();

const bubbleFor = { focus: '📖', break: '☕', phone: '📱', away: '🚶' };
const statusBubbles = { here: '🙂', rest: '🛋️', eat: '🍜', cook: '🍲', phone: '📱', laptop: '💻' };

// Cached up front: these nodes move into the floating window and back.
const seats = [0, 1].map(index => ({
  seat: document.querySelector('.seat-' + index),
  scene: byId('seat' + index + '-scene'),
  name: byId('seat' + index + '-name'),
  status: byId('seat' + index + '-status'),
  left: byId('seat' + index + '-left'),
  bubble: byId('seat' + index + '-scene').querySelector('.bubble-emoji'),
  sub: byId('seat' + index + '-sub'),
  who: document.querySelector('.seat-' + index + ' .who'),
}));
const myNameLabel = document.querySelector('.my-name');

// Your name is edited in place in your own caption, whichever seat that is.
function placeMyName() {
  const { who, name } = seats[seat];
  if (myNameLabel.parentNode !== who) who.append(myNameLabel);
  name.hidden = true;
  seats[1 - seat].name.hidden = false;
}

function timeOfDay(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 7 && hour < 17) return 'day';
  if (hour >= 17 && hour < 19) return 'evening';
  return 'night';
}

// What each person is seen doing. A status shows only while no timer runs.
const poses = { here: 'sit', rest: 'rest', eat: 'eat', cook: 'cook', phone: 'phone', laptop: 'laptop' };
const shown = [null, null]; // per seat, for the room

const drinksUntil = [0, 0]; // while someone takes a sip, it shows instead of their status

function updateScene(lampOn) {
  const time = timeOfDay();
  room.show({ time, lampOn: lampOn || time !== 'day', seats: shown });
}

// status matters only while idle: a running timer or break shows instead.
function updateSeat(index, name, state, status, time = '') {
  const { scene, name: nameEl, status: statusEl, left, bubble } = seats[index];
  const idle = state === 'idle';
  const pose = idle && status === 'phone' ? 'phone' : state;
  if (scene.dataset.state !== pose) scene.dataset.state = pose;
  shown[index] = { pose: idle ? poses[status] : state === 'focus' ? 'focus' : state === 'phone' ? 'phone' : state === 'break' ? 'stretch' : 'sit', free: idle && status === 'here' };
  setText(bubble, Date.now() < drinksUntil[index] ? '🥤' : idle ? statusBubbles[status] : bubbleFor[state]);
  setText(nameEl, name);
  setText(statusEl, t(idle ? statusLabels[status] : state));
  seats[index].sub.hidden = true;
  seats[index].seat.classList.remove('is-pet');
  left.hidden = !time;
  setText(left, time);
}

// While the friend is away, a cat sits in their chair and follows your state.
// The friend's name, if known, stays in the status so you know who is away.
function updatePet(index, state, friendName) {
  const { scene, name, status, left, sub, seat: card } = seats[index];
  if (scene.dataset.pet !== state) scene.dataset.pet = state;
  shown[index] = { cat: true, asleep: state === 'focus' };
  card.classList.add('is-pet');
  setText(name, t('pet'));
  setText(status, t({ idle: 'petIdle', focus: 'petFocus', break: 'petBreak' }[state]));
  sub.hidden = !friendName;
  if (friendName) setText(sub, t('friendOffline', friendName));
  left.hidden = true;
}

// In the room a new version waits while you focus or use the mini window.
let waitingVersion = null;
onNewVersion = version => { waitingVersion = version; };

function render() {
  const now = Date.now();
  const state = stateFor(end, now);
  if (waitingVersion) {
    if (state !== 'focus' && !pipWindow) return reloadFor(waitingVersion);
    if (notice.dataset.i18n !== 'updateLater') showNotice('updateLater');
  }
  // The clock shows only during a focus and its break; otherwise you are just together.
  timer.hidden = state === 'idle';
  if (state !== 'idle') setText(timer, clock(state === 'focus' ? end - now : end + breakLength - now));
  statusRow.hidden = state === 'focus';
  for (const button of statusButtons) {
    const pressed = String(state === 'idle' && button.dataset.status === myStatus.kind);
    if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
  }
  setText(phase, state === 'idle' ? '' : t(state));
  setText(start, t({ focus: 'stop', break: 'startEarly', idle: 'start' }[state]));
  placeMyName();
  // Only you see how long. Time spent in a focus and its break does not count.
  const since = Math.max(myStatus.since, end ? end + breakLength : 0);
  const myTime = state === 'idle' && myStatus.kind !== 'here' ? elapsed(now - since) : '';
  updateSeat(seat, myName ? t('youNamed', myName) : t('you'), state, myStatus.kind, myTime);
  hint.hidden = !(isPhone && state === 'focus');
  syncWakeLock(state === 'focus');
  const friendState = friendStateAt(now);
  const friendHere = Boolean(friend) && (friend.online || friendState === 'phone');
  const friendLeft = friendState === 'focus' ? clock(friend.end - now) : '';
  if (friendHere) updateSeat(1 - seat, cleanName(friend?.name) || lastFriendName() || t('friend'), friendState, cleanStatus(friend.status), friendLeft);
  else updatePet(1 - seat, state, cleanName(friend?.name) || lastFriendName());
  for (const index of friendHere ? [0, 1] : [seat]) delete seats[index].scene.dataset.pet;
  if (friend) nameFromFriend(cleanName(friend.name));
  applyLook(seat, myLook);
  applyLook(1 - seat, cleanLook(friend?.look));
  const canJoin = friendHere && friendState === 'focus' && state !== 'focus' && friend.end - now > 1000;
  join.hidden = !canJoin;
  if (canJoin) setText(byId('join-left'), friendLeft);
  together.hidden = !(state === 'focus' && friendHere && friendState !== 'idle'
    && friend.end > now && Math.abs(friend.end - end) < 1000);
  updateWavable(friendHere && friend.online);
  updateScene(state === 'focus' || (friendHere && friendState === 'focus'));
}

const reactTimers = { wave: [0, 0], heart: [0, 0] };
let lastReact = 0;
const menu = byId('react-menu');
let menuSeat = -1;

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

function playReaction(index, kind) {
  if (kind === 'drink') {
    drinksUntil[index] = Date.now() + 4000;
    room.drink(index);
    return render();
  }
  const scene = seats[index].scene;
  const key = kind === 'heart' ? 'heart' : 'wave';
  delete scene.dataset[key];
  scene.getBoundingClientRect(); // restart the animation if it is already playing
  scene.dataset[key] = '';
  clearTimeout(reactTimers[key][index]);
  reactTimers[key][index] = setTimeout(() => { delete scene.dataset[key]; }, 2000);
}

function updateWavable(canWave) {
  seats.forEach(({ seat: el }, index) => {
    const on = canWave && index === 1 - seat;
    if (el.classList.contains('wavable') === on) return;
    el.classList.toggle('wavable', on);
    seats[index].scene.classList.toggle('wavable', on);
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
  const spot = seats[menuSeat];
  if (!spot?.seat.contains(event.target) && !spot?.scene.contains(event.target)) closeMenu(false);
}

function openMenu(index) {
  if (!seats[index].seat.classList.contains('wavable')) return;
  seats[index].seat.append(menu);
  menu.hidden = false;
  menuSeat = index;
  seats[index].seat.setAttribute('aria-expanded', 'true');
  menu.ownerDocument.addEventListener('pointerdown', onOutside, true);
  updateCooldown();
  (menu.querySelector('button:not(:disabled)') ?? menu).focus();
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
  if (now - lastReact < reactCooldown || ws?.readyState !== WebSocket.OPEN) return;
  lastReact = now;
  updateCooldown();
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

seats.forEach(({ seat: el, scene }, index) => {
  const toggle = () => {
    if (menuSeat === index) closeMenu(false);
    else openMenu(index);
  };
  el.addEventListener('click', toggle);
  scene.querySelector('.hit').addEventListener('click', toggle);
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
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ end, away: isAway(), name: myName, look: myLook, status: myStatus.kind }));
}

// ---- Your own status. It stays until you change it, also after a reload.
const statusKey = 'body-doubling:status';
const statusRow = byId('status-row');
const statusButtons = [...statusRow.querySelectorAll('button')];
let myStatus = { kind: 'here', since: Date.now() };
try {
  const kept = JSON.parse(localStorage.getItem(statusKey));
  if (Number.isSafeInteger(kept?.since)) myStatus = { kind: cleanStatus(kept.kind), since: Math.min(kept.since, Date.now()) };
} catch {}

// A sip is a moment, not a status: you keep doing what you were doing.
const drink = byId('drink');
drink.addEventListener('click', () => {
  drink.disabled = true;
  setTimeout(() => { drink.disabled = false; }, 4200);
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ react: 'drink' }));
  playReaction(seat, 'drink');
});

statusRow.addEventListener('click', event => {
  const kind = event.target.closest('button')?.dataset.status;
  if (!kind) return;
  const now = Date.now();
  if (stateFor(end, now) === 'break') end = 0; // picking a status ends the break
  else if (kind === myStatus.kind) return;
  myStatus = { kind, since: now };
  try { localStorage.setItem(statusKey, JSON.stringify(myStatus)); } catch {}
  publish();
  render();
});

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

const lookPanel = byId('look-panel');
// One row of choices: the part of the look it changes, its label, and each choice as [value, text or colour].
const lookRows = [
  ['slot', 'lookSlot', [[0, 'slot0'], [1, 'slot1']]],
  ['preset', 'lookPreset', Object.keys(presets).map(name => [name, name])],
  ['hair', 'lookHair', hairs.map(name => [name, name])],
  ['hairColour', 'lookHairColour', hairColours.map(([colour], i) => [i, 'hair' + i, colour])],
  ['top', 'lookTop', tops.map(name => [name, name])],
  ['shirt', 'lookShirt', shirts.map((colour, i) => [i, 'shirt' + i, colour])],
  ['hood', 'lookHood', [[true, 'hoodUp'], [false, 'hoodDown']]],
  ['extras', 'lookExtras', extras.map(name => [name, name])],
];
const lookButtons = lookRows.flatMap(([part, label, choices]) => {
  const row = document.createElement('div'), title = document.createElement('span'), list = document.createElement('div');
  row.className = 'look-row';
  row.setAttribute('role', 'group');
  title.className = 'look-title';
  title.dataset.i18n = label;
  row.dataset.i18nLabel = label;
  list.className = 'look-choices';
  row.append(title, list);
  byId('look-done').before(row);
  return choices.map(([value, text, colour]) => {
    const button = document.createElement('button');
    button.className = colour ? 'swatch' : 'subtle small';
    button.dataset[part] = value;
    if (colour) { button.style.background = colour; button.dataset.i18nLabel = text; } else button.dataset.i18n = text;
    list.append(button);
    return { button, part, value };
  });
});
// Looks this device had before joining the account. Tapping one swaps it with
// the look being worn, so neither is lost.
const keptRow = document.createElement('div');
keptRow.className = 'look-row';
keptRow.id = 'kept-looks';
keptRow.setAttribute('role', 'group');
keptRow.dataset.i18nLabel = 'lookKept';
lookPanel.querySelector('.look-row').after(keptRow); // under the two looks
function showKeptLooks() {
  const { looks } = keptLooks();
  keptRow.hidden = !looks.length;
  const title = Object.assign(document.createElement('span'), { className: 'look-title', textContent: t('lookKept') });
  const list = Object.assign(document.createElement('div'), { className: 'look-choices' });
  list.append(...looks.map((look, i) => {
    const button = Object.assign(document.createElement('button'), { className: 'subtle small', textContent: t('keptN', i + 1) });
    button.dataset.kept = i;
    return button;
  }), Object.assign(document.createElement('button'), { className: 'subtle small', id: 'kept-remove', textContent: t('keptRemove') }));
  keptRow.replaceChildren(title, list);
}
langListeners.push(showKeptLooks);
showKeptLooks();
applyStatic();

const wearing = () => myLook ?? seatDefaults[seat].look;
function showLookChoice() {
  const look = wearing();
  for (const { button, part, value } of lookButtons) {
    if (part === 'preset') continue; // a starting point, not something you wear
    const on = part === 'slot' ? (savedLooks?.slot ?? 0) === value : part === 'extras' ? look.extras.includes(value) : look[part] === value;
    button.setAttribute('aria-pressed', String(on));
    if (value === 'ears') button.disabled = look.hair === 'long' && !look.hood; // hidden behind the hair
  }
}
function dress(open) {
  lookPanel.hidden = !open;
  byId('look').setAttribute('aria-expanded', String(open));
  document.querySelector('.room').classList.toggle('dressing', open);
  room.changeSettings({ dressing: open ? seat : null });
  showLookChoice();
  if (open) byId('scene').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
byId('look').addEventListener('click', () => dress(lookPanel.hidden));
byId('look-done').addEventListener('click', () => { dress(false); byId('look').focus(); });
keptRow.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  const kept = keptLooks();
  if (button.id === 'kept-remove') {
    if (!confirm(t('keptConfirm'))) return;
    saveKeptLooks({ ...kept, looks: [] });
    showKeptLooks();
    return byId('look-done').focus();
  }
  const i = Number(button.dataset.kept), look = kept.looks[i];
  if (!look) return;
  kept.looks[i] = cleanLook(wearing());
  saveKeptLooks(kept);
  wear({ ...look, slot: savedLooks?.slot ?? 0, other: savedLooks?.other ?? null });
});
lookPanel.addEventListener('click', event => {
  const choice = lookButtons.find(({ button }) => button === event.target.closest('button'));
  if (!choice) return;
  const { part, value } = choice, slot = savedLooks?.slot ?? 0, other = savedLooks?.other ?? (slot ? seatDefaults[seat].look : presets.wander);
  const look = wearing();
  let next;
  if (part === 'slot') next = value === slot ? { ...look, slot, other } : { ...other, slot: value, other: look };
  else if (part === 'preset') next = { ...presets[value], slot, other };
  else if (part === 'extras') next = { ...look, extras: extras.filter(name => look.extras.includes(name) !== (name === value)), slot, other };
  else next = { ...look, [part]: value, slot, other };
  wear(next);
});
function wear(next) {
  savedLooks = next;
  myLook = cleanLook(savedLooks);
  try { localStorage.setItem(lookKey, JSON.stringify(savedLooks)); } catch {}
  pushLook(savedLooks);
  publish();
  render();
  showLookChoice();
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
      if (isNewVersion(message.version)) onNewVersion(message.version);
      if (Number.isSafeInteger(message.now)) clockOff = message.now - Date.now();
      if ((message.seat === 0 || message.seat === 1) && message.seat !== seat) {
        seat = message.seat;
        if (!lookPanel.hidden) dress(true);
      }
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

byId('invite').addEventListener('click', () => copyMyLink(showNotice, link));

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
  closeMenu(false);
  dress(false);
  win.document.body.append(stage);
  pipWindow = win;
  room.moved();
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
{
  const kept = keptLooks();
  if (kept.looks.length && !kept.told) {
    showNotice('keptTold');
    saveKeptLooks({ ...kept, told: true });
  }
}
setInterval(render, 250);
connect();
