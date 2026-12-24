// Your own day: what counts, what stays empty, and the wheel behind the clock on the wall.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { catchUp, cleanSpans, midnight, totals } from '../public/day.js';
import { onRings } from '../public/day-wheel.js';
import { launch, newUser, openPanel, output, panelStill, pickStatus, roomPath, roomReady, startFocus, startServer, until } from './helpers.js';

const minute = 60_000, hour = 60 * minute;
const start = midnight(Date.now(), 9); // nine in the morning
const noTimer = { timerAt: () => null, turns: [] };

test('time adds up while the page is awake', () => {
  const spans = [];
  for (let i = 0; i < 10; i++) catchUp(spans, { since: start + i * 250, now: start + (i + 1) * 250, ...noTimer, status: 'here' });
  catchUp(spans, { since: start + 2500, now: start + 3000, ...noTimer, status: 'eat' });
  assert.deepEqual(spans, [['here', start, start + 2500], ['eat', start + 2500, start + 3000]]);
});

test('a phone in your pocket still counts for a status you picked, but not for being here, nor for a whole night', () => {
  const after = (silence, status) => { const spans = []; catchUp(spans, { since: start, now: start + silence, ...noTimer, status }); return [...totals(spans)]; };
  assert.deepEqual(after(40 * minute, 'eat'), [['eat', 40 * minute]]);
  assert.deepEqual(after(40 * minute, 'here'), []);
  assert.deepEqual(after(3 * hour, 'rest'), []);
  for (const left of ['sleep', 'out']) assert.deepEqual(after(8 * hour, left), [[left, 8 * hour]]);
});

test('a focus that ran on without the page counts to its end, then its break, then the status', () => {
  const end = start + 25 * minute, over = end + 5 * minute;
  const timerAt = time => (time < end ? 'focus' : time < over ? 'rest' : null), turns = [over, end];
  const after = silence => { const spans = []; catchUp(spans, { since: start, now: start + silence, timerAt, turns, status: 'phone' }); return spans; };
  assert.deepEqual(after(40 * minute), [['focus', start, end], ['rest', end, over], ['phone', over, start + 40 * minute]]);
  assert.deepEqual(after(5 * hour), [['focus', start, end], ['rest', end, over]]);
});

test('yesterday, the future and nonsense are dropped', () => {
  const today = midnight(start), now = start;
  assert.deepEqual(cleanSpans([['rest', today - hour, today + hour], ['eat', today + hour / 2, today + 2 * hour], null, ['x'], [1, 2, 3], ['cook', now - minute, now + hour], ['here', now + 1, now + 2]], now),
    [['rest', today, today + hour], ['eat', today + hour, today + 2 * hour], ['cook', now - minute, now]]);
  assert.deepEqual(cleanSpans('x', now), []);
});

test('morning is on the inner ring, afternoon on the outer one', () => {
  assert.deepEqual(onRings(midnight(start, 11), midnight(start, 13)), [{ ring: 0, a: 11, b: 12 }, { ring: 1, a: 0, b: 1 }]);
  assert.deepEqual(onRings(midnight(start, 0), midnight(start, 24)), [{ ring: 0, a: 0, b: 12 }, { ring: 1, a: 0, b: 12 }]);
  assert.deepEqual(onRings(midnight(start, 18), midnight(start, 21)), [{ ring: 1, a: 6, b: 9 }]);
});

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); await server?.stop(); });

test('the clock on the wall opens your day, and nothing about it leaves the browser', async () => {
  const page = await newUser(browser, { viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Singapore' });
  const sent = [];
  page.on('websocket', ws => ws.on('framesent', frame => sent.push(String(frame.payload))));
  page.on('request', request => sent.push(request.postData() ?? ''));
  await page.clock.install({ time: new Date('2026-12-24T13:00:00+08:00') });
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await pickStatus(page, 'eat');
  for (let i = 0; i < 12; i++) await page.clock.runFor(minute);
  await startFocus(page);
  await page.clock.fastForward(40 * minute); // the page slept through the rest of the focus and its break
  await page.clock.runFor(1000);
  await until(page, 'the clock on the wall', () => !document.querySelector('[data-object=clock]').hidden, undefined, 20_000);
  await page.click('[data-object=clock]');
  await page.waitForSelector('#day-panel:visible');
  await panelStill(page);
  const rows = () => page.$$eval('.day-list li', items => items.map(item => item.innerText.replace(/\s+/g, ' ').trim()));
  assert.deepEqual(await rows(), ['📖 专注 25 分钟', '🛋️ 休息 5 分钟', '🍜 吃东西 22 分钟']);
  await page.locator('.day-piece[aria-label^="专注"]').click(); // by name: on a slow machine a few seconds of being here come first
  assert.match(await page.textContent('.day-centre'), /📖25 分钟13:12–13:37/);
  await page.screenshot({ path: join(output, 'day-wheel.png') });

  await page.reload();
  await roomReady(page);
  await openPanel(page, 'menu');
  await page.click('#day');
  await page.waitForSelector('#day-panel:visible');
  assert.equal((await rows()).length, 3, 'kept after a reload');
  assert.ok(sent.some(text => text.includes('"status":"eat"')) && !sent.some(text => /spans|since/.test(text)));
  assert.deepEqual(page.errors, []);
});

test('going to sleep counts until you open the page again', async () => {
  const page = await newUser(browser);
  await page.clock.install({ time: new Date('2026-12-24T01:00:00') });
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await pickStatus(page, 'sleep');
  await page.clock.runFor(2000);
  const url = page.url();
  await page.goto('about:blank');
  await page.clock.setSystemTime(new Date('2026-12-24T09:00:00'));
  await page.goto(url);
  await roomReady(page);
  await openPanel(page, 'menu');
  await page.click('#day');
  assert.match(await page.textContent('.day-list'), /🌙 去睡觉(7 小时 59|8 小时)/);
  assert.deepEqual(page.errors, []);
});

test('the clock cannot be tapped once its wall is turned away, and a drag that starts on it only turns the room', async () => {
  const page = await newUser(browser, { viewport: { width: 800, height: 700 } });
  await page.goto(server.url + roomPath());
  await until(page, 'the clock', () => !document.querySelector('[data-object=clock]').hidden);
  const { x, y, width, height } = await page.locator('[data-object=clock]').boundingBox();
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + 60, y + height / 2, { steps: 4 });
  await page.mouse.up();
  assert.ok(await page.isHidden('#day-panel'));
  for (let i = 0; i < 3; i++) { await page.click('#turn-right'); await page.waitForTimeout(600); }
  await until(page, 'the clock gone with its wall', () => document.querySelector('[data-object=clock]').hidden);
  assert.deepEqual(page.errors, []);
});

test('a status you wrote yourself has its own row', async () => {
  const page = await newUser(browser);
  await page.addInitScript(() => localStorage.setItem('body-doubling:day', JSON.stringify({ since: new Date('2026-12-24T13:00').getTime(), spans: [
    ['custom:' + JSON.stringify({ emoji: '🎨', words: '画画 <b>' }), new Date('2026-12-24T00:00').getTime(), new Date('2026-12-24T13:00').getTime()],
  ] })));
  await page.clock.install({ time: new Date('2026-12-24T13:00:00') });
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await openPanel(page, 'menu');
  await page.click('#day');
  assert.match(await page.textContent('.day-list li'), /🎨 画画 <b>13 小时/);
  assert.deepEqual(page.errors, []);
});
