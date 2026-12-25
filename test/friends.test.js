// Friends for the café: two people who both agree, each with their own list, and ways out of it.
// Needs Postgres: set TEST_DATABASE_URL, otherwise these tests are skipped.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { launch, newUser, openPanel, output, panelStill, roomReady, sleep, startFocus, startServer, until } from './helpers.js';

const database = process.env.TEST_DATABASE_URL;
const skip = database ? false : 'set TEST_DATABASE_URL to run friends tests';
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
async function call(method, path, token, body) {
  const response = await fetch(server.url + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `10.12.${address >> 8}.${address++ & 255}`, ...(token && { Authorization: 'Bearer ' + token }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, ...(text && JSON.parse(text)) };
}
const person = async name => (await call('POST', '/api/account', null, { name, rooms: [], self: hex32() })).token;
async function couple() {
  const a = await person('小安'), b = await person('小贝');
  const { code } = await call('POST', '/api/invite', a, {});
  await call('POST', '/api/invite/accept', b, { code });
  return { a, b };
}
async function when(fn) {
  for (let i = 0; i < 200; i++) { if (await fn()) return; await sleep(20); }
  throw new Error('timed out waiting for: ' + fn);
}
function open(protocols, onOpen) {
  const ws = new WebSocket(server.url.replace('http', 'ws') + '/cafe', protocols, { headers: { 'X-Forwarded-For': `10.13.${address >> 8}.${address++ & 255}` } });
  const page = { ws, news: null, heard: [], closed: 0, say: data => ws.send(JSON.stringify(data)), other: seat => page.news?.people.find(one => one.seat === seat) };
  ws.on('open', () => onOpen?.(page));
  ws.on('message', bytes => {
    const message = JSON.parse(bytes);
    if (message.type === 'cafe') page.news = message;
    else page.heard.push(message);
  });
  ws.on('error', () => {});
  ws.on('close', code => { page.closed = code; });
  return page;
}
async function host(token, name = '小安') {
  const page = open(['nearo', token]);
  await when(() => page.news);
  page.say({ end: 0, up: 0, rest: 300_000, name, look: null, status: 'here' });
  return page;
}
const knock = (code, name, token) => open(['nearo-cafe', code], page => page.say({ knock: { name, look: 0, ...(token && { token }) } }));
async function letIn(at, name, token) {
  const page = knock(at.news.code, name, token);
  await when(() => at.news.waiting.length);
  at.say({ admit: at.news.waiting[0].id });
  await when(() => page.news);
  return page;
}
const names = async (token, list = 'friends') => (await call('GET', '/api/friends', token))[list].map(one => one.name);
async function makeFriends(at, guest, token, seat = 2) {
  at.say({ befriend: guest.news.me });
  await when(() => guest.other(at.news.people.find(one => one.id === at.news.me).seat).tie === 'asks');
  guest.say({ befriend: at.news.me, token });
  await when(() => at.other(seat).tie === 'friend');
}

test('both have to agree, the list is each person\'s own, and strangers learn nothing', { skip }, async () => {
  const { a, b } = await couple(), at = await host(a), partner = await host(b);
  const guest = await letIn(at, '阿哲');
  await when(() => at.other(2));
  assert.deepEqual([at.other(2).tie, at.other(2).known], ['none', false]);
  assert.equal(at.other(1).tie, undefined, 'the two from the home are not friends but paired');
  at.say({ befriend: partner.news.me });
  guest.say({ befriend: at.news.me }); // without an account
  await when(() => guest.heard.some(message => message.problem === 'error'));
  assert.equal(at.other(2).tie, 'none');

  const token = await person('阿哲');
  guest.say({ befriend: at.news.me, token });
  await when(() => at.other(2).tie === 'asks');
  await when(() => guest.other(0).tie === 'asked');
  assert.equal(partner.other(2).tie, 'none', 'who asked whom is for those two');
  assert.deepEqual(await names(a), [], 'one of them is not enough');
  at.say({ ignore: guest.news.me });
  await when(() => at.other(2).tie === 'none');
  assert.equal(guest.other(0).tie, 'asked', 'they are not told');
  guest.say({ befriend: at.news.me, token });
  await sleep(150);
  assert.equal(at.other(2).tie, 'none', 'asking again changes nothing');
  at.say({ befriend: guest.news.me });
  await when(() => at.other(2).tie === 'friend' && guest.other(0).tie === 'friend');
  await when(() => at.heard.some(message => message.type === 'friend' && message.name === '阿哲') && guest.heard.some(message => message.name === '小安'));
  assert.deepEqual([await names(a), await names(b), await names(token)], [['阿哲'], [], ['小安']]);
  const { friends: [{ id }] } = await call('GET', '/api/friends', a), told = JSON.stringify([at.news.people, partner.news, guest.news, at.heard, guest.heard]);
  for (const secret of [id, token, a]) assert.ok(!told.includes(secret), 'neither account nor token goes around');
  assert.equal((await call('GET', '/api/friends')).status, 401);

  // Taken off the list at home: both pages at the café follow, and nobody is told.
  assert.equal((await call('DELETE', '/api/friends/' + id, a)).status, 204);
  await when(() => at.other(2).tie === 'none' && guest.other(0).tie === 'none');
  assert.deepEqual([await names(a), await names(token)], [[], []]);
  for (const page of [at, partner, guest]) page.say({ leave: true });
});

test('a friend is known again at the next visit, and one who is blocked is refused at the door', { skip }, async () => {
  const { a, b } = await couple(), at = await host(a), token = await person('阿哲');
  const guest = await letIn(at, '阿哲', token);
  await when(() => at.other(2)?.known);
  await makeFriends(at, guest, token);
  guest.say({ leave: true });
  await when(() => at.news.people.length === 1);
  const again = await letIn(at, '哲', token);
  assert.equal(at.other(2).tie, 'friend');
  at.say({ block: again.news.me });
  await when(() => again.closed);
  assert.equal(again.closed, 4011);
  assert.deepEqual([await names(a), await names(a, 'blocked'), await names(token), await names(token, 'blocked')], [[], ['阿哲'], [], []]);
  const refused = knock(at.news.code, '阿哲', token);
  await when(() => refused.closed);
  assert.equal(refused.closed, 4009);
  assert.equal(at.news.waiting.length, 0);
  // Not at the other one's hand either: it is the café of both.
  at.say({ leave: true });
  const partner = await host(b), there = knock(partner.news.code, '阿哲', token);
  await when(() => there.closed);
  assert.equal(there.closed, 4009);
  // Someone let in without an account cannot get past a block by telling it later.
  const back = await host(a), quiet = await letIn(back, '谁');
  quiet.say({ befriend: back.news.me, token });
  await when(() => back.other(2).tie === 'blocked');
  await when(() => quiet.other(1).tie === 'asked');
  back.say({ befriend: quiet.news.me });
  await sleep(150);
  assert.deepEqual(await names(a), []);
  const { blocked: [{ id }] } = await call('GET', '/api/friends', a);
  await call('DELETE', '/api/blocks/' + id, a);
  await when(() => back.other(2).tie !== 'blocked');
  assert.deepEqual(await names(a, 'blocked'), []);
  for (const page of [back, partner, quiet]) page.say({ leave: true });
});

test('nobody can touch the lists of others, and nobody is blocked by guessing', { skip }, async () => {
  const { a } = await couple(), at = await host(a), one = await person('一'), two = await person('二');
  const first = await letIn(at, '一', one);
  await makeFriends(at, first, one);
  const { friends: [{ id }] } = await call('GET', '/api/friends', a), { friends: [{ id: hostId }] } = await call('GET', '/api/friends', one);
  for (const [method, path] of [['DELETE', 'friends/' + id], ['DELETE', 'friends/' + hostId], ['PUT', 'blocks/' + id], ['PUT', 'blocks/' + hostId], ['DELETE', 'blocks/' + id]]) await call(method, '/api/' + path, two);
  assert.deepEqual([await names(a), await names(one), await names(two, 'blocked')], [['一'], ['小安'], []]);
  assert.equal((await call('PUT', '/api/blocks/' + id, two)).status, 404);
  assert.equal((await call('PUT', '/api/friends/' + id, two)).status, 405, 'friends are only made at the café');
  assert.equal((await call('DELETE', '/api/friends/x', two)).status, 404);
  // Nonsense from inside.
  for (const message of [{ befriend: 'x' }, { befriend: null }, { befriend: first.news.me, token: 5 }, { block: {} }, { unfriend: 'x' }, { ignore: 7 }]) first.say(message);
  await sleep(150);
  assert.equal(first.closed, 0);
  assert.deepEqual(await names(one), ['小安']);
  // A guest who blocks someone asks nobody to leave.
  first.say({ block: at.news.me });
  await when(() => first.other(0).tie === 'blocked');
  assert.equal(at.closed, 0);
  assert.equal(at.other(2).tie, 'none');
  for (const page of [at, first]) page.say({ leave: true });
});

test('twenty friends at most, and friends move along when a device joins another account', { skip }, async () => {
  const db = await (async () => { process.env.DATABASE_URL = database; return import('../db.js?friends'); })();
  const account = async name => { const token = await person(name); return { token, id: await db.accountFor(token) }; };
  const me = await account('我'), others = await Promise.all(Array.from({ length: 21 }, (_, i) => account('朋友' + i)));
  for (const other of others.slice(0, 19)) assert.equal(await db.befriend(me.id, other.id), 'ok');
  assert.deepEqual((await Promise.all(others.slice(19).map(other => db.befriend(other.id, me.id)))).sort(), ['full', 'ok'], 'also when two come at once');
  assert.equal(await db.befriend(others[0].id, me.id), 'ok', 'already');
  assert.equal((await db.friends(me.id)).friends.length, 20);

  const [phone, laptop, x, y, z] = await Promise.all(['手机', '电脑', '甲', '乙', '丙'].map(account));
  await db.befriend(phone.id, x.id);
  await db.befriend(phone.id, y.id);
  await db.befriend(phone.id, laptop.id);
  await db.befriend(laptop.id, x.id);
  await db.block(laptop.id, y.id);
  await db.block(z.id, phone.id);
  const { code } = await call('POST', '/api/pair', laptop.token, {});
  assert.equal((await call('POST', '/api/pair/claim', phone.token, { code, rooms: [], self: hex32() })).status, 200);
  assert.deepEqual([await names(laptop.token), await names(laptop.token, 'blocked')], [['甲'], ['乙']]);
  assert.deepEqual([await names(x.token), await names(y.token), await names(z.token, 'blocked')], [['电脑'], [], ['电脑']]);
  assert.equal(await db.befriend(phone.id, z.id), 'no', 'nobody befriends an account that is gone');
});

// A friend's own Nearo, open at home.
async function atHome(token) {
  const { home } = await call('GET', '/api/pairing', token), ws = new WebSocket(server.url.replace('http', 'ws') + '/r/' + home + '?id=' + hex32(), ['nearo', token]);
  const page = { ws, news: null };
  ws.on('message', bytes => { const message = JSON.parse(bytes); if (message.type === 'presence') page.news = message; });
  await when(() => page.news);
  return page;
}
const come = (key, token, name = '阿哲') => open(['nearo-cafe', key], page => page.say({ knock: { name, look: 0, ...(token && { token }) } }));

test('an invited friend walks in, and an invitation is good for nobody else', { skip }, async () => {
  const { a, b } = await couple(), at = await host(a), token = await person('阿哲'), stranger = await person('谁');
  await call('PUT', '/api/me/look', token, { hair: 'bun', shirt: 3, outfits: [] });
  const first = await letIn(at, '阿哲', token);
  await makeFriends(at, first, token);
  const { friends: [{ id }] } = await call('GET', '/api/friends', a);
  first.say({ invite: id }); // only the two from the home can
  at.say({ invite: id }); // is here already
  await sleep(100);
  assert.deepEqual(at.news.pals, { invited: [], here: [id] });
  assert.equal(first.news.pals, undefined);
  first.say({ leave: true });
  await when(() => at.news.people.length === 1);

  const friend = await atHome(token), other = await atHome(stranger), partner = await host(b);
  assert.deepEqual(friend.news.invites, []);
  partner.say({ invite: id });
  at.say({ invite: 'nobody' });
  await sleep(100);
  assert.deepEqual([friend.news.invites, partner.news.pals], [[], { invited: [], here: [] }], 'not a friend of theirs');
  at.say({ invite: id });
  await when(() => friend.news.invites.length);
  assert.equal(friend.news.invites[0].name, '小安');
  assert.deepEqual(other.news.invites, []);
  assert.deepEqual([at.news.pals.invited, partner.news.pals.invited], [[id], []]);
  const { key } = friend.news.invites[0];
  for (const [theirs, why] of [[stranger, 'someone else'], ['', 'no account'], ['x'.repeat(43), 'a made-up account']]) {
    const page = come(key, theirs);
    await when(() => page.closed);
    assert.equal(page.closed, 4008, why);
  }
  const inside = come(key, token);
  await when(() => inside.news);
  await when(() => at.other(2));
  assert.deepEqual([at.other(2).name, at.other(2).tie, at.news.waiting.length], ['阿哲', 'friend', 0]);
  assert.equal(at.other(2).look.hair, 'bun', 'their own look, not a ready-made one');
  await when(() => friend.news.invites.length === 0);
  const twice = come(key, token);
  await when(() => twice.closed);
  assert.equal(twice.closed, 4008, 'once');
  inside.say({ leave: true });
  await when(() => at.news.people.length === 2);

  // It ends when they are no friends any more, when the one who asked leaves, and when nobody is there to open.
  const ask = async () => { at.say({ invite: id }); await when(() => friend.news.invites.length); return friend.news.invites[0].key; };
  const old = await ask();
  assert.notEqual(old, key);
  partner.say({ recode: true });
  await sleep(100);
  assert.equal(friend.news.invites.length, 1, 'a new code is for those who come with one');
  at.say({ leave: true });
  await when(() => friend.news.invites.length === 0);
  const again = await host(a);
  again.say({ invite: id });
  await when(() => friend.news.invites.length);
  await call('DELETE', '/api/friends/' + id, a);
  await when(() => friend.news.invites.length === 0);
  const late = come(old, token);
  await when(() => late.closed);
  assert.equal(late.closed, 4008);
  assert.ok(!JSON.stringify(friend.news).includes(id));
  for (const page of [again, partner]) page.say({ leave: true });
  for (const page of [friend, other]) page.ws.close();
});

test('one tap at the café, one tap at home', { skip }, async () => {
  const { a } = await couple(), at = await host(a), token = await person('阿哲');
  const first = await letIn(at, '阿哲', token);
  await makeFriends(at, first, token);
  first.say({ leave: true });
  at.say({ leave: true });
  await when(() => at.closed);
  const home = async (token, name) => {
    const page = await newUser(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await page.goto(server.url + '/pair');
    await page.evaluate(([token, name]) => { localStorage.setItem('body-doubling:token', token); localStorage.setItem('body-doubling:alone-told', '1'); localStorage.setItem('body-doubling:name', name); }, [token, name]);
    await page.goto(server.url + '/');
    await page.waitForURL(/\/r\//);
    await roomReady(page);
    return page;
  };
  const [one, two] = await Promise.all([home(a, '小安'), home(token, '阿哲')]);
  await startFocus(two);
  await one.goto(server.url + '/cafe');
  await one.click('#code');
  await one.waitForSelector('#pals button');
  await panelStill(one);
  await one.screenshot({ path: join(output, 'invite-list.png') });
  await one.click('#pals button');
  await until(one, 'invited', () => document.querySelector('#pals button').disabled);
  await one.screenshot({ path: join(output, 'invite-sent.png') });
  await one.click('#invite-panel [data-close]');
  await sleep(400);
  assert.equal(await two.locator('.knock').count(), 0, 'a focus is not disturbed');
  await two.click('#start');
  await two.waitForSelector('.knock');
  assert.equal(await two.textContent('.knock b'), '小安 在咖啡厅');
  await two.screenshot({ path: join(output, 'invite-home.png') });
  await two.click('.knock .yes');
  await two.waitForURL(url => url.pathname === '/cafe');
  await two.waitForSelector('.bar:visible');
  assert.ok(await two.isHidden('#come'));
  assert.equal(new URL(two.url()).hash, '');
  await until(one, 'the friend', () => document.querySelector('.person[data-seat="2"] .bubble-name')?.textContent === '阿哲');
  await two.reload();
  await two.waitForSelector('.bar:visible');
  await two.click('#home');
  await two.waitForURL(/\/r\//);
  await roomReady(two);
  assert.equal(await two.locator('.knock').count(), 0);
  // Not now: the card goes, and nobody hears of it.
  await one.click('#code');
  await one.waitForSelector('#pals button:not([disabled])');
  await panelStill(one);
  await one.click('#pals button');
  await two.waitForSelector('.knock');
  await two.click('.knock button:not(.yes)');
  assert.equal(await two.locator('.knock').count(), 0);
  assert.ok(await one.isDisabled('#pals button'));
  for (const page of [one, two]) assert.deepEqual(page.errors, []);
});

test('becoming friends on two phones, and the list at home', { skip }, async () => {
  const { a } = await couple(), phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 };
  const one = await newUser(browser, phone), two = await newUser(browser, phone);
  await one.goto(server.url + '/pair');
  await one.evaluate(token => { localStorage.setItem('body-doubling:token', token); localStorage.setItem('body-doubling:name', '小安'); }, a);
  await one.goto(server.url + '/');
  await one.waitForURL(/\/r\//);
  await roomReady(one);
  await one.goto(server.url + '/cafe');
  await one.waitForSelector('#code:visible');
  const code = (await one.textContent('#code span')).replace(/\D/g, '');
  await two.goto(server.url + '/cafe#' + code);
  await two.click('[data-look="2"]');
  await two.fill('#come-name', '阿哲');
  await two.click('#come-go');
  await one.click('.knock .yes');
  await two.waitForSelector('.bar:visible');

  await one.click('.person[data-seat="2"] .hit');
  await panelStill(one);
  assert.ok(await one.isHidden('#tie-block'), 'there is no account to block yet');
  await one.screenshot({ path: join(output, 'friends-add.png') });
  await one.click('#tie-main');
  await two.waitForSelector('.knock .yes');
  await two.screenshot({ path: join(output, 'friends-asked.png') });
  assert.equal(await two.evaluate(() => localStorage.getItem('body-doubling:token')), null, 'no account before they say yes');
  await two.click('.knock .yes');
  await until(one, 'friends', () => /阿哲 是好友/.test(document.getElementById('notice').textContent));
  await until(two, 'friends', () => /小安 是好友.*换手机/.test(document.getElementById('notice').textContent));
  await two.screenshot({ path: join(output, 'friends-now.png') });
  assert.equal(await two.locator('.knock').count(), 0);
  await two.reload();
  await two.waitForSelector('.bar:visible');
  await one.click('.person[data-seat="2"] .hit');
  await panelStill(one);
  assert.ok(await one.isDisabled('#tie-main'));
  await one.click('#tie-block');
  assert.equal(await one.textContent('#tie-block'), '确定封锁？');
  await one.screenshot({ path: join(output, 'friends-person.png') });
  await one.click('#person-panel [data-close]');

  await one.click('#home');
  await one.waitForURL(/\/r\//);
  await roomReady(one);
  await openPanel(one, 'settings');
  await one.click('#friends-row');
  await one.waitForSelector('#friends-list li');
  await panelStill(one);
  await one.screenshot({ path: join(output, 'friends-list.png') });
  one.on('dialog', dialog => dialog.accept());
  await one.click('#friends-list button:nth-of-type(2)');
  await one.waitForSelector('#friends-blocked li');
  assert.equal(await one.locator('#friends-list li').count(), 0);
  await one.screenshot({ path: join(output, 'friends-blocked.png') });
  await one.click('#friends-blocked button');
  await until(one, 'unblocked', () => !document.querySelector('#friends-blocked li'));
  await two.click('#home'); // leaves; now they have a Nearo of their own
  await two.goto(server.url + '/');
  await two.waitForURL(/\/r\//);
  await roomReady(two);
  assert.equal(await two.evaluate(() => localStorage.getItem('body-doubling:name')), '阿哲');
  for (const page of [one, two]) assert.deepEqual(page.errors, []);
});
