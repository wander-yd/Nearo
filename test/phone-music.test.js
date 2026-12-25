// The music app on the phone, with a pretend nearoMusic as Nearo's Android app gives it.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { noTurn, rests } from '../public/turns.js';
import { closePanel, launch, newUser, openPanel, output, roomPath, roomReady, startFocus, startServer, until } from './helpers.js';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); await server?.stop(); });

test('all rests of a turn are known when it starts', () => {
  const minute = 60_000, turn = { end: 50 * minute, up: 0, from: 0, rest: 10 * minute }, all = { breaks: true, small: true, every: 14, stop: 1 };
  const starting = { ...turn, end: turn.end + minute, from: minute }, times = rests(starting, all).map(pair => pair.map(at => at / minute - 1));
  assert.deepEqual(times, [[14, 15], [29, 30], [44, 45], [50, 60]]);
  assert.deepEqual(rests(turn, { ...all, small: false }), [[50 * minute, 60 * minute]], 'also when nobody said when it began');
  assert.deepEqual(rests(starting, { ...all, breaks: false, small: false }), []);
  assert.deepEqual(rests(noTurn, all), []);
});

const enter = async phone => {
  const page = await newUser(browser, { viewport: { width: 393, height: 851 } });
  if (phone) await page.addInitScript(() => {
    window.sent = [];
    window.nearoMusic = { postMessage: what => window.sent.push(what) };
    window.say = data => window.nearoMusic.onmessage({ data });
  });
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await openPanel(page, 'sound');
  await page.click('#sound-tab-songs');
  return page;
};
const sent = page => page.evaluate(() => window.sent.filter(what => !/^(ask|rests|mine)/.test(what)));

test('its music is stopped and skipped from here, and stops for breaks', async () => {
  const page = await enter(true), pause = '[data-part=music] [data-do=pause]';
  await page.click('[data-tape=phone]');
  await until(page, 'play', () => window.sent.includes('play'));
  await page.screenshot({ path: join(output, 'phone-music.png') });
  assert.equal(await page.isVisible('[data-part=music] input'), false);
  await page.click('[data-part=music] [data-do=next]');
  await page.click('[data-part=music] [data-do=back]');
  await page.click(pause);
  await until(page, 'the buttons', () => window.sent.includes('pause'));
  assert.deepEqual(await sent(page), ['play', 'next', 'previous', 'pause']);
  const label = await page.getAttribute(pause, 'aria-label');
  await page.evaluate(() => window.say('playing')); // started in its own app
  assert.notEqual(await page.getAttribute(pause, 'aria-label'), label);
  await page.click('#sound-tab-more');
  await page.click('[data-allow=breaks]');
  await closePanel(page);
  await startFocus(page);
  const plan = async () => JSON.parse((await page.evaluate(() => window.sent.findLast(what => what.startsWith('rests')))).slice(6));
  const [[from, to]] = await plan();
  assert.equal(to - from, 5 * 60_000);
  await page.click('#start');
  await until(page, 'no more', () => window.sent.findLast(what => what.startsWith('rests')) === 'rests []');
  assert.deepEqual(page.errors, []);
});

test('the app hears what Nearo plays itself, and its buttons work', async () => {
  const page = await enter(true), mine = what => until(page, what, what => window.sent.findLast(sent => sent.startsWith('mine')) === 'mine ' + what, what);
  await mine('off');
  await page.click('[data-part=music] [data-do=pause]');
  await mine('music');
  await page.evaluate(() => window.say('press pause')); // on the lock screen
  await mine('paused');
  await page.evaluate(() => window.say('press play'));
  await mine('music');
  const song = () => page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:sounds')).song), first = await song();
  await page.evaluate(() => window.say('press next'));
  assert.notEqual(await song(), first);
  assert.deepEqual(await sent(page), []);
  assert.deepEqual(page.errors, []);
});

test('nothing of it shows anywhere else', async () => {
  const page = await enter(false);
  assert.equal(await page.locator('[data-tape=phone]').count(), 0);
});
