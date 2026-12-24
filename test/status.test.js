// Statuses and being together without a timer: your status reaches the friend
// and the room list, how long it has lasted stays on your own screen, and the
// clock shows only during a focus and its break.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { launch, mySeat, newUser, output, roomPath, roomReady, setMyName, startServer, until } from './helpers.js';

let server, browser;
const users = [];
const user = async options => { const page = await newUser(browser, options); users.push(page); return page; };
const friendHere = page => until(page, 'friend online', () => document.querySelectorAll('.seat.wavable').length === 1);
const statusIs = (page, seat, text) => until(page, 'status ' + text, ([i, text]) =>
  document.getElementById('seat' + i + '-status').textContent === text, [seat, text]);
const pick = (page, kind) => page.click(`[data-status=${kind}]`);

before(async () => {
  server = await startServer();
  browser = await launch();
});

after(async () => {
  await browser?.close();
  await server?.stop();
});

test('a status reaches the friend and the room list, without how long it has lasted', async () => {
  const path = roomPath();
  const a = await user(), b = await user();
  const received = [];
  b.on('websocket', ws => ws.on('framereceived', frame => received.push(String(frame.payload))));
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  await setMyName(a, '小明');
  const seat = await mySeat(a);

  for (const [kind, label, emoji, pose] of [
    ['rest', '休息', '🛋️', 'idle'], ['eat', '吃东西', '🍜', 'idle'], ['cook', '煮饭', '🍲', 'idle'], ['phone', '玩手机', '📱', 'phone'], ['laptop', '用电脑', '💻', 'idle'],
  ]) {
    await pick(a, kind);
    assert.equal(await a.getAttribute(`[data-status=${kind}]`, 'aria-pressed'), 'true');
    for (const page of [a, b]) {
      await statusIs(page, seat, label);
      assert.equal(await page.textContent(`#seat${seat}-scene .bubble-emoji`), emoji);
      assert.equal(await page.getAttribute(`#seat${seat}-scene`, 'data-state'), pose);
    }
  }

  // 12 minutes ago: shown to A after a reload, never to B.
  await a.evaluate(() => {
    const status = JSON.parse(localStorage.getItem('body-doubling:status'));
    localStorage.setItem('body-doubling:status', JSON.stringify({ ...status, since: Date.now() - 12.5 * 60_000 }));
  });
  await a.reload();
  await statusIs(a, seat, '用电脑');
  assert.equal(await a.textContent(`#seat${seat}-left`), '12 分钟');
  await friendHere(b);
  await statusIs(b, seat, '用电脑');
  assert.ok(await b.isHidden(`#seat${seat}-left`), 'the friend sees no minutes');
  assert.ok(received.length && !received.some(text => text.includes('since')), 'and the server does not send them');

  await b.goto(server.url + '/?list');
  await until(b, 'status in the room list', () => document.querySelector('#room-list .presence')?.textContent === '小明 在线 · 用电脑');
  await pick(a, 'here');
  await until(b, 'plain presence', () => document.querySelector('#room-list .presence')?.textContent === '小明 在线', undefined, 15_000);
});

test('what someone said before leaving stays with the one who is still here', async () => {
  const path = roomPath(), a = await user(), b = await user();
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  await setMyName(b, '小红');
  const seat = await mySeat(b), scene = `#seat${seat}-scene`;
  await pick(b, 'sleep');
  await statusIs(a, seat, '去睡觉');
  await b.goto('about:blank');
  await until(a, 'the animal acts it out', i => document.getElementById('seat' + i + '-scene').dataset.said === 'sleep', seat);
  assert.equal(await a.textContent(`${scene} .bubble-emoji`), '🌙');
  assert.ok(await a.isVisible(`${scene} .bubble`));
  assert.match(await a.textContent(`#seat${seat}-sub`), /^小红 离线 · 说要去睡觉 · .*\d:\d\d/);

  await a.reload(); // the server remembers, not the page
  await until(a, 'still there', i => document.getElementById('seat' + i + '-scene').dataset.said === 'sleep', seat);

  await b.goto(server.url + path); // back, so no longer off to bed
  await friendHere(a);
  await statusIs(a, seat, '在这里');
  assert.equal(await a.getAttribute(scene, 'data-said'), null);
  await b.goto('about:blank');
  await until(a, 'nothing said', i => 'pet' in document.getElementById('seat' + i + '-scene').dataset, seat);
  assert.equal(await a.getAttribute(scene, 'data-said'), null);
  assert.equal(await a.textContent(`#seat${seat}-sub`), '小红 离线');
});

