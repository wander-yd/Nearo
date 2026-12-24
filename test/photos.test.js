// Photos the paired two show each other for a day. Needs Postgres:
// set TEST_DATABASE_URL, otherwise the account tests are skipped.
import { after, before, test } from 'node:test';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { cleanJpeg } from '../jpeg.js';
import { launch, newUser, openPanel, output, pickStatus, roomReady, startServer, until } from './helpers.js';

const database = process.env.TEST_DATABASE_URL;
const skip = database ? false : 'set TEST_DATABASE_URL to run photo tests';
let server, browser, sql, jpeg, png;
const pages = [];

const part = (marker, text) => {
  const body = Buffer.from(text, 'latin1'), head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(body.length + 2, 2);
  return Buffer.concat([head, body]);
};
// The way a camera saves it: with the place, a comment and something after the end.
const secrets = ['GPS-SECRET', 'COMMENT-SECRET', 'TRAILING-SECRET'];
const fromCamera = plain => Buffer.concat([plain.subarray(0, 2), part(0xe1, 'Exif\0\0' + secrets[0]), part(0xfe, secrets[1]), part(0xe2, 'ICC_PROFILE\0colours'), plain.subarray(2), Buffer.from(secrets[2])]);

before(async () => {
  browser = await launch();
  const page = await browser.newPage();
  [jpeg, png] = (await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 2400; canvas.height = 1800;
    const pen = canvas.getContext('2d');
    const sky = pen.createLinearGradient(0, 0, 0, 1800);
    sky.addColorStop(0, '#8ec5e8'); sky.addColorStop(1, '#f6d8a8');
    pen.fillStyle = sky; pen.fillRect(0, 0, 2400, 1800);
    pen.fillStyle = '#5d8a57'; pen.beginPath(); pen.ellipse(1200, 1800, 1600, 600, 0, 0, 7); pen.fill();
    pen.fillStyle = '#fff3c4'; pen.beginPath(); pen.arc(1800, 420, 170, 0, 7); pen.fill();
    return ['image/jpeg', 'image/png'].map(type => canvas.toDataURL(type, .9).split(',')[1]);
  })).map(text => Buffer.from(text, 'base64'));
  await page.close();
  if (!database) return;
  server = await startServer({ env: { DATABASE_URL: database } });
  sql = new pg.Client({ connectionString: database });
  await sql.connect();
});
after(async () => {
  await browser?.close();
  await sql?.end();
  await server?.stop();
});

const hex32 = () => randomBytes(16).toString('hex');
let ip = '10.7.0.1';
async function call(method, path, body, token) {
  const raw = Buffer.isBuffer(body);
  const response = await fetch(server.url + path, {
    method,
    headers: { 'Content-Type': raw ? 'image/jpeg' : 'application/json', 'X-Forwarded-For': ip, ...(token && { Authorization: 'Bearer ' + token }) },
    ...(body && { body: raw ? body : JSON.stringify(body) }),
  });
  const bytes = Buffer.from(await response.arrayBuffer());
  const json = response.headers.get('content-type')?.includes('json');
  return { status: response.status, headers: response.headers, bytes, ...(json && JSON.parse(bytes)) };
}
async function person(name) {
  const { token } = await call('POST', '/api/account', { name, rooms: [], self: hex32() });
  const ask = (method, path, body) => call(method, path, body, token);
  return { token, ask, send: async (data = jpeg, id = randomUUID()) => ({ id, ...await ask('PUT', '/api/photos/' + id, data) }), list: async () => (await ask('GET', '/api/photos')).photos };
}
async function pair(a, b) {
  const { code } = await a.ask('POST', '/api/invite', {});
  return (await b.ask('POST', '/api/invite/accept', { code })).room;
}
async function two(address) {
  ip = address;
  const a = await person('Andrew'), b = await person('Ebby');
  return { a, b, room: await pair(a, b) };
}
const stored = async id => (await sql.query('SELECT 1 FROM photos WHERE id = $1', [id])).rowCount;

test('only the picture itself is kept of a photo', () => {
  const cleaned = cleanJpeg(fromCamera(jpeg));
  for (const secret of secrets) assert.equal(cleaned.includes(secret), false, secret);
  assert.equal(cleaned.includes('ICC_PROFILE'), true, 'the colours stay');
  assert.deepEqual(cleanJpeg(jpeg), jpeg, 'a clean one is left as it is');
  for (const bad of [png, Buffer.alloc(0), jpeg.subarray(0, 300), jpeg.subarray(0, -2), Buffer.from('<svg onload=alert(1)>')]) assert.equal(cleanJpeg(bad), null);
});

