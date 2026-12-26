// The page that shows what runs behind other apps, with a pretend Android app.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { closePanel, launch, newUser, openPanel, output, panelStill, roomPath, roomReady, shiftTurn, startFocus, startServer, until } from './helpers.js';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); await server?.stop(); });

const enter = async (app = 12) => {
  const page = await newUser(browser, { viewport: { width: 393, height: 851 }, ...(app && { userAgent: 'Mozilla/5.0 (Linux; Android 14; wv) Chrome/140.0 Mobile NearoApp/' + app }) });
  if (app) await page.addInitScript(() => {
    localStorage.setItem('body-doubling:token', 'a-token');
    window.floats = []; window.sent = [];
    window.nearoFloat = { postMessage(text) { if (/^o/.test(text)) floats.push(text); setTimeout(() => this.onmessage({ data: floats.at(-1)?.startsWith('on') ? 'on' : 'off' })); } };
    window.nearoMusic = { postMessage: what => sent.push(what) };
  });
  await page.goto(server.url + roomPath());
  await roomReady(page);
  return page;
};
const open = async page => { await openPanel(page, 'menu'); await page.click('#running-row'); await panelStill(page); };
const on = page => page.evaluate(() => [...document.querySelectorAll('[data-running]:not([hidden])')].map(row => row.dataset.running + ' ' + row.getAttribute('aria-checked')).join(', '));
const kept = page => page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:' + location.pathname)).mute);

test('every switch does its thing, and one button ends all', async () => {
  const page = await enter();
  await open(page);
  assert.equal(await on(page), 'floating false, music false, room false');
  assert.ok(await page.isDisabled('#running-off'));
  for (const name of ['floating', 'music', 'room']) await page.click(`[data-running=${name}]`);
  await page.waitForFunction(() => document.querySelectorAll('[data-running][aria-checked=true]').length === 3);
  assert.deepEqual(await page.evaluate(() => floats), ['on a-token']);
  await closePanel(page);
  await startFocus(page);
  await openPanel(page, 'menu');
  assert.equal(await page.locator('#running-now .i:visible').count(), 4, 'the menu says what is on');
  await page.screenshot({ path: join(output, 'running-menu.png') });
  await page.click('#running-row');
  await panelStill(page);
  await page.screenshot({ path: join(output, 'running.png') });
  assert.equal(await on(page), 'floating true, music true, room true, ring true');
  await page.click('#running-off');
  await until(page, 'all off', () => !document.querySelector('[data-running][aria-checked=true]'));
  assert.equal(await page.evaluate(() => floats.at(-1)), 'off');
  assert.equal(await kept(page), true, 'the app reads that it is not to ring');
  assert.equal(await page.evaluate(() => document.getElementById('stage').dataset.state), 'focus', 'the focus itself goes on');
  assert.deepEqual(page.errors, []);
});

test('the bell stays off for this focus only', async () => {
  const page = await enter();
  await startFocus(page);
  await open(page);
  await page.click('[data-running=ring]');
  await closePanel(page);
  await page.reload();
  await roomReady(page);
  assert.equal(await kept(page), true, 'also after opening Nearo anew');
  await shiftTurn(page, { end: -1000 });
  await until(page, 'the bell for the next one', () => JSON.parse(localStorage.getItem('body-doubling:' + location.pathname)).mute === false);
  assert.deepEqual(page.errors, []);
});

test('music of another app is left alone', async () => {
  const page = await enter();
  await openPanel(page, 'sound');
  await page.click('#sound-tab-songs');
  await page.click('[data-tape=phone]');
  await closePanel(page);
  await open(page);
  await page.click('[data-running=room]');
  assert.equal(await on(page), 'floating false, room true');
  await page.click('#running-off');
  assert.equal(await page.evaluate(() => sent.includes('pause')), false);
});

test('an app that would ring anyway has no switch for it, and a browser has none of this', async () => {
  const old = await enter(11);
  await startFocus(old);
  await open(old);
  assert.equal(await on(old), 'floating false, music false, room false');
  const page = await enter(0);
  await openPanel(page, 'menu');
  assert.equal(await page.isVisible('#running-row'), false);
});
