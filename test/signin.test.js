// Signing in with a passkey (Chrome's virtual authenticator) and with Google
// (a stand-in for Google's pages). Needs Postgres, like accounts.test.js.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, randomUUID, sign } from 'node:crypto';
import { createServer } from 'node:http';
import { launch, newUser, openPanel, roomPath, roomReady, setMyName, startServer, until } from './helpers.js';

const database = process.env.TEST_DATABASE_URL;
const skip = database ? false : 'set TEST_DATABASE_URL to run sign-in tests';
const run = randomUUID().slice(0, 8);
const clientId = 'test-client';
let server, browser, google;
const pages = [];

// Google's two pages: one sends the person back with a code, the other trades it.
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const base64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
// The token that the phone's list of accounts gives the Android app.
function phoneToken(nonce, change = {}, key = privateKey) {
  const text = base64({ alg: 'RS256', kid: 'one' }) + '.' + base64({ iss: 'https://accounts.google.com', aud: clientId, sub: fake.sub, email: fake.sub + '@example.com', nonce, exp: Date.now() / 1000 + 600, ...change });
  return text + '.' + sign('RSA-SHA256', Buffer.from(text), key).toString('base64url');
}
const fake = { sub: '', change: {}, codes: new Map() };
function startGoogle() {
  const http = createServer(async (request, response) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname === '/keys') return response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'one', alg: 'RS256', use: 'sig' }] }));
    if (url.pathname === '/auth') {
      const asked = Object.fromEntries(url.searchParams);
      const back = new URL(asked.redirect_uri);
      const code = randomBytes(8).toString('hex');
      fake.codes.set(code, { ...asked, sub: fake.sub });
      back.search = new URLSearchParams(fake.sub ? { code, state: asked.state } : { error: 'access_denied', state: asked.state });
      return response.writeHead(302, { Location: back.href }).end();
    }
    let body = '';
    for await (const chunk of request) body += chunk;
    const sent = Object.fromEntries(new URLSearchParams(body));
    const asked = fake.codes.get(sent.code);
    fake.codes.delete(sent.code);
    const right = asked && sent.client_secret === 'test-secret' && sent.redirect_uri === asked.redirect_uri
      && createHash('sha256').update(sent.code_verifier).digest('base64url') === asked.code_challenge;
    if (!right) return response.writeHead(400).end();
    const claims = { iss: 'https://accounts.google.com', aud: clientId, sub: asked.sub, email: asked.sub + '@example.com', nonce: asked.nonce, exp: Date.now() / 1000 + 600, ...fake.change };
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify({ id_token: ['e30', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'x'].join('.') }));
  });
  return new Promise(resolve => http.listen(0, () => resolve({ url: 'http://localhost:' + http.address().port, stop: () => http.close() })));
}

before(async () => {
  if (!database) return;
  google = await startGoogle();
  server = await startServer({ env: {
    DATABASE_URL: database, GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: 'test-secret',
    GOOGLE_AUTH_URL: google.url + '/auth', GOOGLE_TOKEN_URL: google.url + '/token', GOOGLE_KEYS_URL: google.url + '/keys',
  } });
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.stop();
  google?.stop();
});

async function device(options) {
  const page = await newUser(browser, options);
  pages.push(page);
  return page;
}
// A fingerprint reader; passkeys made elsewhere can be put in, as a password manager's sync does.
async function reader(page, passkeys = []) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } });
  for (const credential of passkeys) await cdp.send('WebAuthn.addCredential', { authenticatorId, credential });
  return {
    passkeys: async () => (await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials,
    fail: () => cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false }),
  };
}
const stored = (page, key) => page.evaluate(name => localStorage.getItem('body-doubling:' + name), key);
const status = page => page.textContent('#pair-status');
async function room(page, name) {
  const path = roomPath();
  await page.goto(server.url + path);
  await roomReady(page);
  if (name) await setMyName(page, name);
  await until(page, 'an account', () => localStorage.getItem('body-doubling:token'));
  return path;
}
async function openSignIns(page) {
  await openPanel(page, 'settings');
  await page.click('#signins');
  await page.waitForSelector(':is(#account-hint:has-text("账号"), #signin-list li):visible');
}
async function addPasskey(page) {
  await openSignIns(page);
  await page.click('#add-passkey');
  await page.waitForSelector('#account-status:has-text("设置好了")');
}
const me = async page => (await fetch(server.url + '/api/me', { headers: { Authorization: 'Bearer ' + await stored(page, 'token') } })).json();

