// The picture on the wall that opens a person's own Google Drive folder or Google Photos album. Its link
// is private: it stays in this browser and is never sent anywhere by Nearo.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { cleanAlbum } from '../public/album.js';
import { closePanel, launch, newUser, openPanel, output, roomPath, roomReady, startFocus, startServer, until } from './helpers.js';

let server, browser;
const folder = 'https://drive.google.com/drive/folders/1AbC_secret-Folder';
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };

before(async () => {
  server = await startServer();
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.stop();
});

// A person in a room, with everything Nearo sends collected in page.sent. Google is never really contacted.
async function user(path = roomPath(), options) {
  const page = await newUser(browser, options);
  page.sent = [];
  await page.context().route('https://drive.google.com/**', route => route.fulfill({ body: 'drive' }));
  page.on('request', request => page.sent.push(request.url() + ' ' + JSON.stringify(request.headers()) + (request.postData() ?? '')));
  page.on('websocket', socket => socket.on('framesent', ({ payload }) => page.sent.push(String(payload))));
  await page.addInitScript(() => { window.keepControls = true; });
  await page.goto(server.url + path);
  await roomReady(page);
  await page.waitForSelector('#scene[data-drawn]');
  return page;
}
async function save(page, text) {
  await openPanel(page, 'album');
  await page.fill('#album-link', text);
  await page.press('#album-link', 'Enter');
}
// Middle of the picture on the wall.
const middle = async (page, selector) => {
  const { x, y, width, height } = await page.locator(selector).boundingBox();
  return [x + width / 2, y + height / 2];
};

test('only a Google Drive folder counts as an album', () => {
  assert.equal(cleanAlbum(folder), folder);
  assert.equal(cleanAlbum('  ' + folder + '?usp=drive_link\n'), folder);
  assert.equal(cleanAlbum('Our photos: ' + folder + '?usp=sharing'), folder);
  assert.equal(cleanAlbum('https://drive.google.com/drive/u/1/folders/abc'), 'https://drive.google.com/drive/u/1/folders/abc');
  assert.equal(cleanAlbum('https://drive.google.com/drive/mobile/folders/abc'), 'https://drive.google.com/drive/folders/abc');
  assert.equal(cleanAlbum(folder + '?resourcekey=0-x_Y&usp=sharing'), folder + '?resourcekey=0-x_Y');
  for (const bad of [null, '', 'photos', 'javascript:alert(1)//' + folder.slice(8), 'http://drive.google.com/drive/folders/abc', 'https://drive.google.com.evil.example/drive/folders/abc',
    'https://drive.google.com:8443/drive/folders/abc', 'https://evil.example/drive/folders/abc', 'https://drive.google.com/file/d/abc/view', 'https://drive.google.com/drive/my-drive']) {
    assert.equal(cleanAlbum(bad), '', String(bad));
  }
});

test('a Google Photos album counts too', () => {
  const short = 'https://photos.app.goo.gl/AbC123xYz', long = 'https://photos.google.com/share/AF1Qip_a-B?key=c2VjcmV0';
  assert.equal(cleanAlbum(short), short);
  assert.equal(cleanAlbum('See our album! ' + short + '?utm=1'), short);
  assert.equal(cleanAlbum(long + '&pli=1'), long);
  assert.equal(cleanAlbum('https://photos.google.com/u/0/album/AF1Qip_a-B'), 'https://photos.google.com/u/0/album/AF1Qip_a-B');
  for (const bad of ['https://photos.app.goo.gl/', 'https://goo.gl/abc', 'https://other.app.goo.gl/abc', 'http://photos.app.goo.gl/abc', 'https://photos.google.com/', 'https://photos.google.com/settings',
    'https://photos.google.com.evil.example/share/abc', 'https://photos.app.goo.gl@evil.example/abc']) {
    assert.equal(cleanAlbum(bad), '', bad);
  }
});

