// Account sync between linked devices. Needs Postgres: set TEST_DATABASE_URL,
// otherwise these tests are skipped. The tables are created by the server.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanLook } from '../public/looks.js';
import { launch, newUser, openPanel, roomPath, roomReady, seatLook, setMyName, startServer, until } from './helpers.js';

const database = process.env.TEST_DATABASE_URL;
const skip = database ? false : 'set TEST_DATABASE_URL to run account tests';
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

// A browser profile that keeps its storage when its pages close, like a device.
async function device() {
  const page = await newUser(browser);
  users.push(page);
  return page.context();
}
async function open(context, url) {
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', error => page.errors.push(error.message));
  users.push(page);
  await page.goto(server.url + url);
  return page;
}
// Links a second device to the first one's account, as the pair code flow does.
async function link(first, second) {
  const list = await open(first, '/?list');
  await list.click('#link-device');
  await list.waitForSelector('#pair-code:not([hidden])');
  const code = (await list.textContent('#pair-code')).replace(/\D/g, '');
  await list.close();
  const claim = await open(second, '/pair#' + code);
  await claim.waitForURL(/\/\?list/);
  await claim.close();
}
const ownSeat = page => page.evaluate(() => (/^(你|You)/.test(document.querySelector('.seat-0 strong').textContent) ? 0 : 1));

test('a linked device takes the account\'s look and personal link', { skip }, async () => {
  const one = await device(), two = await device();
  const room = await open(one, roomPath());
  await roomReady(room);
  await openPanel(room, 'look');
  await room.click('#look-panel [data-hair=long]');
  await room.click('[data-shirt="2"]');
  await room.close();
  await link(one, two);

  const self = async context => {
    const page = await open(context, '/?list');
    const id = await page.evaluate(() => localStorage.getItem('body-doubling:self'));
    await page.close();
    return id;
  };
  assert.equal(await self(two), await self(one), 'same person on both devices');
  const page = await open(two, roomPath());
  await roomReady(page);
  assert.equal(await seatLook(page, await ownSeat(page)), 'long #7fa6c9');
  // The page closes right after the change: the save has to outlive it (keepalive).
  await openPanel(page, 'look');
  await page.click('#look-panel [data-hair=short]');
  await page.click('[data-shirt="3"]');
  await page.close();
  const token = await (await open(one, '/?list')).evaluate(() => localStorage.getItem('body-doubling:token'));
  const saved = async () => (await (await fetch(server.url + '/api/me', { headers: { Authorization: 'Bearer ' + token } })).json()).look;
  for (let i = 0; i < 40 && (await saved())?.shirt !== 3; i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.deepEqual(cleanLook(await saved()), cleanLook({ ...await saved(), hair: 'short', shirt: 3 }), 'the account has the new look');

  const back = await open(one, roomPath());
  await roomReady(back);
  assert.equal(await seatLook(back, await ownSeat(back)), 'short #e0a066');
  await back.close();
});

test('whether a room name is automatic follows the account', { skip }, async () => {
  const one = await device(), two = await device(), friendDevice = await device();
  await link(one, two);
  const path = roomPath();
  const friend = await open(friendDevice, path);
  await setMyName(friend, '小明');

  let page = await open(one, path);
  await until(page, 'named after friend', () => document.getElementById('room-name').value === '小明');
  await page.close();

  const stored = async context => {
    await new Promise(resolve => setTimeout(resolve, 1000)); // let the last save reach the server
    const list = await open(context, '/?list');
    await list.waitForSelector('#rooms-view:not([hidden])'); // shown once the account has synced
    const room = await list.evaluate(p => JSON.parse(localStorage.getItem('body-doubling:rooms')).find(r => r.path === p), path);
    await list.close();
    return room;
  };
  assert.equal((await stored(two)).auto, true);
  page = await open(two, path);
  await setMyName(friend, '阿明');
  await until(page, 'follows the friend on the other device', () => document.getElementById('room-name').value === '阿明');
  await page.close();

  page = await open(one, path);
  await roomReady(page);
  await openPanel(page, 'menu');
  await page.fill('#room-name', '读书会');
  await page.press('#room-name', 'Enter');
  await page.waitForTimeout(500);
  await page.close();
  const room = await stored(two);
  assert.equal(room.auto, false);
  assert.equal(room.name, '读书会');
});

test('when saves arrive out of order, the last change wins', { skip }, async () => {
  const one = await device(), two = await device();
  await link(one, two);
  const path = roomPath();
  const page = await open(one, path);
  await roomReady(page);
  const token = await page.evaluate(() => localStorage.getItem('body-doubling:token'));
  const account = async () => (await fetch(server.url + '/api/me', { headers: { Authorization: 'Bearer ' + token } })).json();

  // Holds the first save of each kind until the second one has been answered.
  const holdFirst = async (url, change) => {
    let release, count = 0;
    const second = new Promise(resolve => { release = resolve; });
    const done = [];
    await page.route('**' + url, async route => {
      const first = ++count === 1;
      if (first) await second;
      const response = await route.fetch();
      await route.fulfill({ response });
      done.push(first ? 'first' : 'second');
      if (!first) release();
    });
    await change();
    for (let i = 0; i < 80 && done.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual(done, ['second', 'first'], url + ' saves were reordered');
    await page.unroute('**' + url);
  };

  await openPanel(page, 'look');
  await holdFirst('/api/me/look', async () => {
    await page.click('[data-shirt="1"]');
    await page.click('[data-shirt="3"]');
  });
  assert.equal((await account()).look.shirt, 3);

  await holdFirst('/api/me/name', async () => {
    await setMyName(page, '旧名字');
    await setMyName(page, '新名字');
  });
  assert.equal((await account()).name, '新名字');

  await holdFirst('/api/me/rooms', async () => {
    for (const name of ['旧房间', '新房间']) {
      await openPanel(page, 'menu');
      await page.fill('#room-name', name);
      await page.press('#room-name', 'Enter');
    }
  });
  assert.equal((await account()).rooms.find(room => '/r/' + room.code === path).name, '新房间');

  // Another page starts its own count, so its changes are not mistaken for old ones.
  const other = await open(two, path);
  await roomReady(other);
  await openPanel(other, 'look');
  await other.click('[data-shirt="0"]');
  for (let i = 0; i < 40 && (await account()).look.shirt !== 0; i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal((await account()).look.shirt, 0);
});

test('no console errors', { skip }, () => {
  for (const page of users) assert.deepEqual(page.errors, []);
});