test('you pick the animal that keeps you company, and it stays yours', async () => {
  const a = await user();
  await a.goto(server.url + roomPath());
  await roomReady(a);
  const other = 1 - await mySeat(a), named = text => until(a, text, ([i, text]) => document.getElementById('seat' + i + '-name').textContent === text, [other, text]);
  await named('小猫');
  await a.click('#look');
  await a.click('#look-panel [data-pet=capybara]');
  await a.click('#look-done');
  await named('水豚');
  await a.reload();
  await named('水豚');
});

test('a sip shows on both screens for a moment, then the status is back', async () => {
  const path = roomPath();
  const a = await user(), b = await user();
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  const seat = await mySeat(a), bubble = [`#seat${seat}-scene .bubble-emoji`];
  await pick(a, 'rest');
  await statusIs(b, seat, '休息');
  await a.click('#drink');
  assert.ok(await a.isDisabled('#drink'));
  for (const page of [a, b]) await until(page, 'a sip', ([at]) => document.querySelector(at).textContent === '🥤', bubble);
  await statusIs(b, seat, '休息');
  for (const page of [a, b]) await until(page, 'the status again', ([at]) => document.querySelector(at).textContent === '🛋️', bubble);
  await until(a, 'another sip is possible', () => !document.getElementById('drink').disabled);
});

test('the clock shows only for a focus and its break, then the status comes back', async () => {
  const page = await user({ viewport: { width: 390, height: 844 } });
  const path = roomPath();
  await page.goto(server.url + path);
  await roomReady(page);
  assert.ok(await page.isHidden('#timer'), 'no clock before a focus');
  await pick(page, 'rest');
  await page.screenshot({ path: join(output, 'ui-status-phone.png'), fullPage: true });

  await page.click('#start');
  await page.waitForSelector('#timer:visible');
  assert.ok(await page.isHidden('#status-row'), 'no status buttons while focusing');
  await page.click('#start');
  await until(page, 'break', () => document.getElementById('phase').textContent === '休息中');
  assert.ok(await page.isVisible('#timer') && await page.isVisible('#status-row'));

  // Two minutes after the break ended, an hour after the status was picked.
  await page.goto(server.url + '/?list');
  await page.evaluate(p => {
    const key = 'body-doubling:' + p;
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), end: Date.now() - 7.5 * 60_000 }));
    localStorage.setItem('body-doubling:status', JSON.stringify({ kind: 'rest', since: Date.now() - 60 * 60_000 }));
  }, path);
  await page.goto(server.url + path);
  await page.waitForSelector('[data-status=rest][aria-pressed=true]');
  assert.ok(await page.isHidden('#timer'));
  const times = await page.$$eval('.seat .left', els => els.filter(el => !el.hidden).map(el => el.textContent));
  assert.deepEqual(times, ['2 分钟'], 'focus and break time is not counted');
});

test('picking a status during a break ends the break', async () => {
  const page = await user();
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await page.click('#start');
  await page.click('#start');
  await until(page, 'break', () => document.getElementById('phase').textContent === '休息中');
  await pick(page, 'eat');
  await page.waitForSelector('[data-status=eat][aria-pressed=true]');
  assert.ok(await page.isHidden('#timer'));
  assert.equal(await page.textContent('#start'), '开始专注');
});

test('no console errors', () => {
  for (const page of users) assert.deepEqual(page.errors, []);
});
