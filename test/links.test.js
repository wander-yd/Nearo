// Personal links (/f/...), the welcome page and old room links.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, newUser, openPanel, roomPath, roomReady, startServer } from './helpers.js';

let server, browser;
const users = [];
const user = async () => {
  const page = await newUser(browser, { permissions: ['clipboard-read', 'clipboard-write'] });
  users.push(page);
  return page;
};
const clipboard = page => page.evaluate(() => navigator.clipboard.readText());
// Copies the page's own personal link from inside a room.
async function linkOf(page) {
  await openPanel(page, 'settings');
  await page.click('#invite');
  await page.waitForFunction(() => /已复制|copied/.test(document.getElementById('notice').textContent));
  return clipboard(page);
}

before(async () => {
  server = await startServer();
  browser = await launch();
});

after(async () => {
  await browser?.close();
  await server?.stop();
});

test('a first visit shows the welcome page with the personal link', async () => {
  const page = await user();
  await page.goto(server.url + '/');
  await page.waitForSelector('#own-link:not([hidden])');
  assert.equal(new URL(page.url()).pathname, '/');
  assert.equal(await page.textContent('#own-link h2'), '欢迎来到 Nearo');
  assert.match(await page.inputValue('#own-link-input'), /\/f\/[a-f0-9]{16}$/);
  await page.click('#link-view [data-lang=en]');
  assert.equal(await page.textContent('#own-link h2'), 'Welcome to Nearo');
  assert.equal(await page.textContent('#solo'), 'Focus on my own first');
  await page.click('#link-view [data-lang=zh]');

  await page.click('#solo');
  await page.waitForURL(/\/r\/[a-f0-9]{24}$/);
  await roomReady(page); // by then the room is in the list
  const room = page.url();
  await page.goto(server.url + '/');
  await page.waitForURL(room);
});

test('two people always share one room, whoever opens whose link', async () => {
  const a = await user(), b = await user(), c = await user();
  await a.goto(server.url + roomPath());
  const linkA = await linkOf(a);
  assert.match(linkA, /\/f\/[a-f0-9]{16}$/);

  await b.goto(linkA);
  await b.waitForURL(/\/r\//);
  const room = b.url();
  await b.goto(linkA);
  await b.waitForURL(/\/r\//);
  assert.equal(b.url(), room, 'opening the same link again');
  await roomReady(b); // it lists its room while starting
  const rooms = await b.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:rooms')).map(entry => entry.path));
  assert.deepEqual(rooms, [new URL(room).pathname], 'the room is listed once');

  const linkB = await linkOf(b);
  await a.goto(linkB);
  await a.waitForURL(/\/r\//);
  assert.equal(a.url(), room, 'A opening B\'s link');

  await c.goto(linkA);
  await c.waitForURL(/\/r\//);
  assert.notEqual(c.url(), room, 'a third person gets another room');
});

test('opening your own link shows it instead of a room', async () => {
  const page = await user();
  await page.goto(server.url + roomPath());
  const link = await linkOf(page);
  await page.goto(link);
  await page.waitForSelector('#own-link:not([hidden])');
  assert.equal(page.url(), link);
  assert.equal(await page.textContent('#own-link h2'), '这是你的链接');
  assert.equal(await page.inputValue('#own-link-input'), link);
  assert.ok(await page.isHidden('#solo'));
  await page.click('#own-link-copy');
  await page.waitForFunction(() => /已复制/.test(document.getElementById('link-message').textContent));
  assert.equal(await clipboard(page), link);
});

test('old /r/ links still open their room, and the room list copies the link', async () => {
  const page = await user();
  const room = server.url + roomPath();
  await page.goto(room);
  await roomReady(page);
  const link = await linkOf(page);
  await page.goto(server.url + '/?list');
  assert.equal(await page.textContent('#list-new-room'), '复制我的链接');
  await page.click('#list-new-room');
  await page.waitForFunction(() => /已复制/.test(document.getElementById('list-notice').textContent));
  assert.equal(await clipboard(page), link);
  await page.goto(room);
  assert.equal(page.url(), room);
  assert.ok(await page.isVisible('#room-view'));
  assert.equal(await page.locator('#new-room').count(), 0, 'no New room button');
});

test('the same pair keeps its room after a server restart', async () => {
  const a = await user(), b = await user();
  await a.goto(server.url + roomPath());
  const linkA = await linkOf(a);
  await b.goto(linkA);
  await b.waitForURL(/\/r\//);
  const room = new URL(b.url()).pathname;
  await server.stop();
  server = await startServer({ port: server.port });
  await b.goto(linkA);
  await b.waitForURL(/\/r\//);
  assert.equal(new URL(b.url()).pathname, room);
});

test('no console errors', () => {
  for (const page of users) assert.deepEqual(page.errors, []);
});
