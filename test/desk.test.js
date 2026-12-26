// The desktop program and a page of the same person at the same time: one seat, one status, one timer.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { WebSocket } from 'ws';
import { buildPage } from '../desktop/build-page.mjs';
import { statuses } from '../public/status.js';
import { launch, newUser, pickStatus, roomPath, roomReady, sleep, startServer, until } from './helpers.js';

let server, browser;
const open = [];
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { for (const ws of open) ws.close(); await browser?.close(); await server?.stop(); });

// A connection that keeps what it hears. wait() resolves with the newest message that fits.
async function enter(path, id, desk = false, phone = false, float = false) {
  const ws = new WebSocket(server.url.replace('http', 'ws') + path + '?id=' + id + (desk ? '&desk=1' : '') + (phone ? '&phone=1' : '') + (float ? '&float=1' : ''));
  open.push(ws);
  const heard = [];
  ws.on('message', bytes => heard.push(JSON.parse(bytes)));
  ws.on('close', code => { ws.code = code; });
  await new Promise(resolve => ws.on('open', resolve));
  return {
    ws, heard,
    say: message => ws.send(JSON.stringify(message)),
    async wait(label, fits) {
      for (let i = 0; i < 60; i++) {
        const found = heard.findLast(fits);
        if (found) return found;
        await sleep(50);
      }
      throw new Error('never heard: ' + label + '\n' + JSON.stringify(heard.at(-1)));
    },
  };
}
const hex32 = () => randomBytes(16).toString('hex');

test('the desktop gets the room from the site, and only when it has another one', async () => {
  const page = await (await fetch(server.url + '/app/room.json')).json(), made = buildPage();
  assert.equal(page.hash, made.hash);
  assert.ok(page.files['/desk.js'] && page.files['/index.html'] && page.files['/room/animals.js'] && page.files['/vendor/three.core.js']);
  assert.equal((await fetch(server.url + '/app/room.json?have=' + page.hash)).status, 204);
  assert.equal((await fetch(server.url + '/app/room.json?have=000000000000')).status, 200);
});

const state = (status, end = 0, more = {}) => ({ end, name: 'A', status, later: true, ...more });

test('the desktop shares the seat with the page, and both hear what the other chose', async () => {
  const path = roomPath(), me = hex32();
  const friend = await enter(path, hex32());
  friend.say(state('here', 0, { name: 'B' }));
  const page = await enter(path, me);
  page.say(state('eat'));
  const desk = await enter(path, me, true);
  const first = await desk.wait('what I do', m => m.me?.known);
  assert.equal(first.me.status, 'eat');
  assert.equal(first.me.page, true);
  assert.equal(first.friend.name, 'B');

  const end = Date.now() + 20 * 60_000;
  desk.say(state('laptop', end));
  const set = await page.wait('the choice from the desktop', m => m.type === 'set');
  assert.deepEqual([set.status, set.end], ['laptop', end]);
  const seen = await friend.wait('one friend', m => m.friend?.status === 'laptop');
  assert.equal(seen.friend.end, end);
  assert.equal(page.ws.code, undefined, 'the page stays connected');

  page.say(state('rest', 0));
  await desk.wait('the choice from the page', m => m.me?.status === 'rest' && m.me.end === 0);

  // Waves reach both, and the sender's other device sees what was sent.
  friend.say({ react: 'wave' });
  for (const mine of [page, desk]) await mine.wait('a wave', m => m.type === 'react' && !m.mine);
  desk.say({ react: 'heart' });
  await friend.wait('a heart', m => m.type === 'react' && m.kind === 'heart');
  await page.wait('my own heart', m => m.kind === 'heart' && m.mine);

  // Closing one of them does not send the person away.
  page.ws.close();
  await desk.wait('the page is gone', m => m.me?.page === false);
  await sleep(100);
  assert.equal(friend.heard.at(-1).friend.online, true);
  desk.ws.close();
  await friend.wait('gone', m => m.type === 'presence' && m.left);
  assert.equal(friend.heard.at(-1).friend, null);
});

