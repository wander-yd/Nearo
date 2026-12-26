// Who can make an account: only people who were invited, unless SIGN_UP=open. Needs Postgres:
// set TEST_DATABASE_URL, otherwise these tests are skipped. They use a database of their own.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { WebSocket } from 'ws';
import { launch, newUser, roomPath, roomReady, startServer, until } from './helpers.js';

const database = process.env.TEST_DATABASE_URL;
const skip = database ? false : 'set TEST_DATABASE_URL to run sign-up tests';
const name = 'nearo_signup_' + process.pid;
const hex32 = () => randomBytes(16).toString('hex');
let server, browser, sql, own, first;

before(async () => {
  if (!database) return;
  sql = new pg.Client({ connectionString: database });
  await sql.connect();
  await sql.query('CREATE DATABASE ' + name);
  own = new URL(database);
  own.pathname = '/' + name;
  server = await startServer({ env: { DATABASE_URL: own.href, SIGN_UP: '' } });
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.stop();
  await sql?.query('DROP DATABASE IF EXISTS ' + name + ' WITH (FORCE)');
  await sql?.end();
});

let address = 0;
async function call(method, path, token, body) {
  const response = await fetch(server.url + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '10.21.0.' + address++, ...(token && { Authorization: 'Bearer ' + token }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, ...(text && JSON.parse(text)) };
}
const make = (who, more) => call('POST', '/api/account', null, { name: who, rooms: [], self: hex32(), ...more });
async function when(fn) {
  for (let i = 0; i < 200; i++) { if (await fn()) return; await new Promise(done => setTimeout(done, 20)); }
  throw new Error('timed out waiting for: ' + fn);
}

test('the first person needs no invite, a stranger after them does', { skip }, async () => {
  assert.equal((await call('GET', '/api/config')).signUp, true);
  first = (await make('小安')).token;
  assert.ok(first);
  assert.equal((await call('GET', '/api/config')).signUp, false);
  for (const more of [{}, { invite: '00000000' }, { invite: 5 }, { pass: hex32() }, { pass: {} }]) assert.equal((await make('x', more)).status, 403);
  // A code for one's own second device is no invite.
  const { code } = await call('POST', '/api/pair', first, {});
  assert.equal((await make('x', { invite: code })).status, 403);
  assert.ok((await call('POST', '/api/pair/claim', null, { code, rooms: [] })).token, 'which still signs in');
});

test('a stranger sees no way to start, and someone who is invited gets in', { skip }, async () => {
  const page = await newUser(browser);
  await page.goto(server.url + '/');
  await page.waitForSelector('#have-invite:visible');
  assert.ok(await page.isVisible('#have-account'));
  assert.ok(await page.isHidden('#solo'));
  // The personal link of someone says so too, instead of blaming the connection.
  const { self } = await call('GET', '/api/me', first), { code: link } = await call('POST', '/api/me/link', null, { self });
  await page.goto(server.url + '/f/' + link);
  await page.click('#invite-accept');
  await until(page, 'that an invite is needed', () => document.querySelector('#invite-status').dataset.i18n === 'inviteOnly');
  // A room that anyone with its link can enter still opens, without an account.
  await page.goto(server.url + roomPath());
  await roomReady(page);
  assert.equal(await page.evaluate(() => localStorage.getItem('body-doubling:token')), null);
  // And afterwards the front page is the welcome again, not that room.
  await page.goto(server.url + '/');
  await page.waitForSelector('#have-invite:visible');

  const { code } = await call('POST', '/api/invite', first, {});
  await page.goto(server.url + '/invite#' + code);
  await page.click('#invite-accept');
  await page.waitForURL(/\/r\//);
  await roomReady(page);
  assert.equal((await call('GET', '/api/me', first)).pairing.pair !== null, true);
  assert.equal((await make('x', { invite: code })).status, 403, 'a used invite makes no more accounts');
  // Somebody else's home sends them to sign in.
  const stranger = await newUser(browser);
  await stranger.goto(page.url());
  await stranger.waitForURL(/\/pair$/);
  await until(stranger, 'whose home it is', () => document.querySelector('#pair-status').dataset.i18n === 'homeLocked');
  assert.deepEqual([page.errors, stranger.errors], [[], []]);
});

test('a friend who was let in at the café can have an account, once', { skip }, async () => {
  const open = protocols => {
    const ws = new WebSocket(server.url.replace('http', 'ws') + '/cafe', protocols), page = { ws, news: null, pass: '' };
    ws.on('message', bytes => { const message = JSON.parse(bytes); if (message.type === 'cafe') page.news = message; if (message.type === 'in') page.pass = message.pass; });
    return page;
  };
  const host = open(['nearo', first]);
  await when(() => host.news);
  const guest = open(['nearo-cafe', host.news.code]);
  await when(() => guest.ws.readyState === WebSocket.OPEN);
  guest.ws.send(JSON.stringify({ knock: { name: '阿哲', look: 0 } }));
  await when(() => host.news.waiting.length);
  assert.equal((await make('阿哲', { pass: host.news.code })).status, 403, 'not while they wait outside');
  host.ws.send(JSON.stringify({ admit: host.news.waiting[0].id }));
  await when(() => guest.news && guest.pass);
  const { token } = await make('阿哲', { pass: guest.pass });
  assert.ok(token);
  guest.ws.send(JSON.stringify({ befriend: guest.news.people.find(one => !one.guest).id, token }));
  await when(() => host.news.people.some(one => one.tie === 'asks'));
  assert.equal((await make('x', { pass: guest.pass })).status, 403);
  host.ws.close();
  guest.ws.close();
});

test('SIGN_UP=open lets everybody in', { skip }, async () => {
  const all = await startServer({ env: { DATABASE_URL: own.href, SIGN_UP: 'open' } });
  try {
    assert.equal((await (await fetch(all.url + '/api/config')).json()).signUp, true);
    const response = await fetch(all.url + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'x', rooms: [], self: hex32() }) });
    assert.equal(response.status, 200);
  } finally {
    await all.stop();
  }
});