test('a photo reaches the paired one and nobody else', { skip }, async () => {
  const { a, b } = await two('10.7.0.2');
  const other = await person('Other'), others = await person('Others');
  await pair(other, others);
  const { id, status } = await a.send(fromCamera(jpeg));
  assert.equal(status, 204);
  assert.equal((await a.send(jpeg, id)).status, 204, 'sent again after a lost answer');
  const list = await b.list();
  assert.equal(list.length, 1);
  assert.deepEqual({ ...list[0], at: 0 }, { id, mine: false, seen: false, heart: false, wave: false, at: 0 });
  const got = await b.ask('GET', '/api/photos/' + id);
  assert.equal(got.headers.get('content-type'), 'image/jpeg');
  assert.equal(got.headers.get('cache-control'), 'no-store');
  for (const secret of secrets) assert.equal(got.bytes.includes(secret), false, secret);

  assert.equal((await call('GET', '/api/photos/' + id)).status, 401, 'no address works without the account');
  for (const stranger of [other, await person('Alone')]) {
    assert.deepEqual(await stranger.list(), []);
    assert.equal((await stranger.ask('GET', '/api/photos/' + id)).status, 404);
    assert.equal((await stranger.ask('POST', '/api/photos/' + id, { heart: true })).status, 404);
    await stranger.ask('DELETE', '/api/photos/' + id);
  }
  assert.equal(await stored(id), 1);

  assert.equal((await a.ask('POST', '/api/photos/' + id, { heart: true })).status, 404, 'not your own');
  assert.equal((await b.ask('POST', '/api/photos/' + id, {})).status, 204);
  assert.equal((await b.ask('POST', '/api/photos/' + id, { heart: true })).status, 204);
  await b.ask('DELETE', '/api/photos/' + id);
  assert.deepEqual((await a.list()).map(({ mine, seen, heart, wave }) => ({ mine, seen, heart, wave })), [{ mine: true, seen: true, heart: true, wave: false }]);
  await a.ask('DELETE', '/api/photos/' + id);
  assert.equal(await stored(id), 0);
});

test('photos go after a day and with the pairing', { skip }, async () => {
  const { a, b } = await two('10.7.0.3');
  const old = await a.send(), kept = await a.send();
  await sql.query("UPDATE photos SET created_at = now() - interval '24 hours 1 minute' WHERE id = $1", [old.id]);
  assert.deepEqual((await b.list()).map(photo => photo.id), [kept.id]);
  assert.equal((await b.ask('GET', '/api/photos/' + old.id)).status, 404);
  await b.send();
  assert.equal(await stored(old.id), 0, 'really deleted');
  assert.equal((await a.ask('DELETE', '/api/pairing')).status < 300, true);
  assert.equal(await stored(kept.id), 0);
  assert.equal((await b.ask('GET', '/api/photos/' + kept.id)).status, 404);
  assert.deepEqual({ ...await a.send(), headers: 0, bytes: 0, id: 0 }, { id: 0, status: 409, headers: 0, bytes: 0, problem: 'alone' });
});

test('what is not a photo, too big or too many is refused', { skip }, async () => {
  const { a } = await two('10.7.0.4');
  assert.equal((await a.send(png)).status, 400);
  assert.equal(await a.send(Buffer.alloc(3_000_000)).then(({ status }) => status, () => 413), 413);
  const small = cleanJpeg(jpeg);
  for (let i = 0; i < 20; i++) assert.equal((await a.send(small)).status, 204);
  assert.equal((await a.send(small)).problem, 'full');
});

// Two people in their home, in browsers of their own.
async function atHome(address, options = {}) {
  const both = await two(address);
  for (const who of [both.a, both.b]) {
    const page = await newUser(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, ...options });
    await page.addInitScript(token => localStorage.setItem('body-doubling:token', token), who.token);
    pages.push(page);
    who.page = page;
    await page.goto(server.url + '/r/' + both.room);
    await roomReady(page);
  }
  return both;
}
const photo = (name = 'a.jpg') => ({ name, mimeType: 'image/jpeg', buffer: fromCamera(jpeg) });
async function shoot(page, open) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), open()]);
  await chooser.setFiles(photo());
  await page.waitForSelector('#photo-view[data-mode=check]:visible');
}
const shot = (page, name) => page.screenshot({ path: join(output, 'photos-' + name + '.png') });