test('a page that opens starts with the timer from the desktop, unless something newer was chosen on it', async () => {
  const path = roomPath(), me = hex32(), end = Date.now() + 10 * 60_000;
  const desk = await enter(path, me, true);
  const first = await desk.wait('hello', m => m.me);
  assert.equal(first.me.known, false);
  desk.say(state('laptop', end));
  await desk.wait('kept', m => m.me?.end === end);
  const list = await fetch(server.url + '/api/rooms', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rooms: [{ code: path.slice(3) }] }) });
  assert.match(await list.text(), /"online":true/, 'the room list shows someone who is only on the desktop');
  await sleep(300);

  let page = await enter(path, me);
  page.say(state('here', 0));
  assert.equal((await page.wait('the timer', m => m.type === 'set')).end, end);
  await sleep(100);
  assert.equal(desk.heard.at(-1).me.end, end, 'the old page did not stop the timer');
  page.ws.close();

  page = await enter(path, me);
  page.say(state('cook', 0, { ago: 10 })); // chosen a moment ago, while the page had no connection
  await desk.wait('the newer choice', m => m.me?.status === 'cook' && m.me.end === 0);
  assert.ok(!page.heard.some(m => m.type === 'set'));
});

test('the length of the break and counting up reach the other device, and stay when an older program only picks a status', async () => {
  const path = roomPath(), me = hex32(), minute = 60_000, now = Date.now();
  const page = await enter(path, me), desk = await enter(path, me, true);
  const turn = ({ end, up, rest }) => ({ end, up, rest });
  const up = { end: now + 240 * minute, up: now, rest: 5 * minute }, long = { end: now + 50 * minute, up: 0, rest: 10 * minute };
  page.say({ ...state('here'), ...up, ago: 0 });
  assert.deepEqual(turn((await desk.wait('counting up', m => m.me?.up)).me), up);
  desk.say({ ...state('here'), ...long });
  assert.deepEqual(turn(await page.wait('50 and 10', m => m.type === 'set' && !m.up)), long);
  desk.say(state('eat', long.end));
  assert.deepEqual(turn(await page.wait('eating', m => m.type === 'set' && m.status === 'eat')), long);
});

test('the weather and the time of day are the same on all of someone\'s devices, and the newest choice counts', async () => {
  const path = roomPath(), me = hex32(), now = Date.now(), rain = { weather: 'rain', time: 'night', at: now - 1000 };
  const friend = await enter(path, hex32()), page = await enter(path, me), desk = await enter(path, me, true);
  page.say(state('here'));
  page.say({ air: rain });
  assert.deepEqual((await desk.wait('rain', m => m.air)).air, rain);
  page.say({ air: { weather: 'clear', time: 'auto', at: now - 2000 } });
  page.say({ air: { weather: 'hail', time: 'auto', at: now } });
  page.say({ air: { weather: 'snow', time: 'auto', at: now + 1e9 } });
  const { air } = await desk.wait('snow', m => m.air?.weather === 'snow');
  assert.ok(air.at < now + 60_000, 'not from the future');
  assert.ok(!desk.heard.some(m => ['clear', 'hail'].includes(m.air?.weather)));
  assert.ok(friend.heard.every(m => !m.air), 'the other one has their own');
});

test('the desktop hears which language the page on a computer is in', async () => {
  const path = roomPath(), me = hex32(), friend = await enter(path, hex32()), page = await enter(path, me), desk = await enter(path, me, true);
  page.say(state('here'));
  page.say({ lang: 'en' });
  await desk.wait('English', m => m.me?.lang === 'en');
  page.say({ lang: 'klingon' });
  page.say({ lang: 'toString' });
  page.say({ lang: 'hant' });
  await desk.wait('Chinese', m => m.me?.lang === 'hant');
  assert.ok(desk.heard.every(m => [undefined, 'en', 'hant'].includes(m.me?.lang)));
  assert.ok(!JSON.stringify(friend.heard).includes('"lang"'), 'the other one has their own');
});

