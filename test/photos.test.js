// Photos the paired two show each other for a day, or longer when kept. Needs Postgres:
// set TEST_DATABASE_URL, otherwise the account tests are skipped.
import { after, before, test } from 'node:test';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { sealPhoto, toBase64 } from '../public/lock.js';
import { launch, newUser, openPanel, output, pickStatus, roomReady, startFocus, startServer, until } from './helpers.js';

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
// What the page does with its keys (public/lock.js), for a device that only sends.
async function newDevice() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  return toBase64(await crypto.subtle.exportKey('raw', pair.publicKey));
}
async function person(name) {
  const { token } = await call('POST', '/api/account', { name, rooms: [], self: hex32() });
  const ask = (method, path, body) => call(method, path, body, token);
  const key = await newDevice(), { id: device } = await ask('PUT', '/api/photo-device', { key });
  const look = (id = device) => ask('GET', '/api/photos?device=' + id);
  return {
    token, ask, device, key, look,
    async send(id = randomUUID(), words = 'hello') {
      const { devices } = await look();
      const picture = new Blob([jpeg]), sealed = await sealPhoto(id, { picture, small: picture.slice(0, 5000), words }, devices.length ? devices : [{ id: device, key }]);
      return { id, ...await ask('PUT', '/api/photos/' + id, Buffer.from(await sealed.arrayBuffer())) };
    },
    list: async () => (await look()).photos,
  };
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

test('a photo reaches the paired one, locked, and nobody else', { skip }, async () => {
  const { a, b } = await two('10.7.0.2');
  const other = await person('Other'), others = await person('Others');
  await pair(other, others);
  const { id, status } = await a.send();
  assert.equal(status, 204);
  assert.equal((await a.send(id, 'said better')).status, 204, 'sent again after a lost answer');
  const list = await b.list();
  assert.equal(list.length, 1);
  const { words, key, at, ...rest } = list[0];
  assert.deepEqual(rest, { id, mine: false, seen: false, heart: false, wave: false, kept: false, sealed: true, missing: [] });
  assert.equal(key.length, 168);
  // Nothing the server or its database holds can be looked at.
  const { rows: [row] } = await sql.query('SELECT data, small, words FROM photos WHERE id = $1', [id]);
  const got = await b.ask('GET', '/api/photos/' + id);
  assert.equal(got.headers.get('cache-control'), 'no-store');
  assert.deepEqual(got.bytes, row.data);
  assert.deepEqual((await b.ask('GET', '/api/photos/' + id + '/small')).bytes, row.small);
  for (const bytes of [row.data, row.small, row.words]) {
    for (const open of ['JFIF', 'said better', 'hello']) assert.equal(bytes.includes(open), false, open);
    assert.equal(bytes.includes(jpeg.subarray(1000, 1040)), false);
  }

  assert.equal((await call('GET', '/api/photos/' + id)).status, 401, 'no address works without the account');
  for (const stranger of [other, await person('Alone')]) {
    assert.deepEqual(await stranger.list(), []);
    assert.equal((await stranger.look(b.device)).photos.length, 0, 'not by naming another device either');
    for (const part of ['', '/small']) assert.equal((await stranger.ask('GET', '/api/photos/' + id + part)).status, 404);
    assert.equal((await stranger.ask('POST', '/api/photos/' + id, { heart: true })).status, 404);
    assert.equal((await stranger.ask('POST', '/api/photos/' + id, { kept: true })).status, 404);
    await stranger.ask('POST', '/api/photo-keys', [{ photo: id, device: stranger.device, key }]);
    await stranger.ask('DELETE', '/api/photos/' + id);
    assert.deepEqual((await a.look()).devices.map(device => device.id).sort(), [a.device, b.device].sort());
  }
  assert.equal(await stored(id), 1);
  assert.equal((await sql.query('SELECT 1 FROM photo_keys WHERE photo_id = $1', [id])).rowCount, 2);

  assert.equal((await a.ask('POST', '/api/photos/' + id, { heart: true })).status, 404, 'not your own');
  assert.equal((await b.ask('POST', '/api/photos/' + id, {})).status, 204);
  assert.equal((await b.ask('POST', '/api/photos/' + id, { heart: true })).status, 204);
  await b.ask('DELETE', '/api/photos/' + id);
  assert.deepEqual((await a.list()).map(({ mine, seen, heart, wave }) => ({ mine, seen, heart, wave })), [{ mine: true, seen: true, heart: true, wave: false }]);
  await a.ask('DELETE', '/api/photos/' + id);
  assert.equal(await stored(id), 0);
});

const older = (id, time = '24 hours 1 minute') => sql.query('UPDATE photos SET created_at = now() - $2::interval WHERE id = $1', [id, time]);
test('photos go after a day, kept ones with the pairing', { skip }, async () => {
  const { a, b } = await two('10.7.0.3');
  const old = await a.send(), kept = await a.send();
  assert.equal((await b.ask('POST', '/api/photos/' + kept.id, { kept: true })).status, 404, 'only its sender keeps it');
  assert.equal((await a.ask('POST', '/api/photos/' + kept.id, { kept: true })).status, 204);
  await older(old.id);
  await older(kept.id, '300 days');
  assert.deepEqual((await b.list()).map(photo => [photo.id, photo.kept]), [[kept.id, true]]);
  assert.equal((await b.ask('GET', '/api/photos/' + old.id)).status, 404);
  assert.equal((await a.ask('POST', '/api/photos/' + old.id, { kept: true })).status, 404, 'too late to keep');
  await b.send();
  assert.equal(await stored(old.id), 0, 'really deleted');
  assert.equal((await b.ask('GET', '/api/photos/' + kept.id)).status, 200);
  assert.equal((await a.ask('DELETE', '/api/pairing')).status, 204);
  assert.equal(await stored(kept.id), 0);
  assert.equal((await b.ask('GET', '/api/photos/' + kept.id)).status, 404);
  const { status, problem } = await a.send();
  assert.deepEqual([status, problem], [409, 'alone']);
});

test('what is not locked, too big or too many is refused', { skip }, async () => {
  const { a } = await two('10.7.0.4');
  for (const bad of [jpeg, png, Buffer.alloc(3), Buffer.from('\0\0\0\x02{}' + 'x'.repeat(40))]) assert.equal((await a.ask('PUT', '/api/photos/' + randomUUID(), bad)).status, 400);
  for (const key of ['', 'x', toBase64(new Uint8Array(65)), null]) assert.equal((await a.ask('PUT', '/api/photo-device', { key })).status, 400);
  for (const keys of [null, {}, [{}], [{ photo: randomUUID(), device: a.device, key: 'x' }]]) assert.equal((await a.ask('POST', '/api/photo-keys', keys ?? undefined)).status, 400);
  assert.equal(await a.ask('PUT', '/api/photos/' + randomUUID(), Buffer.alloc(3_000_000)).then(({ status }) => status, () => 413), 413);
  for (let i = 0; i < 20; i++) assert.equal((await a.send()).status, 204);
  assert.equal((await a.send()).problem, 'full');
  await a.ask('POST', '/api/photos/' + (await a.list())[0].id, { kept: true });
  assert.equal((await a.send()).status, 204, 'a kept one makes room');
});

test('a database from before the lock still shows its last photos', { skip }, async () => {
  const { a, b } = await two('10.7.0.9'), id = randomUUID();
  await sql.query('INSERT INTO photos (id, account_id, pairing_id, data) SELECT $1, account_id, pairing_id, $2 FROM photos WHERE id = $3', [id, jpeg, (await a.send()).id]);
  const found = (await b.list()).find(photo => photo.id === id);
  assert.equal(found.sealed, false);
  const got = await b.ask('GET', '/api/photos/' + id);
  assert.equal(got.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(got.bytes, jpeg);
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
  await mine.fill('#photo-say', '山上的风好大');
  await mine.press('#photo-say', 'Enter');
  await shot(mine, 'check');
  // A lost connection keeps the photo, to send again.
  await mine.route('**/api/photos/*', route => route.abort(), { times: 1 });
  await mine.click('#photo-send');
  await until(mine, 'the reason', () => document.querySelector('#notice').textContent.includes('没发到'));
  assert.equal(await mine.isVisible('#photo-send'), true);
  await mine.click('#photo-send');
  await mine.waitForSelector('#photo-view', { state: 'hidden' });
  await theirs.waitForSelector('#photo-new:visible');
  await until(theirs, 'the small picture', () => document.querySelector('#photo-new img').naturalWidth === 240);
  await theirs.waitForTimeout(400);
  await shot(theirs, 'new');
  await theirs.tap('#photo-new');
  await theirs.waitForSelector('#photo-view[data-mode=look]:visible');
  await until(theirs, 'the picture', () => document.querySelector('#photo-picture').naturalWidth === 1600);
  assert.equal(await theirs.textContent('#photo-words'), '山上的风好大');
  assert.equal(await theirs.isVisible('#photo-keep'), false, 'only its sender keeps it');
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
  // Kept: still there long after the day.
  await mine.click('#photo-keep');
  await mine.waitForSelector('#photo-keep[aria-pressed=true]');
  const [download] = await Promise.all([mine.waitForEvent('download'), mine.evaluate(() => { navigator.canShare = undefined; document.querySelector('#photo-save').click(); })]);
  assert.match(download.suggestedFilename(), /^nearo-[\d-]+\.jpg$/);
  // The Android app puts it among the phone's photos instead.
  const handed = await mine.evaluate(() => new Promise(resolve => {
    window.nearoSave = { postMessage: text => { delete window.nearoSave; resolve(JSON.parse(text)); } };
    document.querySelector('#photo-save').click();
  }));
  assert.equal(handed.name, download.suggestedFilename());
  assert.deepEqual([...Buffer.from(handed.photo, 'base64').subarray(0, 2)], [0xff, 0xd8]);
  await older((await list())[0].id, '40 days');
  for (const page of [mine, theirs]) {
    await page.reload();
    await roomReady(page);
    await openPanel(page, 'album');
    await until(page, 'the kept photo', () => document.querySelector('#photos-kept button img')?.naturalWidth === 240);
  }
  await shot(theirs, 'kept');
  await mine.click('#photos-kept button');
  await until(mine, 'the picture', () => document.querySelector('#photo-picture').naturalWidth === 1600);
  await shot(mine, 'kept-open');
  await mine.click('#photo-remove');
  assert.equal(await mine.isVisible('#photo-view'), true, 'asks once more');
  await mine.click('#photo-remove');
  await until(theirs, 'it to go', () => !document.querySelector('#photos-kept button'));
  await mine.keyboard.press('Escape');
});

test('a new device waits for an old one, which hands it the keys', { skip }, async () => {
  const { a, b, room } = await atHome('10.7.0.10');
  await openPanel(a.page, 'status');
  await shoot(a.page, () => a.page.click('.sheet-head [data-take]'));
  await a.page.click('#photo-send');
  await b.page.waitForSelector('#photo-new:visible');
  await a.page.context().close();
  await b.page.context().close();
  // Ebby's browser forgot everything but the account.
  const fresh = await newUser(browser, { viewport: { width: 390, height: 844 } });
  pages.push(fresh);
  await fresh.addInitScript(token => localStorage.setItem('body-doubling:token', token), b.token);
  await fresh.goto(server.url + '/r/' + room);
  await roomReady(fresh);
  await openPanel(fresh, 'album');
  await fresh.click('#photos button.locked');
  assert.equal(await fresh.textContent('#photo-words'), '等另一台能看的设备打开 Nearo');
  await shot(fresh, 'locked');
  await fresh.keyboard.press('Escape');
  assert.equal((await b.list())[0].seen, false, 'not seen yet');
});

test('keys pass from one open device to another', { skip }, async () => {
  const { a, b, room } = await atHome('10.7.0.11');
  await openPanel(a.page, 'status');
  await shoot(a.page, () => a.page.click('.sheet-head [data-take]'));
  await a.page.click('#photo-send');
  await b.page.waitForSelector('#photo-new:visible');
  const fresh = await newUser(browser, { viewport: { width: 390, height: 844 } });
  pages.push(fresh);
  await fresh.addInitScript(token => localStorage.setItem('body-doubling:token', token), b.token);
  await fresh.goto(server.url + '/r/' + room);
  await roomReady(fresh);
  await openPanel(fresh, 'album');
  await until(fresh, 'the opened photo', () => document.querySelector('#photos button:not(.locked) img')?.naturalWidth === 240);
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
  // The lock hides them from this test too, so look at the picture before it is locked.
  const drawn = Buffer.from(await page.evaluate(async () => Array.from(new Uint8Array(await (await fetch(document.querySelector('#photo-picture').src)).arrayBuffer()))));
  assert.equal(drawn.includes('JFIF'), true);
  for (const secret of [...secrets, 'Exif']) assert.equal(drawn.includes(secret), false, secret);
  await page.click('#photo-send');
  await page.waitForSelector('#photo-view', { state: 'hidden' });
  assert.ok(sent.length > 1000);
  for (const secret of [...secrets, 'Exif', 'JFIF']) assert.equal(sent.includes(secret), false, secret);
});

test('a photo waits until the focus is over', { skip }, async () => {
  const { a, b: { page } } = await atHome('10.7.0.8');
  await startFocus(page);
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
