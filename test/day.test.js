// Your own day: what counts, what stays empty, and the wheel behind the clock on the wall.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { catchUp, cleanSpans, midnight, since, totals } from '../public/day.js';
import { calm, onRings } from '../public/day-wheel.js';
import { launch, newUser, openPanel, output, panelStill, pickStatus, roomPath, roomReady, startFocus, startServer, until } from './helpers.js';

const minute = 60_000, hour = 60 * minute;
const start = midnight(Date.now()) + 9 * hour; // nine in the morning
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

test('what is older than a day, the future and nonsense are dropped', () => {
  const now = start, dayAgo = now - 24 * hour;
  assert.deepEqual(cleanSpans([['out', dayAgo - 2 * hour, dayAgo - hour], ['rest', dayAgo - hour, dayAgo + hour], ['eat', dayAgo + hour / 2, dayAgo + 2 * hour], null, ['x'], [1, 2, 3], ['cook', now - minute, now + hour], ['here', now + 1, now + 2]], now),
    [['rest', dayAgo, dayAgo + hour], ['eat', dayAgo + hour, dayAgo + 2 * hour], ['cook', now - minute, now]]);
  assert.deepEqual(cleanSpans('x', now), []);
});

test('the day is on the inner ring, the night on the outer one', () => {
  const at = h => { const date = new Date(start); return new Date(date.getFullYear(), date.getMonth(), date.getDate(), h).getTime(); };
  assert.deepEqual(onRings(at(9), at(12)), [{ ring: 0, start: at(9), end: at(12) }]);
  assert.deepEqual(onRings(at(1), at(8)), [{ ring: 1, start: at(1), end: at(6) }, { ring: 0, start: at(6), end: at(8) }]);
  assert.deepEqual(onRings(at(17), at(31)).map(({ ring, end }) => [ring, end]), [[0, at(18)], [1, at(30)], [0, at(31)]]);
});

test('short breaks inside one thing are drawn as part of it, and only recent time counts', () => {
  const m = n => start + n * minute, focus = [['focus', m(0), m(25)], ['rest', m(25), m(30)], ['focus', m(30), m(55)]];
  assert.deepEqual(calm([...focus, ['rest', m(55), m(80)], ['focus', m(80), m(90)]]), [['focus', m(0), m(55)], ['rest', m(55), m(80)], ['focus', m(80), m(90)]]);
  assert.equal(focus[0][2], m(25), 'the record itself stays');
  assert.deepEqual(since(focus, m(27)), [['rest', m(27), m(30)], ['focus', m(30), m(55)]]);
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
  const rows = () => page.$$eval('.day-list button', items => items.map(item => item.innerText.replace(/\s+/g, ' ').trim()));
  assert.deepEqual(await rows(), ['📖 专注 0:25', '🍜 吃东西 0:22', '🛋️ 休息 0:05']);
  await page.locator('.day-piece[aria-label^="专注"]').click(); // by name: on a slow machine a few seconds of being here come first
  assert.match(await page.textContent('.day-middle'), /📖25 分钟13:12–13:37/);
  await page.screenshot({ path: join(output, 'day-wheel.png') });

  await page.click('[data-view=rings]');
  assert.equal((await rows()).length, 3);
  await page.click('.day-list button >> nth=0');
  assert.match(await page.textContent('.day-middle'), /📖25 分钟专注/);

  await page.reload();
  await roomReady(page);
  await openPanel(page, 'menu');
  await page.click('#day');
  await page.waitForSelector('#day-panel:visible');
  assert.equal(await page.getAttribute('[data-view=rings]', 'aria-pressed'), 'true', 'the view is remembered');
  assert.equal((await rows()).length, 3, 'kept after a reload');
  await page.click('[data-view=bars]');
  assert.deepEqual(await page.$$eval('.day-list li', items => items.map(item => item.title + ' ' + item.querySelector('strong').textContent)), ['专注 0:25', '吃东西 0:22', '休息 0:05']);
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
  assert.match(await page.textContent('.day-list'), /🌙去睡觉(7:59|8:00)/);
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
  await page.waitForTimeout(120); // held still before letting go, or the room spins on, further on some runs than on others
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
  assert.match(await page.textContent('.day-list button'), /🎨画画 <b>(11:59|12:00)/);
  assert.deepEqual(page.errors, []);
});

test('midnight does not empty the clock, and what happened a day ago is gone', async () => {
  const page = await newUser(browser), at = text => new Date(text).getTime();
  await page.addInitScript(spans => localStorage.setItem('body-doubling:day', JSON.stringify({ since: spans.at(-1)[2], spans })), [
    ['cook', at('2026-12-23T22:00'), at('2026-12-23T23:00')], ['phone', at('2026-12-24T12:00'), at('2026-12-24T13:00')], ['eat', at('2026-12-24T22:00'), at('2026-12-24T23:00')],
  ]);
  await page.clock.install({ time: new Date('2026-12-25T01:30:00') });
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await openPanel(page, 'menu');
  await page.click('#day');
  const kinds = () => page.$$eval('.day-list button', items => items.map(item => item.dataset.kind).sort());
  assert.deepEqual(await kinds(), ['eat']);
  await page.click('[data-view=rings]');
  assert.deepEqual(await kinds(), ['eat', 'phone']);
  assert.deepEqual(page.errors, []);
});
