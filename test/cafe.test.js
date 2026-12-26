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
  await when(() => atHome.news.cafe.count === 2);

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

test('what you do goes with you to the café and back', { skip }, async () => {
  const { a, home } = await couple();
  const page = await newUser(browser, { viewport: { width: 390, height: 844 } });
  await page.goto(server.url + '/pair');
  await page.evaluate(([token]) => { localStorage.setItem('body-doubling:token', token); localStorage.setItem('body-doubling:name', '小安'); }, [a.token]);
  await page.goto(server.url + '/');
  await page.waitForURL(/\/r\//);
  await roomReady(page);
  const small = await visit('/r/' + home, a.token, '?desk=1&id=' + hex32()); // the desktop program stays open all the time
  const status = () => page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:status')).kind);
  const pick = async kind => {
    await page.evaluate(kind => document.querySelector(`#status-row [data-status=${kind}]`).click(), kind);
    await until(page, kind, kind => document.querySelector(`#status-row [data-status=${kind}]`).getAttribute('aria-pressed') === 'true', kind);
  };
  const go = async () => {
    await page.evaluate(() => document.getElementById('cafe').click());
    await page.waitForURL(server.url + '/cafe');
    await page.waitForSelector('.person[data-seat="0"] .hit:visible', { timeout: 8000 });
  };
  const back = async () => {
    await page.evaluate(() => document.getElementById('home').click());
    await page.waitForURL(url => url.pathname === '/r/' + home);
    await roomReady(page);
    await sleep(300); // time for the desktop program's answer
  };
  const pressed = () => page.evaluate(() => document.querySelector('#status-row [aria-pressed=true]')?.dataset.status);

  await pick('laptop');
  await go();
  assert.equal(await pressed(), 'laptop', 'the café starts with it');
  await back();
  assert.equal(await pressed(), 'laptop', 'and it is still there at home');
  await go();
  await pick('eat');
  await back();
  assert.equal(await pressed(), 'eat', 'chosen at the café');
  await when(() => small.news.me.status === 'eat');
  await go();
  await pick('drink');
  await back();
  assert.equal(await status(), 'eat', 'a drink is only for the café');
  await pick('rest');
  await go();
  assert.equal(await pressed(), 'here', 'no sofa at the café');
  await back();
  assert.equal(await pressed(), 'rest');
  small.ws.close();
  assert.deepEqual(page.errors, []);
});

// ---- Friends, who have no account.
let guests = 0;
function knock(key, { name = '阿哲', look = 0 } = {}, ip = '10.8.0.' + ++guests) {
  const ws = new WebSocket(server.url.replace('http', 'ws') + '/cafe', ['nearo-cafe', key], { headers: { 'X-Forwarded-For': ip } });
  const page = { ws, news: null, heard: [], closed: 0, pass: '', say: data => ws.send(JSON.stringify(data)) };
  ws.on('open', () => { if (key.length === 6) page.say({ knock: { name, look } }); });
  ws.on('message', bytes => {
    const message = JSON.parse(bytes);
    page.heard.push(message);
    if (message.type === 'cafe') page.news = message;
    if (message.type === 'in') page.pass = message.pass;
  });
  ws.on('error', () => {});
  ws.on('close', code => { page.closed = code; });
  return page;
}

test('a friend waits outside, learns nothing, and comes in only when one of the two opens', { skip }, async () => {
  const { a, home } = await couple();
  const host = await visit('/cafe', a.token), { code } = host.news;
  assert.match(code, /^\d{6}$/);
  const friend = knock(code, { name: '阿哲\u202e', look: 2 });
  await when(() => host.news.waiting.length);
  assert.deepEqual([host.news.waiting[0].name, host.news.waiting[0].pick], ['阿哲', 2]);
  // Nothing they send from outside opens the door or reaches the others.
  const { id } = host.news.waiting[0];
  for (const attempt of [{ admit: id }, { recode: true }, { react: 'wave', to: host.news.me }, { remove: host.news.me }, { ...idle, name: 'x', status: 'eat' }, { leave: true }]) friend.say(attempt);
  await sleep(200);
  assert.deepEqual(friend.heard.map(message => message.type), ['waiting']);
  assert.equal(host.news.people.length, 1);
  assert.equal(host.news.code, code);

  host.say({ admit: id });
  await when(() => friend.news);
  assert.equal(friend.news.people.length, 2);
  assert.equal(host.news.people[1].seat, 2);
  // Inside they are still only a guest.
  friend.say({ ...idle, name: 'Ebby', look: { hair: 'buzz', shirt: 0 }, status: 'eat' });
  await when(() => host.news.people[1].status === 'eat');
  assert.equal(host.news.people[1].name, '阿哲', 'the name they were let in with stays');
  const other = knock(code, { name: '小雨' });
  await when(() => host.news.waiting.length);
  for (const attempt of [{ admit: host.news.waiting[0].id }, { refuse: host.news.waiting[0].id }, { recode: true }, { remove: host.news.me }, { react: 'heart', to: host.news.me }]) friend.say(attempt);
  await sleep(200);
  assert.equal(host.news.waiting.length, 1);
  assert.equal(host.news.code, code);
  assert.equal(host.heard.length, 0, 'hearts are for the two from the home');
  const told = JSON.stringify(friend.heard);
  for (const secret of [home, a.token, 'waiting":[', '"code"', 'account', 'decor']) assert.ok(!told.includes(secret), 'a friend is not told: ' + secret);

  host.say({ refuse: host.news.waiting[0].id });
  await when(() => other.closed);
  assert.equal(other.closed, 4009);

  // Coming back after a broken connection needs no knock; being asked to leave ends that, and the code.
  friend.ws.close();
  await when(() => host.news.people[1].online === false);
  const back = knock(friend.pass);
  await when(() => back.news);
  assert.equal(back.news.me, id);
  host.say({ remove: id });
  await when(() => back.closed);
  assert.equal(back.closed, 4011);
  await when(() => host.news.code !== code);
  for (const key of [friend.pass, code]) {
    const again = knock(key);
    await when(() => again.closed);
    assert.equal(again.closed, 4008);
  }
  host.say({ leave: true });
  await when(() => host.closed);
});

test('two friends at most, three waiting, and nobody new while the two are away', { skip }, async () => {
  const { a } = await couple();
  const host = await visit('/cafe', a.token), { code } = host.news, friends = [];
  for (let i = 0; i < 3; i++) friends.push(knock(code, { name: '朋友' + i }));
  await when(() => host.news.waiting.length === 3);
  const fourth = knock(code);
  await when(() => fourth.closed);
  assert.equal(fourth.closed, 4003);
  for (const { id } of host.news.waiting) host.say({ admit: id });
  await when(() => host.news.people.length === 3);
  await sleep(100);
  assert.equal(host.news.people.length, 3);
  assert.deepEqual(host.news.people.map(person => person.seat), [0, 2, 3]);
  assert.equal(host.news.waiting.length, 1, 'no seat left');
  host.ws.close();
  await when(() => friends.some(friend => friend.closed));
  assert.equal(friends.filter(friend => friend.closed === 4010).length, 1);
  const late = knock(code);
  await when(() => late.closed);
  assert.equal(late.closed, 4010);
  const inside = friends.filter(friend => !friend.closed);
  assert.equal(inside.length, 2, 'whoever is in can stay');
  for (const friend of inside) friend.say({ leave: true });
});

test('guessing codes is stopped, for one address and for everyone together', { skip }, async () => {
  const own = await startServer({ env: { DATABASE_URL: database } });
  const guess = (code, ip) => new Promise(resolve => {
    const ws = new WebSocket(own.url.replace('http', 'ws') + '/cafe', ['nearo-cafe', code], { headers: { 'X-Forwarded-For': ip } });
    ws.on('close', resolve);
    ws.on('error', () => {});
  });
  try {
    const one = [];
    for (let i = 0; i < 45; i++) one.push(await guess(String(i).padStart(6, '0'), '10.9.0.1'));
    assert.equal(one.at(-1), 4012);
    const many = await Promise.all(Array.from({ length: 320 }, (_, i) => guess(String(1000 + i).padStart(6, '0'), `10.9.${1 + i % 200}.${i % 250}`)));
    assert.ok(many.includes(4012));
    assert.equal(await guess('123456', '10.9.250.250'), 4012);
  } finally { await own.stop(); }
});

test('a page that sends far too much is cut off', { skip }, async () => {
  const { a } = await couple(), host = await visit('/cafe', a.token);
  for (let i = 0; i < 60; i++) host.say(idle);
  await when(() => host.closed);
});

test('a friend comes with a link, without an account', { skip }, async () => {
  const { a } = await couple();
  const host = await newUser(browser, { permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 390, height: 844 } });
  await host.goto(server.url + '/pair');
  await host.evaluate(([token]) => { localStorage.setItem('body-doubling:token', token); localStorage.setItem('body-doubling:name', '小安'); }, [a.token]);
  await host.goto(server.url + '/');
  await host.waitForURL(/\/r\//);
  await roomReady(host);
  await host.goto(server.url + '/cafe');
  await host.waitForSelector('#code:visible');
  await host.click('.plus:visible');
  await panelStill(host);
  await host.screenshot({ path: join(output, 'cafe-invite.png') });
  await host.click('#copy');
  const link = await host.evaluate(() => navigator.clipboard.readText());
  assert.match(link, /\/cafe#\d{6}$/);
  await host.click('#invite-panel [data-close]');

  const friend = await newUser(browser, { viewport: { width: 360, height: 640 } });
  await friend.goto(link);
  await friend.waitForSelector('#come:visible');
  await friend.click('[data-look="1"]');
  await friend.fill('#come-name', '<b>阿哲</b>');
  await friend.screenshot({ path: join(output, 'cafe-friend.png') });
  await friend.click('#come-go');
  await host.waitForSelector('.knock:visible');
  assert.equal(await host.textContent('.knock b'), '<b>阿哲</b>');
  await host.screenshot({ path: join(output, 'cafe-knock.png') });
  await friend.click('#come-go'); // stops waiting
  await until(host, 'nobody at the door', () => !document.querySelector('.knock'));
  await startFocus(host);
  await friend.click('#come-go');
  await host.waitForSelector('#at-door:visible');
  assert.equal(await host.locator('.knock').count(), 0, 'a focus is not disturbed');
  await host.click('#at-door');
  await host.click('.knock .yes');
  await friend.waitForSelector('.bar:visible');
  assert.equal(await friend.textContent('.person[data-seat="0"] .bubble-name'), '小安');
  assert.ok(await friend.isHidden('#code'));
  await friend.click('.person[data-seat="0"] .hit');
  assert.ok(await friend.isHidden('[data-kind=heart]'));
  await friend.click('#person-panel [data-close]');
  await friend.reload();
  await friend.waitForSelector('.bar:visible');
  assert.ok(await friend.isHidden('#come'), 'a reload needs no knock');
  assert.deepEqual(await friend.evaluate(() => Object.keys(localStorage).filter(key => /token|:r\/|rooms|day/.test(key))), [], 'no account was made');

  await host.click('#code');
  await panelStill(host);
  await host.click('#who button');
  await friend.waitForSelector('#come:visible');
  assert.equal(await friend.textContent('#come-status'), '你已经离开');
  await friend.click('#come-go');
  await until(friend, 'the old code is dead', () => document.getElementById('come-status').textContent === '找不到这间');
  for (const page of [host, friend]) assert.deepEqual(page.errors, []);
});
