// Live pictures between the paired two, with Chromium's pretend camera. Needs Postgres:
// set TEST_DATABASE_URL, otherwise the account tests are skipped.
import { after, before, test } from 'node:test';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import { closePanel, newUser, openPanel, output, roomReady, sleep, startFocus, startServer, until } from './helpers.js';

const database = process.env.TEST_DATABASE_URL;
const skip = database ? false : 'set TEST_DATABASE_URL to run camera tests';
let server, browser;
const pages = [], sockets = [];

before(async () => {
  if (!database) return;
  browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  server = await startServer({ env: { DATABASE_URL: database } });
});
after(async () => {
  for (const ws of sockets) ws.terminate();
  await browser?.close();
  await server?.stop();
});

const hex32 = () => randomBytes(16).toString('hex');
async function call(ip, method, path, body, token) {
  const response = await fetch(server.url + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, ...(token && { Authorization: 'Bearer ' + token }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  return response.headers.get('content-type')?.includes('json') ? response.json() : {};
}
async function two(ip) {
  const people = [];
  for (const name of ['Andrew', 'Ebby']) people.push({ name, self: hex32(), ...await call(ip, 'POST', '/api/account', { name, rooms: [], self: hex32() }) });
  const { code } = await call(ip, 'POST', '/api/invite', {}, people[0].token);
  const { room } = await call(ip, 'POST', '/api/invite/accept', { code }, people[1].token);
  return { room, people };
}
async function visit({ token, name }, room, options, page) {
  page ??= await newUser(browser, options);
  pages.push(page);
  await page.addInitScript(([token, name]) => {
    localStorage.setItem('body-doubling:token', token);
    localStorage.setItem('body-doubling:name', name);
    const Real = window.RTCPeerConnection;
    window.links = []; // the test looks at them
    window.RTCPeerConnection = class extends Real { constructor(...all) { super(...all); links.push(this); } };
  }, [token, name]);
  await page.goto(server.url + '/r/' + room);
  await roomReady(page);
  return page;
}
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' };
const desktop = { viewport: { width: 1280, height: 800 } };
async function atHome(ip, options = [desktop, desktop]) {
  const { room, people } = await two(ip);
  return Promise.all(people.map((one, i) => visit(one, room, options[i])));
}
const shot = (page, name) => page.screenshot({ path: join(output, 'film-' + name + '.png') });
async function show(page) {
  await page.click('#cam');
  await until(page, 'your own picture', () => document.getElementById('cam-preview').videoWidth > 0);
  await page.click('#cam-go');
}
const moving = async (page, label = 'a moving picture') => {
  await until(page, label, () => document.querySelector('#their video').videoWidth > 0 && !document.getElementById('their').classList.contains('waiting'), null, 15_000);
  const at = await page.evaluate(() => document.querySelector('#their video').currentTime);
  await until(page, label, at => document.querySelector('#their video').currentTime > at + .3, at);
};
const says = (page, text) => until(page, 'the button to say ' + (text || 'nothing'), text => document.getElementById('cam-seen').textContent === text, text, 15_000);
const open = page => page.evaluate(() => links.filter(link => link.connectionState !== 'closed').length);
const setHidden = (page, hidden) => page.evaluate(hidden => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}, hidden);

test('your own picture first, then the other one sees it, without sound', { skip }, async () => {
  const [mine, theirs] = await atHome('10.9.0.1');
  assert.equal(await theirs.isVisible('#their'), false);
  await mine.click('#cam');
  await until(mine, 'your own picture', () => document.getElementById('cam-preview').videoWidth > 0);
  await sleep(600);
  assert.equal(await theirs.isVisible('#their'), false, 'only you see it at first');
  assert.equal(await mine.textContent('#cam-go'), '给 Ebby 看');
  await shot(mine, 'preview');
  await closePanel(mine);
  assert.equal(await mine.evaluate(() => document.getElementById('cam-preview').srcObject), null, 'the camera is off again');

  await show(mine);
  await moving(theirs);
  await says(mine, '正在看');
  assert.deepEqual(await mine.evaluate(() => links.at(-1).getSenders().map(({ track }) => track.kind)), ['video']);
  await shot(theirs, 'corner');
  await shot(mine, 'live');

  // Larger, and smaller again.
  await theirs.click('#their');
  await until(theirs, 'large', () => document.getElementById('their').classList.contains('big'));
  await until(mine, 'the full size', () => links.at(-1).getSenders()[0].getParameters().encodings[0].maxBitrate === 800_000);
  await moving(theirs);
  await shot(theirs, 'large');
  await theirs.click('#their');
  await until(mine, 'the small size', () => links.at(-1).getSenders()[0].getParameters().encodings[0].maxBitrate === 250_000);
  assert.equal(await open(mine), 1);

  // Off: nothing is sent any more, and the camera itself stays on.
  await openPanel(theirs, 'view');
  await theirs.click('[data-film=off]');
  await closePanel(theirs);
  await says(mine, '晚点看');
  assert.deepEqual([await open(mine), await open(theirs)], [0, 0]);
  await theirs.waitForSelector('#their.icon:visible');
  await shot(theirs, 'icon');
  await theirs.click('#their');
  await moving(theirs);

  await mine.click('#cam');
  await mine.click('#cam-go');
  await theirs.waitForSelector('#their', { state: 'hidden' });
  assert.deepEqual([await open(mine), await open(theirs)], [0, 0]);
  assert.equal(await mine.isVisible('#cam-seen'), false);
});

test('both at once, over the head and back, and in the corner without the room', { skip }, async () => {
  const [mine, theirs] = await atHome('10.9.0.2', [desktop, phone]);
  await show(mine);
  await show(theirs);
  await Promise.all([moving(mine), moving(theirs)]);
  for (const page of [mine, theirs]) {
    const drag = async (x, y) => {
      const box = await page.locator('#their').boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(x, y, { steps: 6 });
      await page.mouse.up();
    };
    const head = await page.evaluate(() => {
      const other = document.querySelector('.seat.wavable').classList.contains('seat-0') ? 0 : 1;
      const { left, top } = document.getElementById('seat' + other + '-scene').getBoundingClientRect();
      return { x: left, y: top - 40 };
    });
    await shot(page, page === mine ? 'both-corner' : 'phone-corner');
    await drag(head.x, head.y);
    await page.waitForSelector('#their.head');
    await moving(page, 'a picture that goes on after the move');
    await shot(page, page === mine ? 'both-head' : 'phone-head');
    await openPanel(page, 'view');
    await page.click('[data-see=room]');
    await closePanel(page);
    await page.waitForSelector('#their.corner');
    await moving(page);
    await shot(page, page === mine ? 'both-no-room' : 'phone-no-room');
    await page.click('#show-room');
    await page.waitForSelector('#their.head');
    await sleep(400); // the room comes back and finds everyone's place
    await drag(page.viewportSize().width / 2, 60);
    await page.waitForSelector('#their.corner', { timeout: 5000 });
  }
  await theirs.tap('#their');
  await moving(theirs);
  await shot(theirs, 'phone-large');
  await openPanel(theirs, 'view');
  await shot(theirs, 'phone-view');
});

test('nothing is sent while the other one looks elsewhere, and a phone that is put away stops', { skip }, async () => {
  const [mine, theirs] = await atHome('10.9.0.3', [phone, desktop]);
  await show(mine);
  await moving(theirs);
  await setHidden(theirs, true);
  await says(mine, '晚点看');
  assert.equal(await open(mine), 0);
  await setHidden(theirs, false);
  await moving(theirs, 'the picture back');

  await setHidden(mine, true);
  await until(theirs, 'away', () => document.getElementById('their-words').textContent === '离开一下');
  assert.equal(await mine.evaluate(() => document.getElementById('cam-preview').srcObject.getVideoTracks()[0].enabled), false);
  await shot(theirs, 'away');
  await setHidden(mine, false);
  await moving(theirs, 'the picture back');

  // A lost connection mends itself.
  await mine.context().setOffline(true);
  await mine.evaluate(() => links.at(-1).close());
  await mine.context().setOffline(false);
  await mine.reload();
  await roomReady(mine);
  await theirs.waitForSelector('#their', { state: 'hidden' });
  assert.equal(await mine.isVisible('#cam.live'), false, 'the camera never comes on by itself');
});

test('each status and focusing remember their own size', { skip }, async () => {
  const [mine, theirs] = await atHome('10.9.0.4');
  await show(mine);
  await moving(theirs);
  await startFocus(theirs);
  await openPanel(theirs, 'view');
  await theirs.click('[data-film=off]');
  await closePanel(theirs);
  await says(mine, '晚点看');
  await theirs.click('#start'); // stops the focus
  await moving(theirs, 'the size from before the focus');
  await theirs.reload();
  await roomReady(theirs);
  await moving(theirs, 'the picture after a reload');
});

test('a refused camera says so', { skip }, async () => {
  const [mine] = await atHome('10.9.0.5');
  await mine.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('', 'NotAllowedError'); }; });
  await mine.click('#cam');
  await until(mine, 'the reason', () => document.getElementById('cam-problem').textContent.includes('没有允许'));
  assert.equal(await mine.isEnabled('#cam-go'), false);
});

