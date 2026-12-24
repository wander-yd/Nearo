// Waves and hearts between two people.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, mySeat, newUser, roomPath, sleep, startServer, until } from './helpers.js';

let server, browser, a, b, seat;

before(async () => {
  server = await startServer();
  browser = await launch();
  const room = server.url + roomPath();
  a = await newUser(browser);
  b = await newUser(browser);
  await a.goto(room);
  await b.goto(room);
  await until(a, 'friend online', () => document.querySelectorAll('.seat.wavable').length === 1);
  seat = await mySeat(a);
  // Count reactions arriving on B's screen.
  await b.evaluate(() => {
    window.reactions = 0;
    new MutationObserver(changes => {
      for (const change of changes) if (change.target.hasAttribute(change.attributeName)) window.reactions++;
    }).observe(document.getElementById('scene'), { attributes: true, subtree: true, attributeFilter: ['data-heart', 'data-wave'] });
  });
});

after(async () => {
  await browser?.close();
  await server?.stop();
});

// Highest opacity the sender's heart reaches over 1.5 s.
const heartPeak = (page, i) => page.evaluate(i => new Promise(resolve => {
  let peak = 0;
  const start = performance.now();
  (function frame() {
    peak = Math.max(peak, Number(getComputedStyle(document.querySelector('#seat' + i + '-scene .heart')).opacity));
    if (performance.now() - start < 1500) requestAnimationFrame(frame); else resolve(peak);
  })();
}), i);

async function sendHeart() {
  await a.locator('.person.wavable .hit').click();
  await a.click('#react-menu [data-kind=heart]');
}

test('a heart is visible on both screens, beside the bubble', async () => {
  // Wait past the 2 s animation: a hidden animation used to run out on page
  // load, so a heart sent later stayed invisible.
  await sleep(3000);
  await sendHeart();
  const [mine, theirs] = await Promise.all([heartPeak(a, seat), heartPeak(b, seat)]);
  assert.ok(mine > 0.8, 'sender sees it, peak ' + mine);
  assert.ok(theirs > 0.8, 'friend sees it, peak ' + theirs);
  const overlap = await a.evaluate(i => {
    const heart = document.querySelector('#seat' + i + '-scene .heart').getBoundingClientRect();
    const bubble = document.querySelector('#seat' + i + '-scene .bubble').getBoundingClientRect();
    return heart.left < bubble.right && heart.right > bubble.left && heart.top < bubble.bottom && heart.bottom > bubble.top;
  }, seat);
  assert.equal(overlap, false, 'the heart does not cover the bubble');
});

test('during the cooldown both buttons are greyed and send nothing', async () => {
  await sleep(3100);
  const before = await b.evaluate(() => window.reactions);
  await sendHeart();
  await a.locator('.person.wavable .hit').click();
  const disabled = await a.$$eval('#react-menu button', buttons => buttons.map(button => button.disabled));
  assert.deepEqual(disabled, [true, true, true]);
  assert.equal(await a.$eval('#react-menu button', button => getComputedStyle(button).opacity), '0.35');
  await a.click('#react-menu [data-kind=wave]', { force: true });
  await sleep(500);
  assert.equal(await b.evaluate(() => window.reactions), before + 1, 'only the first heart arrived');

  await until(a, 'buttons re-enabled', () => [...document.querySelectorAll('#react-menu button')].every(button => !button.disabled), undefined, 4000);
  assert.ok(await a.isVisible('#react-menu'), 'the menu stays open');
  await a.click('#react-menu [data-kind=heart]');
  await until(b, 'second heart', n => window.reactions === n, before + 2);
});

test('the menu works from the keyboard, also during the cooldown', async () => {
  await sleep(3100);
  const before = await b.evaluate(() => window.reactions);
  await a.locator('.person.wavable .hit').focus();
  await a.keyboard.press('Enter');
  assert.equal(await a.evaluate(() => document.activeElement.dataset.kind), 'wave');
  await a.keyboard.press('ArrowRight');
  await a.keyboard.press('Enter');
  await until(b, 'keyboard heart', n => window.reactions === n, before + 1);

  await a.locator('.person.wavable .hit').focus();
  await a.keyboard.press('Enter');
  assert.equal(await a.evaluate(() => document.activeElement.id), 'react-menu');
  await a.keyboard.press('Escape');
  assert.ok(await a.isHidden('#react-menu'));
});

test('no console errors', () => {
  assert.deepEqual(a.errors, []);
  assert.deepEqual(b.errors, []);
});
