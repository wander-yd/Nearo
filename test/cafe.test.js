// The café: opened by one of two who are paired, joined by the other, and gone when both have left.
// Needs Postgres: set TEST_DATABASE_URL, otherwise these tests are skipped.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { launch, newUser, openPanel, output, panelStill, roomReady, sleep, startFocus, startServer, until } from './helpers.js';

const database = process.env.TEST_DATABASE_URL;
const skip = database ? false : 'set TEST_DATABASE_URL to run café tests';
const hex32 = () => randomBytes(16).toString('hex');
let server, browser;

before(async () => {
  if (!database) return;
  server = await startServer({ env: { DATABASE_URL: database } });
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.stop();
});

let address = 0;
async function call(method, path, body, token) {
  const response = await fetch(server.url + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.7.0.' + address, ...(token && { Authorization: 'Bearer ' + token }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, ...(text && JSON.parse(text)) };
}
// Two people who are paired: { a, b, home }.
async function couple() {
  address++;
  const person = async name => ({ name, token: (await call('POST', '/api/account', { name, rooms: [], self: hex32() })).token });
  const a = await person('小安'), b = await person('小贝');
  const { code } = await call('POST', '/api/invite', {}, a.token);
  return { a, b, home: (await call('POST', '/api/invite/accept', { code }, b.token)).room };
}
// A page without a browser. news is the last thing it heard about who is there.
async function visit(path, token, query = '') {
  const ws = new WebSocket(server.url.replace('http', 'ws') + path + query, token ? ['nearo', token] : []);
  const page = { ws, news: null, heard: [], closed: 0, say: data => ws.send(JSON.stringify(data)) };
  ws.on('message', bytes => {
    const message = JSON.parse(bytes);
    if (message.type === 'cafe' || message.type === 'presence') page.news = message;
    else page.heard.push(message);
  });
  ws.on('error', () => {});
  ws.on('close', code => { page.closed = code; });
  await when(() => page.news || page.closed);
  return page;
}
async function when(fn) {
  for (let i = 0; i < 200; i++) { if (fn()) return; await sleep(20); }
  throw new Error('timed out waiting for: ' + fn);
}
const idle = { end: 0, up: 0, rest: 300_000 };

test('only people who are paired get in, and strangers learn nothing', { skip }, async () => {
  const { a, home } = await couple();
  assert.equal((await visit('/cafe')).closed, 4006, 'nobody without an account');
  const { token } = await call('POST', '/api/account', { name: 'x', rooms: [], self: hex32() });
  assert.equal((await visit('/cafe', token)).closed, 4006, 'nobody without a partner');
  const host = await visit('/cafe', a.token);
  assert.equal(host.news.people.length, 1);
  const { a: c } = await couple(), elsewhere = await visit('/cafe', c.token);
  assert.equal(elsewhere.news.people.length, 1, 'another home has its own café');
  assert.doesNotMatch(JSON.stringify(host.news), new RegExp(home), 'the address of the home is not passed around');
  host.ws.close();
  elsewhere.ws.close();
});

test('the two see each other, their focus and their waves, and the home shows who is there', { skip }, async () => {
  const { a, b, home } = await couple();
  const atHome = await visit('/r/' + home, b.token, '?id=' + hex32());
  assert.equal(atHome.news.cafe, null);
  const one = await visit('/cafe', a.token);
  await when(() => atHome.news.cafe);
  assert.deepEqual(atHome.news.cafe, { count: 1, friend: true });
  one.say({ ...idle, name: '小安', look: null, status: 'drink' });
  const two = await visit('/cafe', b.token);
  await when(() => two.news.people.some(person => person.status === 'drink'));
  const [first, second] = two.news.people;
  assert.deepEqual([first.seat, second.seat], [0, 1]);
  assert.equal(first.name, '小安');
  assert.equal(two.news.me, second.id);
  assert.equal(atHome.news.cafe.count, 2);

  const end = Date.now() + 25 * 60_000;
  one.say({ end, up: 0, rest: 300_000, name: '小安', status: 'custom', custom: { emoji: '🎮', words: '秘密' } });
  await when(() => two.news.people[0].end === end);
  assert.equal(two.news.people[0].status, 'here', 'a café has only its own few statuses');
  assert.doesNotMatch(JSON.stringify(two.news), /秘密/);

  one.say({ react: 'heart', to: second.id });
  await when(() => two.heard.length);
  assert.deepEqual(two.heard[0], { type: 'react', kind: 'heart', from: first.id, to: second.id });
  one.say({ react: 'wave', to: second.id });
  one.say({ react: 'explode', to: second.id });
  one.say('nonsense');
  await sleep(150);
  assert.equal(two.heard.length, 1, 'one at a time');

  one.say({ leave: true });
  await when(() => one.closed);
  await when(() => atHome.news.cafe.count === 1);
  assert.equal(atHome.news.cafe.friend, false);
  two.say({ leave: true });
  await when(() => atHome.news.cafe === null);
  atHome.ws.close();
});

test('a reload keeps the seat, going home frees it, and ending the pairing closes the café', { skip }, async () => {
  const { a, b, home } = await couple();
  const one = await visit('/cafe', a.token), two = await visit('/cafe', b.token), { me } = two.news;
  two.ws.close();
  await when(() => one.news.people[1]?.online === false);
  const back = await visit('/cafe', b.token);
  assert.equal(back.news.me, me);
  const again = await visit('/cafe', b.token);
  await when(() => back.closed);
  assert.equal(back.closed, 4004, 'one page at a time');
  again.ws.close();
  await when(() => one.news.people[1]?.online === false);
  const atHome = await visit('/r/' + home, b.token, '?id=' + hex32());
  await when(() => one.news.people.length === 1);
  assert.deepEqual(atHome.news.cafe, { count: 1, friend: true });
  assert.equal((await call('DELETE', '/api/pairing', undefined, a.token)).status, 204);
  await when(() => one.closed);
  assert.equal(one.closed, 4007);
});

test('from the cabin to the café and back', { skip }, async () => {
  const { a, b, home } = await couple();
  const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const open = async ({ token, name }, options) => {
    const page = await newUser(browser, options);
    await page.addInitScript(([token, name]) => {
      localStorage.setItem('body-doubling:token', token);
      localStorage.setItem('body-doubling:name', name);
      localStorage.setItem('body-doubling:air', JSON.stringify({ time: 'night' }));
    }, [token, name]);
    await page.goto(server.url + '/');
    await page.waitForURL(url => url.pathname === '/r/' + home);
    await roomReady(page);
    return page;
  };
  const one = await open(a, phone), two = await open(b);
  await until(two, 'the other one at home', () => document.querySelectorAll('.seat.wavable').length === 1);
  assert.ok(await two.isHidden('#cafe-go'));
  await startFocus(one);
  await openPanel(one, 'menu');
  await one.screenshot({ path: join(output, 'cafe-menu.png') });
  await one.click('#cafe');
  await one.waitForURL(server.url + '/cafe');
  await one.waitForSelector('.person[data-seat="0"] .hit:visible', { timeout: 8000 });
  assert.equal(await one.getAttribute('#stage', 'data-state'), 'focus', 'the focus goes on');

  await two.waitForSelector('#cafe-go:visible');
  const animal = await two.evaluate(() => { const el = document.querySelector('.person[data-said]'); return [el.dataset.said, el.querySelector('.bubble-emoji').textContent, el.querySelector('.hit').ariaLabel]; });
  assert.deepEqual(animal.slice(0, 2), ['cafe', '☕']);
  assert.match(animal[2], /小安 在咖啡厅/);
  await two.screenshot({ path: join(output, 'cafe-invited.png') });
  await two.click('#cafe-go');
  await two.waitForURL(server.url + '/cafe');
  await until(one, 'the other one', () => document.querySelector('.person[data-seat="1"] .bubble-name')?.textContent === '小贝');
  assert.match(await two.getAttribute('.person[data-seat="0"] .hit', 'aria-label'), /小安 · 专注中/);

  await two.click('#join');
  await until(two, 'focusing together', () => document.getElementById('stage').dataset.state === 'focus' && !document.getElementById('together').hidden);
  await two.click('#start'); // stop
  await two.waitForSelector('#undo:visible');
  await two.click('#now');
  await panelStill(two);
  await two.click('[data-status=laptop]');
  await until(one, 'the new status', () => /用电脑/.test(document.querySelector('.person[data-seat="1"] .hit').ariaLabel));
  await two.click('.person[data-seat="0"] .hit');
  await panelStill(two);
  await two.screenshot({ path: join(output, 'cafe-person.png') });
  await two.click('[data-kind=heart]');
  await until(two, 'told that it waits', () => /专注结束后/.test(document.getElementById('notice').textContent));
  await sleep(200);
  assert.equal(await one.evaluate(() => document.querySelectorAll('[data-heart]').length), 0, 'nothing moves during a focus');
  await one.click('#start');
  await until(one, 'the heart afterwards', () => /1 颗爱心/.test(document.getElementById('notice').textContent));
  await one.screenshot({ path: join(output, 'cafe-phone.png') });
  const wide = await one.evaluate(() => [...document.querySelectorAll('#stage button, #notice')].filter(el => el.checkVisibility()).some(el => { const box = el.getBoundingClientRect(); return box.left < -1 || box.right > innerWidth + 1; }));
  assert.equal(wide, false, 'everything fits');

  await one.click('#home');
  await one.waitForURL(url => url.pathname === '/r/' + home);
  await until(two, 'left alone', () => document.querySelector('.person[data-seat="0"]').hidden);
  await two.reload();
  await two.waitForSelector('.person[data-seat="1"] .hit:visible', { timeout: 8000 });
  assert.match(await two.getAttribute('.person[data-seat="1"] .hit', 'aria-label'), /用电脑/, 'a reload keeps the status');
  for (const page of [one, two]) assert.deepEqual(page.errors, []);
});