test('the app on the phone only watches', { skip }, async () => {
  const [mine, theirs] = await atHome('10.9.0.6', [desktop, { ...phone, userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) Chrome/140.0 Mobile NearoApp/5' }]);
  await show(mine);
  await moving(theirs);
  assert.equal(await theirs.isVisible('#cam'), false);
});

test('from version 11 on the app shows its own, behind other apps only while it may', { skip }, async () => {
  const [mine, theirs] = await two('10.9.0.8').then(async ({ room, people }) => {
    const page = await newUser(browser, { ...phone, userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) Chrome/140.0 Mobile NearoApp/11' });
    await page.addInitScript(() => { window.said = []; window.nearoFilm = { postMessage: text => said.push(text) }; });
    return [await visit(people[0], room, null, page), await visit(people[1], room, desktop)];
  });
  const app = text => mine.evaluate(data => nearoFilm.onmessage({ data }), text);
  const off = () => mine.evaluate(() => document.getElementById('cam-preview').srcObject === null);
  await show(mine);
  await moving(theirs);
  assert.deepEqual(await mine.evaluate(() => said), ['off', 'on']);
  await app('stay');
  await setHidden(mine, true);
  await sleep(1500);
  await moving(theirs, 'it goes on behind another app');
  await app('rest');
  await until(theirs, 'away', () => document.getElementById('their-words').textContent === '离开一下');
  assert.ok(await off(), 'the camera itself is off');
  await setHidden(mine, false);
  await app('stay');
  await moving(theirs, 'the picture back');
  await app('stop');
  await theirs.waitForSelector('#their', { state: 'hidden' });
  assert.ok(await off());
  assert.deepEqual(await mine.evaluate(() => said), ['off', 'on', 'off']);

  // Turned off with its own button it does not open once more.
  await show(mine);
  await app('stay');
  await moving(theirs, 'the picture back');
  await mine.evaluate(() => { const real = navigator.mediaDevices.getUserMedia; window.opened = 0; navigator.mediaDevices.getUserMedia = function (wish) { opened++; return real.call(this, wish); }; });
  await mine.click('#cam');
  await mine.click('#cam-go');
  await theirs.waitForSelector('#their', { state: 'hidden' });
  await sleep(500);
  assert.equal(await mine.evaluate(() => opened), 0);
  assert.ok(await off());
});

test('the page of what runs behind other apps opens and ends it', { skip }, async () => {
  const { room, people } = await two('10.9.0.9');
  const page = await newUser(browser, { ...phone, userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) Chrome/140.0 Mobile NearoApp/12' });
  await page.addInitScript(() => { window.said = []; window.nearoFilm = { postMessage: text => said.push(text) }; window.nearoFloat = { postMessage() {} }; });
  const mine = await visit(people[0], room, null, page);
  const open = async () => { await mine.click('#menu'); await mine.click('#running-row'); };
  await open();
  await mine.click('[data-running=film]');
  await mine.waitForSelector('#cam-panel:visible');
  await mine.waitForSelector('#cam-go:enabled');
  assert.deepEqual(await mine.evaluate(() => said), ['off'], 'nobody else sees it yet');
  await mine.click('#cam-go');
  await open();
  await mine.click('[data-running=film][aria-checked=true]');
  await until(mine, 'the camera off', () => document.getElementById('cam-preview').srcObject === null && said.at(-1) === 'off');
  assert.deepEqual(await mine.evaluate(() => said), ['off', 'on', 'off']);
});

test('the server hands it only to the other one at home, and only what a camera needs', { skip }, async () => {
  const { room, people } = await two('10.9.0.7');
  const join = async (token, path = '/r/' + room) => {
    const ws = new WebSocket(server.url.replace('http', 'ws') + path + '?id=' + hex32(), token ? ['nearo', token] : []);
    sockets.push(ws);
    ws.heard = [];
    ws.on('message', bytes => { const message = JSON.parse(bytes); if (message.type === 'film') ws.heard.push(message.film); else ws.news = message; });
    ws.on('close', code => { ws.code = code; });
    await new Promise((done, failed) => { ws.on('open', done); ws.on('error', failed); });
    ws.say = data => ws.send(JSON.stringify(data));
    return ws;
  };
  const [a, b] = [await join(people[0].token), await join(people[1].token)];
  const sdp = 'v=0' + 'x'.repeat(6000), ice = { candidate: 'candidate:1', sdpMid: '0', sdpMLineIndex: 0 };
  a.say({ film: { n: 1, side: 'cam', sdp, more: 'no' } });
  a.say({ film: { n: 1, side: 'cam', ice: { ...ice, more: 'no' } } });
  for (const film of [null, 5, {}, { n: 1, side: 'other', sdp }, { n: -1, side: 'cam', sdp }, { n: 1, side: 'cam', sdp: 'hello' }, { n: 1, side: 'cam', ice: {} }, { n: 1, side: 'cam', ice: { candidate: 'x'.repeat(501) } }]) a.say({ film });
  a.say({ cam: 'on', watch: 'huge' });
  await sleep(300);
  assert.deepEqual(b.heard, [{ n: 1, side: 'cam', sdp }, { n: 1, side: 'cam', ice }]);
  assert.deepEqual(a.heard, []);
  assert.deepEqual([b.news.friend.cam, b.news.friend.watch], ['on', null]);
  for (let i = 0; i < 300; i++) a.say({ film: { n: 1, side: 'cam', ice } });
  await sleep(300);
  assert.ok(b.heard.length <= 200, 'not without end');
  a.say({ name: 'x'.repeat(2000) });
  await sleep(300);
  assert.equal(a.code, 1009, 'other messages stay short');
  assert.equal(b.news.friend, null);

  const cafe = await join(people[1].token, '/cafe');
  cafe.say({ film: { n: 1, side: 'cam', sdp } });
  await sleep(300);
  assert.equal(cafe.code, 1009, 'the café has no cameras');

  // An open room with a link is nobody's home.
  const path = '/r/' + hex32().slice(0, 24), [c, d] = [await join(null, path), await join(null, path)];
  c.say({ cam: 'on', watch: null });
  c.say({ film: { n: 1, side: 'cam', sdp } });
  await sleep(300);
  assert.deepEqual([d.heard, d.news.friend.cam], [[], null]);
});

test('no console errors', { skip }, () => {
  for (const page of pages) assert.deepEqual(page.errors, []);
});
