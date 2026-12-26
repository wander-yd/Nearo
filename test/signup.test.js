// Who can make an account: only people who were invited, unless SIGN_UP=open. Needs Postgres:
// set TEST_DATABASE_URL, otherwise these tests are skipped. They use a database of their own.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createServer } from 'node:http';
import pg from 'pg';
import { WebSocket } from 'ws';
import { launch, newUser, openPanel, roomPath, roomReady, startServer, until } from './helpers.js';

const database = process.env.TEST_DATABASE_URL;
const skip = database ? false : 'set TEST_DATABASE_URL to run sign-up tests';
const name = 'nearo_signup_' + process.pid;
const hex32 = () => randomBytes(16).toString('hex');
let server, browser, sql, own, first, keys;
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }); // stands in for Google's

before(async () => {
  if (!database) return;
  sql = new pg.Client({ connectionString: database });
  await sql.connect();
  await sql.query('CREATE DATABASE ' + name);
  own = new URL(database);
  own.pathname = '/' + name;
  keys = createServer((request, response) => response.end(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'one' }] })));
  await new Promise(done => keys.listen(0, done));
  server = await startServer({ env: { DATABASE_URL: own.href, SIGN_UP: '', GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'x', GOOGLE_KEYS_URL: 'http://localhost:' + keys.address().port } });
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.stop();
  keys?.close();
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
  // They are friends now. One of the two invites them, and they come in without a code or a knock.
  host.ws.send(JSON.stringify({ befriend: host.news.people.find(one => one.guest).id }));
  await when(async () => (await call('GET', '/api/friends', first)).friends?.length);
  const { friends: [{ id }] } = await call('GET', '/api/friends', first), { pairing: { home } } = await call('GET', '/api/me', token);
  guest.ws.send(JSON.stringify({ leave: true }));
  await when(() => host.news.people.length === 1);
  let invites = [];
  const atHome = new WebSocket(server.url.replace('http', 'ws') + '/r/' + home + '?id=' + hex32(), ['nearo', token]);
  atHome.on('message', bytes => { invites = JSON.parse(bytes).invites ?? invites; });
  await when(() => atHome.readyState === WebSocket.OPEN);
  host.ws.send(JSON.stringify({ invite: id }));
  await when(() => invites.length);
  const back = open(['nearo-cafe', invites[0].key]);
  await when(() => back.ws.readyState === WebSocket.OPEN);
  back.ws.send(JSON.stringify({ knock: { name: '阿哲', look: 0, token } }));
  await when(() => back.news?.people.length === 2);
  for (const ws of [host.ws, guest.ws, atHome, back.ws]) ws.close();
});

test('a new device of someone who has an account still gets in: 8 digits, passkey, Google', { skip }, async () => {
  const token = page => page.evaluate(() => localStorage.getItem('body-doubling:token'));
  const arrived = async page => {
    await page.waitForURL(/\/r\//);
    return (await call('GET', '/api/me', await token(page))).self;
  };
  const { self } = await call('GET', '/api/me', first);
  const reader = async (page, passkeys = []) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
    for (const credential of passkeys) await cdp.send('WebAuthn.addCredential', { authenticatorId, credential });
    return async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials;
  };
  // From the front page, as anybody would.
  const digits = await newUser(browser), passkeys = await reader(digits);
  await digits.goto(server.url + '/');
  await digits.click('#have-account');
  await digits.fill('#pair-input', (await call('POST', '/api/pair', first, {})).code);
  await digits.click('#pair-submit');
  assert.equal(await arrived(digits), self);

  await roomReady(digits);
  await openPanel(digits, 'settings');
  await digits.click('#signins');
  await digits.click('#add-passkey');
  await digits.waitForSelector('#signin-list li');
  const finger = await newUser(browser);
  await reader(finger, await passkeys());
  await finger.goto(server.url + '/pair');
  await finger.click('#signin-passkey');
  assert.equal(await arrived(finger), self);

  const google = async started => {
    const { state, nonce } = started, base64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const text = base64({ alg: 'RS256', kid: 'one' }) + '.' + base64({ iss: 'https://accounts.google.com', aud: 'test-client', sub: 'an', email: 'an@example.com', nonce, exp: Date.now() / 1000 + 600 });
    return { state, token: text + '.' + sign('RSA-SHA256', Buffer.from(text), privateKey).toString('base64url') };
  };
  assert.equal((await call('POST', '/api/google/finish', first, await google(await call('POST', '/api/google/start', first, { app: true, add: true })))).status, 204);
  const signedIn = await call('POST', '/api/google/finish', null, await google(await call('POST', '/api/google/start', null, { app: true })));
  assert.equal((await call('GET', '/api/me', signedIn.token)).self, self);
  assert.deepEqual([digits.errors, finger.errors], [[], []]);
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
