// Rhythms, counting up, following the hour, rounds that go on, and focusing with the friend.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { join } from 'node:path';
import { WebSocket } from 'ws';
import { cleanRhythm, cleanTurn, fitsHour, noTurn, quiet, restAfter, stateOf, stopAt, turnFor } from '../public/turns.js';
import { launch, newUser, openPanel, output, panelStill, roomPath, roomReady, shiftTurn, sleep, startFocus, startServer, toBreak, until } from './helpers.js';

const minute = 60_000;
let server, browser;
const users = [];
before(async () => { [server, browser] = await Promise.all([startServer(), launch()]); });
after(async () => { await browser?.close(); await server?.stop(); });
async function enter(path = roomPath(), options = {}) {
  const page = await newUser(browser, { viewport: { width: 393, height: 800 }, ...options });
  users.push(page);
  await page.goto(server.url + path);
  await roomReady(page);
  return page;
}
const state = (page, name) => until(page, name, name => document.getElementById('stage').dataset.state === name, name);
const openFocus = async page => { await page.click('#start'); await page.waitForSelector('#focus-panel:visible'); await panelStill(page); };
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:' + location.pathname)));

test('following the hour, the break is at the same time for everyone', () => {
  const at = text => new Date('2026-12-24T' + text).getTime();
  const stop = (rhythm, from) => new Date(stopAt(rhythm, at(from), true)).toTimeString().slice(0, 5);
  assert.equal(stop([50, 10], '15:20'), '15:50');
  assert.equal(stop([50, 10], '15:40'), '15:50');
  assert.equal(stop([50, 10], '15:41'), '16:50', 'never a focus of under 10 minutes');
  assert.equal(stop([25, 5], '15:20'), '15:55');
  assert.equal(stop([25, 5], '15:00'), '15:25');
  assert.equal(stopAt([50, 10], at('15:20'), false), at('16:10'));
  assert.equal(fitsHour([40, 10]), false);
  assert.equal(stopAt([40, 10], at('15:20'), true), at('16:00'), 'a rhythm that does not fit the hour starts now');
});

test('turns and rhythms from storage or the network are checked', () => {
  const now = Date.now();
  assert.deepEqual(cleanTurn({ end: now }, now), { end: now, up: 0, rest: 5 * minute, from: 0, act: 'write', own: null }, 'as an older page sends it');
  assert.equal(cleanTurn({ end: now + 200 * minute }, now), null);
  assert.equal(cleanTurn({ end: 'x' }, now), null);
  assert.equal(cleanTurn({ end: now, rest: 1e12 }, now).rest, 5 * minute);
  assert.ok(cleanTurn(turnFor([0, 0], now), now).up);
  assert.ok(cleanTurn(turnFor([120, 30], now), now));
  assert.deepEqual([[40, 10], [41, 10], [0, 5], null, [40, 60]].map(cleanRhythm), [[40, 10], null, null, null, null]);
  assert.deepEqual([10, 25, 40, 90].map(n => restAfter(n * minute) / minute), [5, 5, 8, 10]);
  const turn = { end: now, up: 0, rest: 10 * minute };
  assert.deepEqual([-1, 9 * minute, 10 * minute].map(ms => stateOf(turn, now + ms)), ['focus', 'break', 'idle']);
});

test('the music stops for short pauses and for the break', () => {
  const start = 1e12, at = (turn, minutes, how = {}) => quiet(turn, start + minutes * minute, { breaks: true, small: true, every: 14, stop: 1, ...how });
  const fifty = turnFor([50, 10], start, false), silent = (turn, how) => Array.from({ length: 60 }, (_, m) => m).filter(m => at(turn, m, how).until);
  assert.deepEqual(silent(fifty), [14, 29, 44, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59]);
  assert.deepEqual(silent(fifty, { breaks: false }), [14, 29, 44]);
  assert.deepEqual(silent(fifty, { small: false }), [50, 51, 52, 53, 54, 55, 56, 57, 58, 59]);
  assert.deepEqual(silent(turnFor([30, 5], start, false)), [14, 30, 31, 32, 33, 34], 'no pause right before the break');
  assert.equal(at(fifty, 14.5).until, start + 15 * minute);
  assert.equal(at(fifty, 15).next, start + 29 * minute);
  assert.deepEqual(silent({ ...fifty, from: 0 }, { breaks: false }), [], 'nobody said when it began');
  assert.deepEqual(silent(turnFor([0, 0], start), {}).slice(0, 3), [14, 29, 44]);
  assert.deepEqual(at(noTurn, 14), { until: 0, next: 0 });
});

