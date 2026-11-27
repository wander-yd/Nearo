// Account sync between linked devices. Needs Postgres: set TEST_DATABASE_URL,
// otherwise these tests are skipped. The tables are created by the server.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, newUser, roomPath, seatLook, setMyName, startServer, until } from './helpers.js';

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
  await room.waitForSelector('#room-view:not([hidden])');
  await room.click('#look');
  await room.click('[data-hair=long]');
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
  await page.waitForSelector('#room-view:not([hidden])');
  assert.equal(await seatLook(page, await ownSeat(page)), 'long #7fa6c9');
  // The page closes right after the change: the save has to outlive it (keepalive).
  await page.click('#look');
  await page.click('[data-hair=short]');
  await page.click('[data-shirt="3"]');
  await page.close();
  const token = await (await open(one, '/?list')).evaluate(() => localStorage.getItem('body-doubling:token'));
  const saved = async () => (await (await fetch(server.url + '/api/me', { headers: { Authorization: 'Bearer ' + token } })).json()).look;
  for (let i = 0; i < 40 && (await saved())?.shirt !== 3; i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.deepEqual(await saved(), { hair: 'short', shirt: 3 }, 'the account has the new look');

  const back = await open(one, roomPath());
  await back.waitForSelector('#room-view:not([hidden])');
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
    const list = await open(context, '/?list');
    await list.waitForTimeout(1000);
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
  await page.waitForSelector('#room-view:not([hidden])');
  await page.fill('#room-name', '读书会');
  await page.press('#room-name', 'Enter');
  await page.waitForTimeout(500);
  await page.close();
  const room = await stored(two);
  assert.equal(room.auto, false);
  assert.equal(room.name, '读书会');
});

test('no console errors', { skip }, () => {
  for (const page of users) assert.deepEqual(page.errors, []);
});