test('everything the desktop program writes is there in all three languages', () => {
  const folder = new URL('../desktop/', import.meta.url), read = name => readFileSync(new URL(name, folder), 'utf8');
  const literal = /L"((?:[^"\\]|\\.)*)"/g, chinese = /\p{Script=Han}/u;
  const words = new Map([...read('words.h').matchAll(/\{ L"((?:[^"\\]|\\.)*)", L"((?:[^"\\]|\\.)*)", L"((?:[^"\\]|\\.)*)" \}/g)].map(([, hant, ...others]) => [hant, others]));
  const marks = text => [...text.matchAll(/\{\}|%[.\d]*[sf%]/g)].map(String).join();
  for (const [hant, [hans, en]] of words) {
    assert.ok(hans && en && !chinese.test(en), hant);
    assert.deepEqual([marks(hans), marks(en)], [marks(hant), marks(hant)], hant);
  }
  let found = 0;
  for (const name of readdirSync(folder).filter(name => /\.(h|cpp)$/.test(name) && name !== 'words.h' && !name.startsWith('try-'))) for (const line of read(name).split('\n')) for (const { 1: text, index } of line.matchAll(literal)) {
    if (!chinese.test(text)) continue;
    found++;
    assert.ok(words.has(text), name + ' has no translation: ' + text);
    assert.ok(line.slice(0, index).endsWith('T(') || /^  \{ L"\w+", L"/.test(line), name + ' does not translate: ' + text);
  }
  assert.ok(found > 90, 'found ' + found);
});

test('the page shows the weather chosen on another device', async () => {
  const path = roomPath(), user = await newUser(browser);
  await user.goto(server.url + path);
  await roomReady(user);
  const id = await user.evaluate(path => JSON.parse(localStorage.getItem('body-doubling:' + path)).id, path);
  const desk = await enter(path, id, true);
  desk.say({ air: { weather: 'snow', time: 'day', at: Date.now() } });
  await until(user, 'snow by day', () => document.getElementById('stage').dataset.weather === 'snow' && document.getElementById('stage').dataset.time === 'day');
  assert.deepEqual(user.errors, []);
});

test('a phone that locks during a focus still counts as away', async () => {
  const path = roomPath(), me = hex32();
  const friend = await enter(path, hex32()), desk = await enter(path, me, true), phone = await enter(path, me, false, true);
  phone.say(state('here', Date.now() + 60_000, { ago: 0 }));
  await friend.wait('the focus', m => m.friend?.end > Date.now());
  phone.ws.terminate();
  await friend.wait('away', m => m.friend?.away && m.friend.online);
  desk.ws.close();
});

test('the page in a browser follows the desktop', async () => {
  const path = roomPath(), user = await newUser(browser);
  await user.goto(server.url + path);
  await pickStatus(user, 'eat');
  const id = await user.evaluate(path => JSON.parse(localStorage.getItem('body-doubling:' + path)).id, path);
  const desk = await enter(path, id, true);
  await desk.wait('eating', m => m.me?.status === 'eat');
  desk.say(state('laptop'));
  await until(user, 'the status from the desktop', () => document.getElementById('now-label').textContent === '用电脑');
  desk.say(state('laptop', Date.now() + 25 * 60_000));
  await until(user, 'the timer from the desktop', () => document.getElementById('stage').dataset.state === 'focus');
  await user.reload();
  await until(user, 'the timer after a reload', () => document.getElementById('stage')?.dataset.state === 'focus');
  await user.click('#start');
  await desk.wait('stopped on the page', m => m.me && m.me.end <= Date.now());
  assert.deepEqual(user.errors, []);
});

test('the mini window button calls up the desktop program where it is likely there, and opens its own window otherwise', async () => {
  const path = roomPath(), page = await newUser(browser, { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' });
  await page.goto(server.url + path);
  await roomReady(page);
  const id = await page.evaluate(path => JSON.parse(localStorage.getItem('body-doubling:' + path)).id, path);
  await page.evaluate(() => { window.asked = 0; (window.documentPictureInPicture ??= {}).requestWindow = async () => { asked++; throw new Error('only counting'); }; });
  const press = () => page.evaluate(() => document.getElementById('pip').click()), asked = () => page.evaluate(() => window.asked);
  await press();
  assert.equal(await asked(), 1, 'no desktop program: at once');
  const desk = await enter(path, id, true);
  await desk.wait('the page is there', m => m.me?.page);
  await sleep(200);
  await press();
  await sleep(300);
  assert.equal(await asked(), 1, 'waits for the program');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await sleep(1600);
  assert.equal(await asked(), 1, 'the program answered');
  await press();
  await until(page, 'its own window when nothing answers', () => asked === 2);
  await page.context().close();
});

test('the room floating on a phone stays beside the desktop program, and its owner does not leave when the screen goes off', async () => {
  const path = roomPath(), me = hex32();
  const friend = await enter(path, hex32()), desk = await enter(path, me, true);
  friend.say(state('here', 0, { name: 'B' }));
  let float = await enter(path, me, false, false, true);
  assert.equal((await float.wait('hello', m => m.me)).me.known, false);
  float.say(state('eat'));
  await friend.wait('the status from the phone', m => m.friend?.status === 'eat');
  await desk.wait('it on the desktop', m => m.me?.status === 'eat');
  desk.say(state('laptop'));
  await float.wait('the status from the desktop', m => m.me?.status === 'laptop');
  assert.equal(desk.ws.code, undefined, 'the desktop stays connected');

  desk.ws.close(); float.ws.close();
  await sleep(200);
  assert.equal(friend.heard.at(-1).friend.online, true, 'the screen is off');
  friend.say({ react: 'heart' });
  await sleep(100);
  float = await enter(path, me, false, false, true);
  await float.wait('the heart that was missed', m => m.type === 'react' && m.kind === 'heart');
  float.ws.close(4000);
  await friend.wait('switched off', m => m.type === 'presence' && m.left);
  assert.equal(friend.heard.at(-1).friend, null);
});

test('the switch for the floating room is there only in an app that can do it', async () => {
  const page = await newUser(browser);
  await page.goto(server.url + roomPath());
  await roomReady(page);
  assert.equal(await page.evaluate(() => document.getElementById('floating').hidden), true);
  await page.context().close();

  const inApp = await newUser(browser);
  await inApp.addInitScript(() => { // as the Android app does it
    localStorage.setItem('body-doubling:token', 'a-token');
    window.said = [];
    window.nearoFloat = { postMessage(text) { said.push(text); setTimeout(() => this.onmessage({ data: text.startsWith('on') ? 'on' : 'off' })); } };
  });
  await inApp.goto(server.url + roomPath());
  await inApp.waitForFunction(() => !document.getElementById('floating').hidden);
  const pressed = () => inApp.evaluate(() => document.getElementById('floating').getAttribute('aria-pressed') + ' ' + document.getElementById('floating-value').textContent);
  assert.equal(await pressed(), 'false 关');
  for (const now of ['true 开', 'false 关']) {
    await inApp.evaluate(() => document.getElementById('floating').click());
    await until(inApp, now, now => document.getElementById('floating').getAttribute('aria-pressed') + ' ' + document.getElementById('floating-value').textContent === now, now);
  }
  await inApp.evaluate(() => document.querySelector('[data-lang=en]').click()); // the app writes in the same language
  assert.deepEqual(await inApp.evaluate(() => said), ['lang zh-Hans', 'ask', 'on a-token', 'off', 'lang en']);
  await inApp.context().close();
});

test('a page hands its sounds to the desktop, which says when it plays them', async () => {
  const path = roomPath(), me = hex32();
  const page = await enter(path, me), desk = await enter(path, me, true);
  await page.wait('the desktop', m => m.desk === true);
  page.say({ sounds: { music: 'lofi-b', room: [{ file: 'rain-soft', level: .5 }, { file: 'ear-cat-purr', level: 1 }, { file: '../secret', level: 1 }, { file: 'fire-soft', level: 9 }], playing: { music: true } } });
  const { sounds } = await desk.wait('the sounds', m => m.type === 'sounds');
  assert.deepEqual(sounds, {
    music: { song: 'lofi-b', loop: 28.23528 },
    room: [{ song: 'rain-soft', level: .5, loop: 56, gap: 0 }, { song: 'ear-cat-purr', level: 1, loop: 0, gap: .4 }],
    playing: { music: true, room: false },
  });
  desk.say({ sounds: { took: 'music' } });
  assert.equal((await page.wait('that it stops', m => m.type === 'took')).part, 'music');
  page.say({ sounds: { music: 'own:abc', room: 'none' } });
  assert.deepEqual((await desk.wait('nothing it can play', m => m.type === 'sounds' && !m.sounds.music)).sounds.room, []);
  desk.ws.close(); page.ws.close();
});

test('a page hands over what was used last and what was written, for the panel of the desktop program', async () => {
  const path = roomPath(), me = hex32(), friend = await enter(path, hex32()), page = await enter(path, me), desk = await enter(path, me, true);
  const own = { emoji: '🎸', words: 'practice' };
  page.say({ choices: { now: ['eat', 'klingon', null, 'here'], focus: [{ act: 'code' }, null, { act: 'custom', own }], next: { act: 'read' }, own: [own, 3, {}] } });
  const { choices } = await desk.wait('the choices', m => m.type === 'choices');
  assert.deepEqual(choices, {
    now: ['eat', 'here'], focus: [{ act: 'code', own: null }, { act: 'write', own: null }, { act: 'custom', own }],
    next: { act: 'read', own: null }, own: [{ ...own, does: 'guitar' }],
  });
  page.say({ choices: null });
  assert.deepEqual((await desk.wait('nothing', m => m.type === 'choices' && !m.choices.now.length)).choices.own, []);
  assert.ok(!friend.heard.some(m => m.type === 'choices'), 'the friend hears nothing of it');
});

test('fifteen long statuses of your own fit in what the page hands over', async () => {
  const path = roomPath(), me = hex32(), page = await enter(path, me), desk = await enter(path, me, true);
  const own = Array.from({ length: 15 }, (_, i) => ({ emoji: '👨‍👩‍👧‍👦', words: '正'.repeat(18) + String(i).padStart(2, '0') })), focus = own.slice(0, 8).map(one => ({ act: 'custom', own: one }));
  page.say({ choices: { now: ['eat', 'here', 'rest', 'laptop', 'phone', 'read', 'game', 'out'], focus, next: focus[0], own } });
  assert.equal((await desk.wait('all of them', m => m.type === 'choices')).choices.own.length, 15);
  assert.equal(page.ws.readyState, WebSocket.OPEN);
});

test('a page in a browser on Windows hands them over by itself, and again after a change', async () => {
  const path = roomPath(), user = await newUser(browser, { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0' });
  await user.goto(server.url + path);
  await roomReady(user);
  const id = await user.evaluate(path => JSON.parse(localStorage.getItem('body-doubling:' + path)).id, path), desk = await enter(path, id, true);
  assert.equal((await desk.wait('the choices', m => m.type === 'choices')).choices.now.length, 8);
  desk.say(state('knit', 0));
  await desk.wait('knitting first', m => m.type === 'choices' && m.choices.now[0] === 'knit');
  assert.deepEqual(user.errors, []);
});

test('a status written in the desktop program comes into the list of the page, once', async () => {
  const path = roomPath(), user = await newUser(browser, { userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0' });
  await user.goto(server.url + path);
  await roomReady(user);
  const id = await user.evaluate(path => JSON.parse(localStorage.getItem('body-doubling:' + path)).id, path), friend = await enter(path, hex32()), desk = await enter(path, id, true);
  const { does, meanings } = await desk.wait('which emoji fits', m => m.type === 'fitting');
  assert.equal(does['🎸'], 'guitar');
  for (const [words, emoji] of [['Guitar practice', '🎸'], ['在寫程式', '⌨️'], ['reading', '📚']]) assert.equal(meanings.find(([, meaning]) => new RegExp(meaning, 'i').test(words))?.[0], emoji);
  const first = { emoji: '🥰', words: 'calling' }, second = { emoji: '☕', words: '喝茶' };
  desk.say({ wrote: [first, null, { words: '' }] });
  desk.say({ wrote: [second, first] });
  const { choices } = await desk.wait('both back', m => m.type === 'choices' && m.choices.own.length === 2);
  assert.deepEqual(choices.own, [{ ...second, does: 'drink' }, { ...first, does: 'here' }]);
  assert.ok(!friend.heard.some(m => ['wrote', 'fitting'].includes(m.type)), 'the friend hears nothing of it');
  assert.deepEqual(user.errors, []);
});

test('the desktop page draws someone doing each thing, for the panel, whatever part of the cabin it shows', async () => {
  const { files } = buildPage(), page = await newUser(browser);
  await page.route('http://desk.test/**', route => {
    const name = new URL(route.request().url()).pathname, body = files[name];
    return route.fulfill(body === undefined ? { status: 404 } : { contentType: name.endsWith('.js') ? 'text/javascript' : 'text/html', body });
  });
  const seat = { look: null, state: 'idle', kind: 'rest' };
  await page.goto('http://desk.test/index.html?look=duo&saver=0&key=k&opacity=1&angle=1.57&scene=' + encodeURIComponent(JSON.stringify({ time: 'day', lampOn: false, decor: null, seats: [seat, seat] })));
  await page.waitForFunction(() => window.told?.includes('ready'), null, { timeout: 60_000 });
  await page.evaluate(() => hear('tiles 1'));
  await page.waitForFunction(() => window.told.some(text => text.startsWith('tiles ')), null, { timeout: 60_000 });
  const { names, width, height, drawn } = await page.evaluate(async () => {
    const [, names, data] = window.told.find(text => text.startsWith('tiles ')).split(' '), picture = new Image();
    picture.src = 'data:image/png;base64,' + data;
    await picture.decode();
    const ink = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height }).getContext('2d');
    ink.drawImage(picture, 0, 0);
    const drawn = names.split(',').map((_, i) => new Set(new Uint32Array(ink.getImageData(i * 80, 0, 80, 80).data.buffer)).size);
    return { names: names.split(','), width: picture.width, height: picture.height, drawn };
  });
  if (process.env.TILES) writeFileSync(process.env.TILES, Buffer.from(await page.evaluate(() => window.told.find(text => text.startsWith('tiles ')).split(' ')[2]), 'base64'));
  assert.deepEqual([...names].sort(), Object.keys(statuses).sort());
  assert.deepEqual([width, height], [80 * names.length, 80]);
  assert.ok(drawn.every(colours => colours > 20), 'each has something in it: ' + drawn);
  assert.equal(await page.locator('iframe').count(), 0, 'the unseen page is gone');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});

test('"just the two of us" brings a tub for whoever takes a bath, and an armchair for the other one', async () => {
  const { files } = buildPage(), page = await newUser(browser);
  await page.route('http://desk.test/**', route => {
    const name = new URL(route.request().url()).pathname, body = files[name];
    return route.fulfill(body === undefined ? { status: 404 } : { contentType: name.endsWith('.js') ? 'text/javascript' : 'text/html', body });
  });
  const does = kind => ({ look: null, state: 'idle', kind }), scene = (...seats) => JSON.stringify({ time: 'day', lampOn: false, decor: null, seats });
  await page.goto('http://desk.test/index.html?look=duo&saver=0&key=k&opacity=1&angle=1.57&scene=' + encodeURIComponent(scene(does('rest'), does('eat'))));
  await page.waitForFunction(() => window.told?.includes('ready'), null, { timeout: 60_000 });
  const there = async (...seats) => {
    await page.evaluate(text => hear('scene ' + text), scene(...seats));
    return page.evaluate(async () => { const { pieces } = await import('/room/furniture.js'); return Object.keys(pieces).filter(name => pieces[name].visible).join(); });
  };
  assert.equal(await there(does('bath'), does('eat')), 'chair');
  assert.equal(await there(does('bath'), does('bath')), '');
  assert.equal(await there({ pet: true, mine: null, asleep: false, plans: '' }, does('bath')), 'chair');
  assert.equal(await there(does('laptop'), does('laptop')), 'desk');
  assert.equal(await there(does('rest'), does('eat')), 'sofa');
  // Whoever goes on with the same thing sits as the new place asks: their laptop stood inside the desk, still as high as a lap.
  const forward = () => page.evaluate(async () => { const { scene } = await import('/room/shapes.js'); return scene.children.filter(one => one.userData.person).map(one => one.children[0].position.z); });
  await there(does('laptop'), does('eat'));
  assert.deepEqual(await forward(), [.62, .62], 'on the sofa');
  await there(does('laptop'), does('laptop'));
  assert.deepEqual(await forward(), [.35, .35], 'both on their stools');
  assert.deepEqual(page.errors, []);
  await page.context().close();
});
