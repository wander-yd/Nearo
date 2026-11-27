// Room page layout on a phone and a desktop: captions fit, the room fills the
// width on a phone, your name is edited in your own caption, and breaks count down.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { launch, newUser, output, roomPath, setMyName, startServer, until } from './helpers.js';

let server, browser;
const users = [];
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const desktop = { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 };

before(async () => {
  server = await startServer();
  browser = await launch();
});

after(async () => {
  await browser?.close();
  await server?.stop();
});

async function user(options) {
  const page = await newUser(browser, options);
  users.push(page);
  return page;
}

// Elements whose content is wider than their box, or boxes wider than the page.
const overflowing = page => page.evaluate(() => {
  const width = document.documentElement.clientWidth;
  return [...document.querySelectorAll('#room-view *')].filter(el => {
    if (!el.getClientRects().length || el.closest('svg')) return false; // the room drawing is clipped by its frame
    const box = el.getBoundingClientRect();
    return box.right > width + 1 || (el.matches('.caption, .caption *') && el.scrollWidth > el.clientWidth + 1);
  }).map(el => el.id || String(el.className) || el.tagName);
});

test('on a phone, the room fills the width and long captions wrap', async () => {
  const path = roomPath();
  const a = await user(phone), b = await user(desktop);
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await setMyName(b, 'Ebby the very long friend name');
  await until(a, 'friend name', () => [...document.querySelectorAll('.seat strong')].some(el => el.textContent.startsWith('Ebby')));
  await b.close();
  await until(a, 'cat with offline friend', () => [...document.querySelectorAll('.seat .sub')].some(el => !el.hidden && el.textContent.includes('Ebby')), undefined, 15_000);

  const scene = await a.$eval('#scene', el => el.getBoundingClientRect().width);
  assert.ok(scene >= 390 - 2 * 16 - 1, 'scene width ' + scene);
  assert.deepEqual(await overflowing(a), []);
  for (const lang of ['zh', 'en']) {
    await a.screenshot({ path: join(output, `ui-phone-${lang}.png`), fullPage: true });
    if (lang === 'zh') await a.locator('.lang-toggle:visible').click();
  }
  assert.deepEqual(await overflowing(a), [], 'English too');
});

test('your name is edited in your own caption', async () => {
  const page = await user(desktop);
  await page.goto(server.url + roomPath());
  await page.waitForSelector('#room-view:not([hidden])');
  const inMine = await page.evaluate(() => {
    const label = document.querySelector('.my-name');
    const seat = label.closest('.seat');
    return seat && seat.querySelector('strong').hidden;
  });
  assert.equal(inMine, true, 'name input sits in my caption, replacing my name');
  await setMyName(page, 'Wander');
  await page.reload();
  assert.equal(await page.inputValue('#my-name'), 'Wander');
  await page.screenshot({ path: join(output, 'ui-desktop.png') });
});

test('a break counts down and offers to start focus early', async () => {
  const page = await user(desktop);
  await page.goto(server.url + roomPath());
  await page.waitForSelector('#room-view:not([hidden])');
  await page.click('#start');
  await until(page, 'focusing', () => document.getElementById('phase').textContent === '专注中');
  await page.click('#start');
  await until(page, 'on a break', () => document.getElementById('phase').textContent === '休息中');
  const timer = await page.textContent('#timer');
  assert.match(timer, /^0[45]:\d\d$/, 'break timer ' + timer);
  assert.equal(await page.textContent('#start'), '提早开始专注');
  await page.click('#start');
  await until(page, 'focusing again', () => document.getElementById('phase').textContent === '专注中');
});

test('no console errors', () => {
  for (const page of users) if (!page.isClosed()) assert.deepEqual(page.errors, []);
});
