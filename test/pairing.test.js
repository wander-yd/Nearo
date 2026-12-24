// Pairing two accounts, their shared home and the old rooms. Needs Postgres:
// set TEST_DATABASE_URL, otherwise these tests are skipped.
import { after, before, test } from 'node:test';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { WebSocket } from 'ws';
import { launch, newUser, openPanel, output, roomPath, roomReady, setMyName, startFocus, startServer, until } from './helpers.js';

const database = process.env.TEST_DATABASE_URL;
const skip = database ? false : 'set TEST_DATABASE_URL to run pairing tests';
let server, browser;
const users = [];

before(async () => {
  if (!database) return;
  server = await startServer({ env: { DATABASE_URL: database } });
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.stop();
});

const hex32 = () => randomBytes(16).toString('hex');
const linkCode = self => createHash('sha256').update('nearo-link:' + self).digest('hex').slice(0, 16);
// Each test's people come from their own address, so the limits don't add up over the file.
let ip = '10.0.0.1';
async function call(method, path, body, token, address = ip) {
  const response = await fetch(server.url + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': address, ...(token && { Authorization: 'Bearer ' + token }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, ...(text && JSON.parse(text)) };
}
async function person(name, rooms = []) {
  const self = hex32();
  const { token } = await call('POST', '/api/account', { name, rooms, self });
  return { name, self, token, pairing: () => call('GET', '/api/pairing', undefined, token) };
}
const invite = async from => (await call('POST', '/api/invite', {}, from.token)).code;
const accept = (who, code) => call('POST', '/api/invite/accept', { code }, who.token);
const pair = async (a, b) => (await accept(b, await invite(a))).room;
const oldRoom = (code, last) => ({ code, name: '旧 ' + code.slice(-4), last, id: hex32() });
// What the server says to a page that opens a room: its first message, or why it was closed.
const enter = (room, token) => new Promise(resolve => {
  const ws = new WebSocket(server.url.replace('http', 'ws') + '/r/' + room + '?id=' + hex32(), token ? ['nearo', token] : []);
  ws.on('message', bytes => { resolve(JSON.parse(bytes).type); ws.close(); });
  ws.on('close', code => resolve(code));
  ws.on('error', () => resolve('error'));
});

async function user(options) {
  const page = await newUser(browser, { permissions: ['clipboard-read', 'clipboard-write'], ...options });
  users.push(page);
  return page;
}
async function startAlone(page, name) {
  await page.goto(server.url + '/');
  await page.click('#solo');
  await page.waitForURL(/\/r\//);
  await roomReady(page);
  await page.waitForSelector('#pairing-panel:visible');
  if (!name) return;
  const saved = page.waitForResponse(response => response.url().endsWith('/api/me/name')); // others look it up on the server
  await setMyName(page, name);
  await saved;
}
const friendHere = page => until(page, 'the other person', () => document.querySelectorAll('.seat.wavable').length === 1);

test('from the first visit to a shared home and back', { skip }, async () => {
  const a = await user(), b = await user({ viewport: { width: 390, height: 844 } });
  await a.goto(server.url + '/');
  await a.waitForSelector('#solo:visible');
  assert.ok(await a.isHidden('#own-link-input'), 'no link that anyone could keep using');
  await startAlone(a, '小安');
  const alone = a.url();
  await a.goto(server.url + '/');
  await a.waitForURL(alone);
  await roomReady(a);
  assert.ok(await a.isHidden('#pairing-panel'), 'the invitation to pair opens by itself only once');
  await openPanel(a, 'menu');
  assert.equal(await a.textContent('#pairing-now'), '还没有配对');
  assert.equal(await a.textContent('#ask-pair'), '+ 邀请对方', 'the empty chair invites too');
  assert.equal(await a.getAttribute('#room-name-row', 'hidden'), '', 'a home needs no name');
  await a.screenshot({ path: join(output, 'menu-home.png') });
  await a.click('#pairing');
  await a.click('#pairing-body >> text=邀请对方');
  const code = (await a.textContent('#invite-code')).replace(/\D/g, '');
  assert.equal(code.length, 8);
  await a.click('text=复制邀请');
  await a.waitForSelector('#pairing-status:has-text("已复制邀请")');
  const text = await a.evaluate(() => navigator.clipboard.readText());
  assert.match(text, new RegExp('/invite#' + code + '\\n.*' + code.slice(0, 4) + ' ' + code.slice(4)));
  await a.click('#pairing-panel [data-close]');
  await startFocus(a);

  await startAlone(b, '小贝');
  await openPanel(b, 'menu');
  await b.click('#pairing');
  await b.click('#pairing-body >> text=我有配对码');
  await b.waitForURL(/\/invite$/);
  await b.fill('#invite-input', '0000 0000');
  await b.click('#invite-form button');
  await b.waitForSelector('#invite-status:has-text("不正确")');
  await b.fill('#invite-input', code);
  await b.click('#invite-form button');
  await b.waitForSelector('#invite-from:has-text("小安 想和你配对")');
  assert.equal((await call('POST', '/api/invite/look', { code })).name, '小安', 'looking does not use it up');
  await b.click('#invite-accept');

  await b.waitForURL(/\/r\//);
  await friendHere(b);
  await friendHere(a);
  assert.notEqual(a.url(), alone, 'the open page moved by itself');
  assert.equal(a.url(), b.url());
  assert.match(await a.textContent('#notice'), /和 小贝 配对好了/);
  assert.match(await a.textContent('#start'), /结束/, 'the running timer came along');
  const home = a.url();
  await b.goto(server.url + '/');
  await b.waitForURL(home);
  await friendHere(b);
  await openPanel(b, 'menu');
  assert.equal(await b.textContent('#pairing'), '小安已配对');
  assert.ok(await b.isHidden('#ask-pair'));
  await b.click('#pairing');
  await b.click('#pairing-body >> text=解除配对');
  assert.match(await b.textContent('#pairing-title'), /和 小安 解除配对？/);
  await b.click('text=不要，继续配对');
  await b.click('#pairing-body >> text=解除配对');
  await b.click('#pairing-body .bad');
  await b.waitForURL(url => url.href !== home);
  await b.waitForSelector('#pairing-title:has-text("已解除配对")');
  await a.waitForURL(alone);
  await a.waitForSelector('#pairing-title:has-text("还没有配对")');
  await a.goto(home);
  await a.waitForURL(alone);
});

test('only the two of them can enter their home', { skip }, async () => {
  ip = '10.0.0.2';
  const a = await person('甲'), b = await person('乙'), stranger = await person('丙');
  const own = (await a.pairing()).home;
  assert.equal(await enter(own, a.token), 'presence');
  assert.equal(await enter(own, b.token), 4006, 'a home of one is private too');
  const home = await pair(a, b);
  assert.equal(await enter(home, a.token), 'presence');
  assert.equal(await enter(home, b.token), 'presence');
  assert.equal(await enter(home, stranger.token), 4006);
  assert.equal(await enter(home), 4006);
  const seen = await call('POST', '/api/rooms', { rooms: [{ code: home }] });
  assert.equal(seen[home] ?? null, null, 'nor see who is there');
  await call('DELETE', '/api/pairing', undefined, b.token);
  for (const token of [a.token, b.token]) assert.equal(await enter(home, token), 4007);
  assert.equal(await enter(roomPath().slice(3)), 'presence', 'other rooms stay open to anyone with the link');
  assert.equal(await pair(b, a), home, 'pairing again leads to the same home');
  assert.equal(await enter(home, a.token), 'presence');

  const page = await user();
  await page.goto(server.url + '/r/' + home);
  await page.waitForURL(/\/pair$/);
  await page.waitForSelector('#pair-status:has-text("只有配对的两个人")');
  const rooms = await page.evaluate(() => localStorage.getItem('body-doubling:rooms'));
  assert.ok(!rooms.includes(home), 'the room is not kept in the list');
});

test('the home is the room both used last; other old rooms only open by their link', { skip }, async () => {
  ip = '10.0.0.3';
  const [both1, both2, mine] = [1, 2, 3].map(() => roomPath().slice(3));
  const a = await person('甲', [oldRoom(both1, 900), oldRoom(both2, 500), oldRoom(mine, 999)]);
  const b = await person('乙', [oldRoom(both1, 100), oldRoom(both2, 400)]);
  assert.equal(await pair(a, b), both2);
  const page = await user();
  await page.addInitScript(token => localStorage.setItem('body-doubling:token', token), a.token);
  await page.goto(server.url + '/');
  await page.waitForURL(server.url + '/r/' + both2);
  await roomReady(page);
  await openPanel(page, 'settings');
  assert.ok(await page.isHidden('#my-rooms'), 'no way to old rooms in the menu');
  await page.goto(server.url + '/?list');
  await page.waitForURL(server.url + '/r/' + both2);
  const { rooms } = await call('GET', '/api/me', undefined, a.token);
  for (const code of [both1, mine]) assert.ok(rooms.some(room => room.code === code), 'an old room is still on the account');
  await page.goto(server.url + '/r/' + mine);
  await roomReady(page);
  await page.click('#go-home');
  await page.waitForURL(server.url + '/r/' + both2);
});

test('an invite works once, for one pair at a time', { skip }, async () => {
  ip = '10.0.0.4';
  const a = await person('甲'), b = await person('乙'), c = await person('丙');
  const code = await invite(a), second = await invite(a);
  assert.equal((await call('POST', '/api/invite/look', { code }, a.token)).own, true);
  assert.equal((await accept(a, code)).problem, 'own');
  const device = (await call('POST', '/api/pair', {}, a.token)).code;
  assert.equal((await call('POST', '/api/invite/look', { code: device })).status, 409, 'a code for your own devices is no invite');
  assert.equal((await call('POST', '/api/pair/claim', { code }, undefined)).status, 409, 'nor the other way round');
  // Both at once: only one of them gets in.
  const answers = await Promise.all([accept(b, code), accept(c, second)]);
  assert.deepEqual(answers.map(answer => answer.status).sort(), [200, 404]);
  const [won, lost] = answers[0].room ? [b, c] : [c, b];
  assert.equal((await won.pairing()).pair.name, '甲');
  assert.equal((await lost.pairing()).pair, null);
  assert.equal((await call('POST', '/api/invite', {}, a.token)).status, 409);
  assert.equal((await accept(won, await invite(lost))).status, 409);
  assert.equal((await accept(lost, code)).status, 404);
});

test('a personal link asks its owner first', { skip }, async () => {
  ip = '10.0.0.5';
  const a = await user(), b = await user();
  await startAlone(a, '小安');
  const self = await a.evaluate(() => localStorage.getItem('body-doubling:self'));
  await b.goto(server.url + '/f/' + linkCode(self));
  await b.waitForSelector('#invite-from:has-text("要和 小安 配对吗？")');
  await b.click('#invite-accept');
  await b.waitForSelector('#invite-status:has-text("已经问了")');
  await a.waitForSelector('#pairing-panel:visible >> text=有人想和你配对');
  await a.click('#pairing-body >> text=接受');
  await a.waitForSelector('#notice:has-text("配对好了")');
  await b.goto(server.url + '/f/' + linkCode(self));
  await b.waitForURL(a.url());
  await friendHere(a);

  const c = await person('丙'), d = await person('丁');
  await call('POST', '/api/asks', { link: linkCode(d.self) }, c.token);
  const [ask] = (await d.pairing()).asks;
  assert.equal(ask.name, '丙');
  assert.equal((await call('POST', '/api/asks/' + ask.id, {}, a.token)).status, 401);
  await call('DELETE', '/api/asks/' + ask.id, undefined, d.token);
  assert.deepEqual((await d.pairing()).asks, []);
  assert.equal((await call('POST', '/api/asks/' + ask.id, {}, d.token)).status, 404);
});

test('a pairing comes along when an account joins another', { skip }, async () => {
  ip = '10.0.0.6';
  const partner = await person('甲'), phone = await person('乙'), laptop = await person('');
  const home = await pair(partner, phone);
  const join = async (device, account) => call('POST', '/api/pair/claim', { code: (await call('POST', '/api/pair', {}, account.token)).code, rooms: [], self: device.self }, device.token);
  await join(phone, laptop);
  assert.equal((await laptop.pairing()).home, home);
  assert.equal((await partner.pairing()).home, home);
  // Joining your own partner's account cannot leave you paired with yourself.
  await join(partner, laptop);
  const now = await laptop.pairing();
  assert.equal(now.pair, null);
  assert.notEqual(now.home, home);
});

test('without a waiting server the page still opens the last known home', { skip }, async () => {
  const page = await user();
  await startAlone(page);
  const home = page.url();
  await page.route('**/api/me', route => route.abort());
  await page.route('**/api/pairing', route => route.abort());
  await page.goto(server.url + '/');
  await page.waitForURL(home);
});

test('no console errors', { skip }, () => {
  for (const page of users) assert.deepEqual(page.errors, []);
});

test('a home keeps its decor for both, also after everyone left and the server restarted', { skip }, async () => {
  ip = '10.0.0.77';
  const [a, b] = [await person('A'), await person('B')], room = await pair(a, b);
  // Opens the home, may say something, and gives back the first decor that passes.
  const visit = (who, say, passes, at = server) => new Promise((resolve, reject) => {
    const ws = new WebSocket(at.url.replace('http', 'ws') + '/r/' + room + '?id=' + who.self, ['nearo', who.token]), late = setTimeout(() => reject(new Error('no such decor')), 8000);
    ws.on('open', () => { for (const message of say) ws.send(JSON.stringify(message)); });
    ws.on('message', bytes => {
      const { decor } = JSON.parse(bytes);
      if (!decor || !passes(decor)) return;
      clearTimeout(late); ws.close(); ws.on('close', () => resolve(decor));
    });
    ws.on('error', reject);
  });
  assert.equal((await visit(a, [], () => true)).sofa, 'purple');
  const noel = { sofa: 'cream', rug: 'green', wall: 'rose', season: 'christmas' };
  assert.deepEqual(await visit(a, [{ decor: { ...noel, more: 'x' } }], ({ sofa }) => sofa === 'cream'), noel);
  assert.deepEqual(await visit(b, [], () => true), noel);
  const later = await startServer({ env: { DATABASE_URL: database } });
  try { assert.deepEqual(await visit(b, [], () => true, later), noel, 'from the database'); } finally { await later.stop(); }

  // Refused during a focus: the answer is what it was.
  let answers = 0;
  assert.deepEqual(await visit(a, [{ end: Date.now() + 60_000 }, { decor: { sofa: 'green' } }], () => ++answers === 3), noel);
  assert.deepEqual(await visit(b, [], () => true), noel);
});