test('the first tap asks for the link, the next one opens the folder', async () => {
  const page = await user(roomPath(), phone);
  await page.touchscreen.tap(...await middle(page, '#album-first'));
  await page.waitForSelector('#album-panel:visible');
  assert.equal(await page.isVisible('#album-open'), false, 'nothing to open yet');
  await page.screenshot({ path: join(output, 'album-panel-phone.png') });
  await page.fill('#album-link', 'https://example.com/');
  await page.press('#album-link', 'Enter');
  assert.notEqual(await page.textContent('#album-message'), '', 'says what is wrong');
  assert.equal(await page.isVisible('#album-panel'), true);
  await page.fill('#album-link', folder + '?usp=sharing');
  await page.press('#album-link', 'Enter');
  await page.waitForSelector('#album-panel', { state: 'hidden' });

  const opens = page.context().waitForEvent('page');
  await page.tap('#album'); // not by position: the room may still be moving back after the panel
  const drive = await opens;
  await drive.waitForURL(folder);
  assert.equal(await drive.evaluate(() => window.opener), null);
  await drive.close();
  assert.equal(await page.evaluate(() => document.getElementById('stage').classList.contains('awake')), true, 'the buttons stay');

  await page.reload();
  await roomReady(page);
  assert.equal(await page.getAttribute('#album', 'href'), folder, 'kept in this browser');
  await openPanel(page, 'album');
  await page.click('#album-remove');
  assert.equal(await page.getAttribute('#album', 'href'), null);
  assert.equal(await page.evaluate(() => Object.values(localStorage).some(value => value.includes('secret-Folder'))), false);
  assert.deepEqual(page.errors, []);
});

test('the link is never sent to the server or the friend', async () => {
  const path = roomPath(), page = await user(path), friend = await user(path);
  await save(page, folder);
  await startFocus(page);
  await page.click('#start');
  await page.reload();
  await roomReady(page);
  await until(friend, 'the friend to be back', () => document.querySelector('.seat.wavable'));
  assert.ok(page.sent.length > 5);
  assert.equal(page.sent.some(text => text.includes('secret-Folder')), false);
  assert.equal((await friend.content()).includes('secret-Folder'), false);
  assert.equal(await friend.getAttribute('#album', 'href'), null, 'each person has their own');
});

test('a Google Photos link can be saved and opened, and is never sent', async () => {
  const page = await user(), photos = 'https://photos.app.goo.gl/secretAlbum1';
  await page.context().route('https://photos.app.goo.gl/**', route => route.fulfill({ body: 'photos' }));
  await save(page, photos);
  await page.waitForSelector('#album-panel', { state: 'hidden' });
  const opens = page.context().waitForEvent('page');
  await page.click('#album'); // not by position: the room is still moving back from beside the panel
  await (await opens).waitForURL(photos);
  assert.equal(page.sent.some(text => text.includes('secretAlbum1')), false);
});

test('a drag, a hidden screen or a wall turned away never opens the folder', async () => {
  const page = await user(), opened = [];
  await save(page, folder);
  await page.waitForSelector('#album-panel', { state: 'hidden' });
  await page.reload(); // the room stands still again, so the position below is right
  await roomReady(page);
  await page.waitForSelector('#scene[data-drawn]');
  page.context().on('page', other => opened.push(other));
  const [x, y] = await middle(page, '#album');
  await page.evaluate(() => document.getElementById('stage').classList.remove('awake'));
  await page.mouse.click(x, y);
  assert.equal(await page.evaluate(() => document.getElementById('stage').classList.contains('awake')), true, 'the first tap brings the buttons back');
  // Out and back again, so the button is let go over the picture itself.
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y, { steps: 4 });
  await page.mouse.move(x, y, { steps: 4 });
  await page.mouse.up();
  await page.click('#turn-left');
  await page.click('#turn-left');
  await page.waitForSelector('#album', { state: 'hidden' });
  await openPanel(page, 'album');
  assert.equal(await page.isVisible('#album-open'), true, 'the menu still opens it');
  await closePanel(page);
  await openPanel(page, 'look');
  assert.equal(await page.isVisible('#album'), false);
  assert.equal(opened.length, 0);
});