test('a longer rhythm reaches the friend, who can focus along', async () => {
  const path = roomPath(), a = await enter(path), b = await enter(path);
  await openFocus(a);
  await a.click('[data-rhythm="1"]');
  await a.screenshot({ path: join(output, 'focus-panel-phone.png') });
  await a.click('[data-focus=go]');
  await state(a, 'focus');
  assert.match(await a.textContent('#timer'), /^(50:00|49:5\d)$/);
  await until(b, 'something to join', () => !document.getElementById('join').hidden);
  await openFocus(b);
  assert.equal(await b.getAttribute('[data-focus=friend]', 'aria-pressed'), 'true');
  assert.match(await b.textContent('[data-focus=left]'), /50/);
  await b.screenshot({ path: join(output, 'focus-panel-friend.png') });
  await b.click('[data-focus=go]');
  await until(a, 'together', () => !document.getElementById('together').hidden);
  assert.equal((await saved(b)).rest, 10 * minute, 'the same break, too');
});

test('counting up shows no time to the friend, and its break comes when you stop', async () => {
  const path = roomPath(), a = await enter(path), b = await enter(path);
  await openFocus(a);
  await a.click('[data-rhythm="2"]');
  assert.ok(await a.isDisabled('[data-focus=onHour]'));
  await a.click('[data-focus=go]');
  await state(a, 'focus');
  assert.match(await a.textContent('#timer'), /^00:0\d$/);
  await until(b, 'the friend focuses', () => [...document.querySelectorAll('.seat .status')].some(el => /专注中/.test(el.textContent)));
  assert.ok(await b.isHidden('#join'));
  assert.ok(await b.evaluate(() => [...document.querySelectorAll('.seat .left')].every(el => el.hidden)));
  await shiftTurn(a, { up: -40 * minute });
  assert.match(await a.textContent('#timer'), /^40:/);
  await a.click('#start');
  await state(a, 'break');
  assert.match(await a.textContent('#timer'), /^(08:00|07:5\d)$/);
});

test('your own rhythm is kept and can be changed', async () => {
  const page = await enter();
  await openFocus(page);
  await page.click('.rhythm-new');
  await page.click('[data-step=focus-more]');
  await page.click('[data-step=rest-more]');
  await page.click('[data-focus=own] .primary');
  assert.equal(await page.textContent('[data-rhythm="3"]'), '4515');
  await page.click('[data-focus=onHour]');
  await page.reload();
  await roomReady(page);
  await openFocus(page);
  assert.equal(await page.getAttribute('[data-rhythm="3"]', 'aria-pressed'), 'true');
  assert.equal(await page.getAttribute('[data-focus=onHour]', 'aria-checked'), 'true');
  await page.click('[data-rhythm="3"]');
  await page.click('[data-step=focus-less]');
  await page.screenshot({ path: join(output, 'focus-own-phone.png') });
  await page.click('[data-focus=own] .primary');
  assert.equal(await page.textContent('[data-rhythm="3"]'), '4015');
  assert.ok(await page.isDisabled('[data-focus=onHour]'), '55 minutes do not fit the hour');
});

test('stopping by mistake can be undone', async () => {
  const page = await enter();
  await startFocus(page);
  const { end } = await saved(page);
  await page.click('#start');
  await state(page, 'idle');
  await page.screenshot({ path: join(output, 'focus-undo-phone.png') });
  await page.click('#undo-stop');
  await state(page, 'focus');
  assert.equal((await saved(page)).end, end);
  assert.ok(await page.isHidden('#undo'));
});