test('heading out, a photo, a look and a heart', { skip }, async () => {
  const { a: { page: mine }, b: { page: theirs, list } } = await atHome('10.7.0.5');
  await openPanel(mine, 'status');
  assert.equal(await mine.isVisible('#photo-out'), false);
  assert.equal(await mine.isVisible('.sheet-head [data-take]'), true);
  await pickStatus(mine, 'out');
  await openPanel(mine, 'status');
  await mine.waitForSelector('#photo-out:visible');
  await shot(mine, 'out');
  await shoot(mine, () => mine.click('#photo-out'));
  await shot(mine, 'check');
  // A lost connection keeps the photo, to send again.
  await mine.route('**/api/photos/*', route => route.abort(), { times: 1 });
  await mine.click('#photo-send');
  await until(mine, 'the reason', () => document.querySelector('#notice').textContent.includes('没发到'));
  assert.equal(await mine.isVisible('#photo-send'), true);
  await mine.click('#photo-send');
  await mine.waitForSelector('#photo-view', { state: 'hidden' });
  await theirs.waitForSelector('#photo-new:visible');
  await until(theirs, 'the small picture', () => document.querySelector('#photo-new img').naturalWidth === 1600);
  await theirs.waitForTimeout(400);
  await shot(theirs, 'new');
  await theirs.tap('#photo-new');
  await theirs.waitForSelector('#photo-view[data-mode=look]:visible');
  await until(theirs, 'the picture', () => document.querySelector('#photo-picture').naturalWidth === 1600);
  await shot(theirs, 'look');
  await theirs.tap('#photo-heart');
  await until(mine, 'the heart', () => document.querySelector('#notice').textContent.includes('❤️'));
  assert.deepEqual((await list()).map(({ seen, heart }) => [seen, heart]), [[true, true]]);
  await theirs.tap('#photo-next'); // the last one: back to the room
  await theirs.waitForSelector('#photo-view', { state: 'hidden' });
  assert.equal(await theirs.isVisible('#photo-new'), false);

  // Kept behind the picture on the wall.
  await openPanel(theirs, 'album');
  await until(theirs, 'the photo in the panel', () => document.querySelector('#photos button img')?.naturalWidth > 0);
  await shot(theirs, 'album');
  await openPanel(mine, 'album');
  await mine.click('#photos button');
  assert.equal(await mine.textContent('#photo-answers'), '看过了 ❤️');
  await shot(mine, 'answered');
  await mine.click('#photo-remove');
  await until(theirs, 'it to go', () => !document.querySelector('#photos button'));
  await mine.keyboard.press('Escape');
});

test('the picture on the wall opens the photos, and the album from there', { skip }, async () => {
  const { a: { page } } = await atHome('10.7.0.6');
  const asked = [];
  page.on('request', request => asked.push(request.url() + (request.postData() ?? '')));
  const link = 'https://drive.google.com/drive/folders/abcdefghijklmnop';
  await openPanel(page, 'album');
  await page.fill('#album-link', link);
  await page.press('#album-link', 'Enter');
  assert.equal(await page.getAttribute('#album', 'href'), null);
  await openPanel(page, 'album');
  assert.equal(await page.isVisible('#album-form'), false);
  assert.equal(await page.getAttribute('#album-open', 'href'), link);
  await page.click('#album-change');
  assert.equal(await page.isVisible('#album-form'), true);
  assert.equal(await page.locator('#photo-any').getAttribute('capture'), null, 'the gallery too');
  await shoot(page, () => page.click('.photo-add'));
  await page.click('#photo-close');
  assert.equal(asked.some(text => text.includes('abcdefghijklmnop')), false, 'the link stays here');
});

test('what the camera wrote never leaves the device, and other files are refused', { skip }, async () => {
  const { a: { page } } = await atHome('10.7.0.7');
  let sent;
  await page.route('**/api/photos/*', route => { sent = route.request().postDataBuffer(); return route.continue(); });
  await openPanel(page, 'status');
  await page.setInputFiles('#photo-camera', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no photo') });
  await until(page, 'the reason', () => document.querySelector('#notice').textContent.includes('打不开'));
  assert.equal(await page.isVisible('#photo-view'), false);
  await shoot(page, () => page.click('.sheet-head [data-take]'));
  await page.click('#photo-send');
  await page.waitForSelector('#photo-view', { state: 'hidden' });
  assert.ok(sent.length > 1000);
  for (const secret of [...secrets, 'Exif']) assert.equal(sent.includes(secret), false, secret);
});

test('a photo waits until the focus is over', { skip }, async () => {
  const { a, b: { page } } = await atHome('10.7.0.8');
  await page.click('#start');
  await until(page, 'the focus', () => document.querySelector('#stage').dataset.state === 'focus');
  await a.send();
  await page.waitForTimeout(700);
  assert.equal(await page.isVisible('#photo-new'), false);
  await page.click('#start');
  await page.waitForSelector('#photo-new:visible');
});

test('the first app cannot open a camera, so it only looks', { skip }, async () => {
  for (const [agent, can] of [['NearoApp', false], ['NearoApp/2', true]]) {
    const { a: { page } } = await atHome('10.7.1.' + agent.length, { userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/140.0 Mobile ' + agent });
    await openPanel(page, 'status');
    assert.equal(await page.isVisible('.sheet-head [data-take]'), can);
    await openPanel(page, 'album');
    assert.equal(await page.isVisible('#photos'), true);
    assert.equal(await page.isVisible('.photo-add'), can);
  }
});

test('no console errors', { skip }, () => {
  for (const page of pages) assert.deepEqual(page.errors, []);
});