test('a passkey brings a new device to the same account', { skip }, async () => {
  const one = await device(), two = await device();
  const first = await reader(one);
  const path = await room(one, 'Ada ' + run);
  await addPasskey(one);
  assert.equal(await one.locator('#signin-list li').count(), 1);
  assert.equal(await one.isHidden('#signin-other'), true);

  await reader(two, await first.passkeys());
  const joined = await room(two); // it already has an account of its own, with a room
  await two.goto(server.url + '/pair');
  await two.click('#signin-passkey');
  await two.waitForURL(/\/r\//);
  assert.equal(await stored(two, 'self'), await stored(one, 'self'), 'the same person');
  assert.equal(await stored(two, 'name'), 'Ada ' + run);
  const codes = (await me(one)).rooms.map(({ code }) => '/r/' + code);
  assert.ok(codes.includes(path) && codes.includes(joined), 'rooms of both devices');
});

test('a passkey that was removed, or a failed fingerprint, signs nobody in', { skip }, async () => {
  const one = await device(), two = await device();
  const first = await reader(one);
  await room(one);
  await addPasskey(one);
  const passkeys = await first.passkeys();
  one.on('dialog', dialog => dialog.accept());
  await one.click('#signin-list button');
  await one.waitForSelector('#signin-other:not([hidden])');

  const second = await reader(two, passkeys);
  await two.goto(server.url + '/pair');
  await two.click('#signin-passkey');
  await two.waitForSelector('#pair-status:has-text("还没有连到")');
  await second.fail();
  await two.click('#signin-passkey');
  await two.waitForSelector('#pair-status:has-text("没有完成")');
  assert.equal(await stored(two, 'token'), null);
});

test('an answer from a passkey works only once', { skip }, async () => {
  const page = await device();
  await reader(page);
  await room(page);
  await addPasskey(page);
  await page.goto(server.url + '/pair');
  const sent = page.waitForRequest('**/api/signin/passkey');
  await page.click('#signin-passkey');
  const body = (await sent).postData();
  await page.waitForURL(/\/r\//);
  const again = await fetch(server.url + '/api/signin/passkey', { method: 'POST', body });
  assert.equal(again.status, 400);
});

test('signing in on someone else\'s browser leaves their account alone', { skip }, async () => {
  const hers = await device(), shared = await device();
  const herReader = await reader(hers);
  await room(hers, 'Bea ' + run);
  await addPasskey(hers);

  // He has a way to sign in, so his account can stand on its own.
  fake.sub = 'cal-' + run;
  const hisRoom = await room(shared, 'Cal ' + run);
  await openSignIns(shared);
  await shared.click('#add-google');
  await shared.waitForSelector('#notice.shown:has-text("已加上")');
  const hisSelf = await stored(shared, 'self');

  await reader(shared, await herReader.passkeys());
  await shared.goto(server.url + '/pair');
  await shared.click('#signin-passkey');
  await shared.waitForURL(/\/r\//);
  assert.equal(await stored(shared, 'self'), await stored(hers, 'self'));
  assert.equal(await stored(shared, 'name'), 'Bea ' + run);
  assert.ok(!(await me(hers)).rooms.some(({ code }) => '/r/' + code === hisRoom), 'his rooms did not come along');

  await shared.goto(server.url + '/pair');
  await shared.click('#signin-google');
  await shared.waitForURL(/\/r\//);
  assert.equal(await stored(shared, 'self'), hisSelf, 'he gets his own account back');
  const back = await me(shared);
  assert.equal(back.name, 'Cal ' + run);
  assert.deepEqual(back.rooms.filter(({ code }) => code !== back.pairing.home).map(({ code }) => '/r/' + code), [hisRoom]);
});

test('Google: a new account asks first, then signs other devices in', { skip }, async () => {
  fake.sub = 'dan-' + run;
  const one = await device(), two = await device(), three = await device();
  await one.goto(server.url + '/');
  await one.click('#have-account');
  await one.click('#signin-google');
  await one.waitForSelector('#google-first:visible');
  assert.equal(await stored(one, 'token'), null, 'no account before the answer');
  assert.ok(!one.url().includes('code='), 'the code is not left in the address');
  await one.click('#google-first');
  await until(one, 'an account', () => localStorage.getItem('body-doubling:token'));
  await one.waitForURL(/\/r\//);
  await room(one, 'Dan ' + run);
  await openSignIns(one);
  assert.match(await one.textContent('#signin-list'), new RegExp(fake.sub + '@example.com'));

  await two.goto(server.url + '/pair');
  await two.click('#signin-google');
  await two.waitForURL(/\/r\//);
  assert.equal(await stored(two, 'self'), await stored(one, 'self'));

  // Its own account, made by itself: Google that already opens another account is not taken over.
  await room(three);
  await openSignIns(three);
  await three.click('#add-google');
  await three.waitForSelector('#notice.shown:has-text("另一个")');
  assert.notEqual(await stored(three, 'self'), await stored(one, 'self'));
});

test('Google waits while the person signs in another way, and is then added', { skip }, async () => {
  const one = await device(), two = await device();
  const first = await reader(one);
  await room(one, 'Eve ' + run);
  await addPasskey(one);
  fake.sub = 'eve-' + run;
  await reader(two, await first.passkeys());
  await two.goto(server.url + '/pair');
  await two.click('#signin-google');
  await two.click('#google-have');
  await two.click('#signin-passkey');
  await two.waitForURL(/\/r\//);
  assert.equal(await stored(two, 'self'), await stored(one, 'self'));
  await openPanel(one, 'settings');
  await one.click('#signins');
  await one.waitForSelector('#signin-list li:nth-child(2)');
  assert.match(await one.textContent('#signin-list'), /eve-/);
});

test('Google: cancelling, a link from someone else and a wrong identity sign nobody in', { skip }, async () => {
  const page = await device();
  fake.sub = '';
  await page.goto(server.url + '/pair');
  await page.click('#signin-google');
  await page.waitForSelector('#pair-status:has-text("没有完成")');

  // Someone else's finished sign-in, sent as a link.
  fake.sub = 'mal-' + run;
  const { url } = await (await fetch(server.url + '/api/google/start', { method: 'POST', body: '{}' })).json();
  const link = (await fetch(url, { redirect: 'manual' })).headers.get('location');
  await page.goto(link);
  await page.waitForSelector('#pair-status:has-text("找不到")');

  for (const change of [{ aud: 'another-app' }, { nonce: 'another' }, { iss: 'https://example.com' }, { exp: 1 }]) {
    fake.change = change;
    await page.goto(server.url + '/pair');
    await page.click('#signin-google');
    await page.waitForSelector('#pair-status:has-text("没有登录成功")');
  }
  fake.change = {};
  assert.equal(await stored(page, 'token'), null);
});

test('the Android app offers only the code until it can do more', { skip }, async () => {
  for (const [agent, passkey] of [['NearoApp', false], ['NearoApp/2', false], ['NearoApp/3', true]]) {
    const page = await device({ userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile ' + agent });
    await page.goto(server.url + '/pair');
    await page.waitForLoadState('networkidle');
    assert.equal(await page.isVisible('#signin-passkey'), passkey, agent);
    assert.equal(await page.isVisible('#signin-google'), false, agent);
    assert.equal(await page.isVisible('#pair-input'), true, agent);
    await page.click('#pair-view [data-lang=en]');
    assert.equal(await page.textContent('#pair-view h1'), 'Sign in to Nearo');
  }
});

// A page in the Android app; answer(message) says what the app replies.
async function inApp(answer) {
  const page = await device({ userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile NearoApp/6' });
  await page.exposeFunction('appAnswers', answer);
  await page.addInitScript(() => {
    window.nearoSignIn = { async postMessage(text) { const data = await appAnswers(text); this.onmessage({ data }); } };
  });
  return page;
}

test('the Android app signs in with the phone\'s Google account', { skip }, async () => {
  fake.sub = 'fay-' + run;
  let change = {}, said = '';
  const phone = await inApp(message => {
    const [what, client, nonce] = message.split(' ');
    assert.deepEqual([what, client], ['google', clientId]);
    return said || 'token ' + phoneToken(nonce, change);
  });
  await phone.goto(server.url + '/pair');
  for (const [answer, message] of [['none', '没有完成'], ['failed', '没有登录成功']]) {
    said = answer;
    await phone.click('#signin-google');
    await phone.waitForSelector(`#pair-status:has-text("${message}")`);
  }
  said = '';
  await phone.click('#signin-google');
  await phone.click('#google-first');
  await phone.waitForURL(/\/r\//);
  await until(phone, 'an account', () => localStorage.getItem('body-doubling:token'));

  const web = await device(); // the same account as with Google's page in a browser
  await web.goto(server.url + '/pair');
  await web.click('#signin-google');
  await web.waitForURL(/\/r\//);
  assert.equal(await stored(web, 'self'), await stored(phone, 'self'));

  const other = await inApp(message => 'token ' + phoneToken(message.split(' ')[2])); // adds it to an account of its own
  await room(other);
  fake.sub = 'gus-' + run;
  await openSignIns(other);
  await other.click('#add-google');
  await other.waitForSelector('#signin-list:has-text("gus-")');
});

test('a token from the app counts only when Google signed it for this sign-in, once', { skip }, async () => {
  fake.sub = 'hal-' + run;
  const post = (path, body) => fetch(server.url + path, { method: 'POST', body: JSON.stringify(body) });
  const start = async () => (await post('/api/google/start', { app: true })).json();
  const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  for (const make of [nonce => phoneToken(nonce, {}, stranger), nonce => phoneToken(nonce, { aud: 'another-app' }), nonce => phoneToken(nonce, { iss: 'https://example.com' }), nonce => phoneToken(nonce, { exp: 1 }), () => phoneToken('another'),
    nonce => base64({ alg: 'none' }) + '.' + phoneToken(nonce).split('.')[1] + '.', () => 'nonsense']) {
    const { nonce, state } = await start();
    assert.equal((await post('/api/google/finish', { token: make(nonce), state })).status, 400);
  }
  const { nonce, state } = await start(), token = phoneToken(nonce);
  assert.equal((await post('/api/google/finish', { token, state })).status, 200);
  assert.equal((await post('/api/google/finish', { token, state })).status, 400);
});

test('the Android app scans the code on another device', { skip }, async () => {
  const one = await device();
  await room(one, 'Ivy ' + run);
  const { code } = await (await fetch(server.url + '/api/pair', { method: 'POST', headers: { Authorization: 'Bearer ' + await stored(one, 'token') } })).json();
  let answer = 'code';
  const phone = await inApp(message => { assert.equal(message, 'scan'); return answer; });
  await phone.goto(server.url + '/pair');
  await phone.click('#signin-scan');
  await phone.waitForSelector('#pair-status:has-text("不正确")'); // some other QR code
  answer = 'code ' + code;
  await phone.screenshot({ path: 'test-output/signin-app.png' });
  await phone.click('#signin-scan');
  await phone.waitForURL(/\/r\//);
  assert.equal(await stored(phone, 'self'), await stored(one, 'self'));
  await one.goto(server.url + '/pair');
  assert.equal(await one.isHidden('#signin-scan'), true);
});

test('no console errors', { skip }, () => {
  for (const page of pages) assert.deepEqual(page.errors, []);
});