test('the next round starts by itself only when asked to', async () => {
  const [on, off] = await Promise.all([enter(), enter()]);
  await openFocus(on);
  await on.click('[data-focus=next]');
  await on.click('[data-focus=go]');
  await startFocus(off);
  for (const page of [on, off]) { await state(page, 'focus'); await shiftTurn(page, { end: -5 * minute + 3000 }); }
  await state(on, 'focus');
  await state(off, 'idle');
  assert.match(await on.textContent('#timer'), /^(25:00|24:5\d)$/);
  await toBreak(on);
  assert.equal(await on.textContent('#start'), '开始下一轮');
});

test('on a wide screen the panel and the break are clear of the cabin', async () => {
  const page = await enter(undefined, { viewport: { width: 1280, height: 720 } });
  await openFocus(page);
  await page.screenshot({ path: join(output, 'focus-panel-desktop.png') });
  await page.click('[data-focus=go]');
  await state(page, 'focus');
  await toBreak(page);
  assert.ok(await page.isVisible('#more'));
  await page.screenshot({ path: join(output, 'focus-break-desktop.png') });
});

test('the server takes 120 minutes and refuses more', async () => {
  const path = roomPath(), watcher = await enter(path);
  const ws = new WebSocket(server.url.replace('http', 'ws') + path + '?id=' + 'a'.repeat(32));
  await new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); });
  const say = end => ws.send(JSON.stringify({ end, away: false, name: 'x' }));
  say(Date.now() + 121.5 * minute);
  await sleep(400);
  assert.ok(await watcher.isHidden('#join'));
  say(Date.now() + 119 * minute);
  await until(watcher, 'a long focus', () => !document.getElementById('join').hidden);
  ws.close();
});

test('no console errors', () => {
  for (const page of users) assert.deepEqual(page.errors, []);
});

test('what you do during a focus is picked before it, can change in the middle, and reaches the friend', async () => {
  const path = roomPath(), a = await enter(path), b = await enter(path);
  const bubble = (page, emoji) => until(page, 'the bubble ' + emoji, emoji => [...document.querySelectorAll('.bubble-emoji')].some(el => el.textContent === emoji), emoji);
  const recent = page => page.$$eval('[data-focus=acts] [data-status]', all => all.map(el => el.dataset.status + (el.ariaPressed === 'true' ? '!' : '')).join(' '));
  await openFocus(a);
  assert.equal(await recent(a), 'write! code read');
  await until(a, 'the pictures', () => [...document.querySelectorAll('[data-focus=acts] [data-status] .tile-picture')].every(tile => tile.querySelector('canvas')), null, 30_000);
  await a.screenshot({ path: join(output, 'focus-acts-phone.png') });
  // All of them, and back to the focus panel with the one picked.
  await a.click('#all-acts');
  await panelStill(a);
  await a.click('[data-group=daily]');
  assert.deepEqual(await a.$$eval('#status-row [data-status]', all => all.map(el => el.dataset.status)), ['walk', 'nap', 'eat', 'drink', 'cook'], 'not the ones that mean you stopped');
  await a.click('[data-group=work]');
  await a.screenshot({ path: join(output, 'focus-acts-all-phone.png') });
  await a.click('#status-row [data-status=knit]');
  await a.waitForSelector('#focus-panel:visible');
  assert.equal(await recent(a), 'knit! write code');
  await panelStill(a);
  await a.click('[data-focus=go]');
  await state(a, 'focus');
  assert.equal((await saved(a)).act, 'knit');
  await bubble(b, '🧶');
  // In the middle, in your own words.
  await openPanel(a, 'status');
  await a.click('#status-tab-own');
  await a.click('#own-new');
  await a.fill('#own-words', 'vibe coding');
  await a.press('#own-words', 'Enter');
  await bubble(b, '⌨️');
  assert.deepEqual((await saved(a)).own, { emoji: '⌨️', words: 'vibe coding' });
  assert.equal(await b.evaluate(() => [...document.querySelectorAll('.bubble-words')].some(el => el.textContent === 'vibe coding')), true);
  await a.reload();
  await roomReady(a);
  await state(a, 'focus');
  assert.equal((await saved(a)).act, 'custom', 'and it stays after a reload');
  assert.equal(await a.textContent('#now-label'), 'vibe coding');
  // Afterwards the status is what it was before.
  await toBreak(a);
  assert.equal(await a.textContent('#now-label'), '在这里');
});
