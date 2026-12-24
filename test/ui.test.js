// The room page on a phone and a wide screen: the cabin is in the middle and clear of
// the time and the buttons, which hide by themselves; panels fit; and the languages.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { browserLanguage, strings } from '../public/strings.js';
import { closePanel, launch, newUser, openPanel, output, roomPath, roomReady, setMyName, sleep, startFocus, startServer, toBreak, until } from './helpers.js';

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

// Buttons, fields and texts that stick out of the window or their own box. A long
// status on its button ends in dots on purpose.
const overflowing = page => page.evaluate(() => [...document.querySelectorAll('#stage *')].filter(el => {
  if (el.matches('.sheet')) for (const slide of el.getAnimations()) slide.finish();
  if (!el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || el.closest('#scene, #now, .hills, .seat:not(.open)')) return false;
  const box = el.getBoundingClientRect();
  return box.left < -1 || box.right > innerWidth + 1 || (el.matches('button, .sheet, .seat') && el.scrollWidth > el.clientWidth + 1);
}).map(el => el.id || el.textContent || el.tagName));

const places = page => page.evaluate(() => {
  const box = selector => {
    const el = [...document.querySelectorAll(selector)].find(el => el.checkVisibility({ visibilityProperty: true }));
    const { left, top, right, bottom } = el?.getBoundingClientRect() ?? {};
    return el && { left, top, right, bottom };
  };
  const room = box('#scene canvas'), edge = (room.right - room.left) * .025; // the picture has an empty edge
  Object.assign(room, { left: room.left + edge, right: room.right - edge });
  return { room, time: box('#timer, #wall'), bar: box('.bar'), width: innerWidth, height: innerHeight };
});
const apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;

for (const [name, options] of Object.entries({ phone, desktop, 'small phone': { ...phone, viewport: { width: 360, height: 600 } } })) {
  test('the cabin is in the middle and clear of the time and buttons: ' + name, async () => {
    const page = await user(options);
    await page.goto(server.url + roomPath());
    await page.waitForSelector('#scene[data-drawn]');
    for (const state of ['idle', 'focus']) {
      if (state === 'focus') await startFocus(page);
      for (const buttons of [true, false]) {
        await page.evaluate(on => document.getElementById('stage').classList.toggle('awake', on), buttons);
        const { room, time, bar, width, height } = await places(page), where = state + (buttons ? ' with buttons' : ' hidden');
        assert.ok(Math.abs((room.left + room.right) / 2 - width / 2) < 2, where + ': middle across');
        assert.ok(Math.abs((room.top + room.bottom) / 2 - height / 2) < 2, where + ': middle down');
        if (time) assert.ok(apart(room, time), where + ': the time is beside the cabin');
        if (buttons) assert.ok(apart(room, bar), where + ': the buttons are beside the cabin');
        else assert.ok(time, where + ': the time stays');
      }
      await page.evaluate(() => document.getElementById('stage').classList.add('awake'));
    }
  });
}

test('the bar is icons that fit, with their names beside a mouse', async () => {
  for (const [width, height] of [[360, 640], [393, 851], [740, 360], [1480, 712]]) {
    const page = await user({ viewport: { width, height }, locale: 'en-US' });
    await page.goto(server.url + roomPath());
    await roomReady(page);
    for (const state of ['idle', 'focus', 'break']) {
      if (state === 'focus') await startFocus(page);
      if (state === 'break') await toBreak(page);
      await until(page, state, wanted => document.getElementById('stage').dataset.state === wanted, state);
      await page.mouse.move(2, 200);
      const [out, named] = await page.evaluate(() => {
        const bar = document.querySelector('.bar').getBoundingClientRect(), stage = document.getElementById('stage'), upright = innerHeight > innerWidth, buttons = [...document.querySelectorAll('.bar button')].filter(el => el.offsetWidth);
        return [
          buttons.filter(el => { const box = el.getBoundingClientRect(); return box.left < bar.left || box.right > bar.right || box.width < 44 || box.height < 44; }),
          buttons.filter(el => el.querySelector('.label').offsetWidth > 1 && !(el.matches('#more, #start') && upright && stage.dataset.state === 'break')), // the break card has words
        ].map(list => list.map(el => el.id));
      });
      assert.deepEqual([out, named], [[], []], width + ' ' + state);
    }
    assert.equal(await page.textContent('#phase'), strings.en.break, 'still read aloud');
    if (width < 1000) continue;
    await page.hover('#sound');
    assert.ok(await page.locator('#sound .label').evaluate(el => el.offsetWidth) > 20, 'the name beside the mouse');
  }
});

test('the buttons hide by themselves, at once on an empty tap, and come back on a tap', async () => {
  const page = await user(phone);
  await page.addInitScript(() => { window.keepControls = false; });
  await page.goto(server.url + roomPath());
  await page.waitForSelector('#scene[data-drawn]');
  assert.ok(await page.isVisible('#start'), 'there at first');
  await page.waitForSelector('#start', { state: 'hidden', timeout: 7000 });
  await until(page, 'a hint, once', () => document.getElementById('notice').textContent === '点一下，按钮就会出现');
  const start = await page.evaluate(() => { document.getElementById('stage').classList.add('awake'); const { x, y } = document.getElementById('start').getBoundingClientRect(); document.getElementById('stage').classList.remove('awake'); return [x + 9, y + 9]; });
  await page.touchscreen.tap(...start);
  assert.ok(await page.isVisible('#start'), 'the first tap only brings them back');
  assert.equal(await page.textContent('#phase'), '');
  await page.touchscreen.tap(195, 110);
  assert.ok(await page.isHidden('#start'), 'an empty tap hides them at once');
  await page.keyboard.press('Tab');
  assert.ok(await page.isVisible('#start'), 'a key brings them back');
  await page.mouse.move(100, 400);
  await page.mouse.down();
  await page.mouse.move(220, 400, { steps: 4 });
  await page.mouse.up();
  assert.ok(await page.isVisible('#start'), 'turning the room does not hide them');
  await openPanel(page, 'menu');
  await sleep(5500);
  assert.ok(await page.isVisible('#menu-panel'), 'an open panel stays');
});

for (const [name, options] of Object.entries({ phone, desktop, 'small phone': { ...phone, viewport: { width: 360, height: 600 } }, 'phone on its side': { ...phone, viewport: { width: 740, height: 360 } } })) {
  test('panels, cards and long texts fit in every language: ' + name, async () => {
    const path = roomPath(), a = await user(options), b = await user(desktop);
    await a.goto(server.url + path);
    await b.goto(server.url + path);
    await setMyName(b, 'Ebby the very long friend name');
    await startFocus(b);
    await until(a, 'a friend to join', () => !document.getElementById('join').hidden);
    await openPanel(a, 'status');
    await a.click('#status-tab-own');
    await a.click('#own-new');
    await a.fill('#own-words', '一二三四五六七八九十一二三四五六七八九十');
    await a.click('#own-form .primary');
    for (const lang of ['zh', 'hant', 'en']) {
      await openPanel(a, 'lang');
      await a.click(`#lang-panel [data-lang=${lang}]`);
      for (const panel of ['menu', 'me', 'settings', 'turn', 'status', 'view', 'look', null]) {
        if (panel) await openPanel(a, panel); else await closePanel(a);
        assert.deepEqual(await overflowing(a), [], lang + ' ' + panel);
        if (panel !== 'look') await a.screenshot({ path: join(output, `ui-${name.replaceAll(' ', '-')}-${lang}-${panel ?? 'room'}.png`) });
      }
      for (const who of ['.wavable', ':not(.wavable)']) {
        await a.click(`.person${who} .hit`);
        assert.deepEqual(await overflowing(a), [], lang + ' card');
        const covers = await a.evaluate(() => {
          const card = document.querySelector('.seat.open').getBoundingClientRect(), body = document.querySelector('.hit[aria-expanded=true]').getBoundingClientRect();
          return card.bottom > body.top + 4 && card.top < body.bottom && card.left < body.right && card.right > body.left;
        });
        if (options.viewport.height > 400) assert.equal(covers, false, 'the card does not cover the person');
        await a.click(`.person${who} .hit`);
      }
    }
  });
}

test('every text exists in all three languages', () => {
  const keys = Object.keys(strings.zh).sort();
  for (const [lang, texts] of Object.entries(strings)) {
    assert.deepEqual(Object.keys(texts).sort(), keys, lang);
    for (const key of keys) assert.equal(typeof texts[key], typeof strings.zh[key], lang + ' ' + key);
  }
  assert.deepEqual(['zh-TW', 'zh-Hant-HK', 'zh-CN', 'zh', 'en-US', 'ms', ''].map(browserLanguage), ['hant', 'hant', 'zh', 'zh', 'en', 'en', 'en']);
});

test('the language is picked in the menu and kept', async () => {
  const page = await user({ ...desktop, locale: 'zh-TW' });
  await page.goto(server.url + roomPath());
  await roomReady(page);
  assert.equal(await page.textContent('#start'), '開始專注', 'a Taiwanese browser starts in Traditional');
  assert.equal(await page.getAttribute('html', 'lang'), 'zh-Hant');
  await openPanel(page, 'lang');
  await page.click('#lang-panel [data-lang=en]');
  assert.equal(await page.textContent('#start'), 'Start focus');
  await page.reload();
  await roomReady(page);
  assert.equal(await page.textContent('#start'), 'Start focus');
});

test('your name is kept', async () => {
  const page = await user(desktop);
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await setMyName(page, 'Wander');
  await page.reload();
  await roomReady(page);
  assert.equal(await page.inputValue('#my-name'), 'Wander');
  assert.equal(await page.textContent('#seat0-name'), 'Wander（你）');
});

const state = (page, name) => until(page, name, name => document.getElementById('stage').dataset.state === name, name);
test('a break counts down, can be put off for 5 minutes, and can be skipped', async () => {
  const page = await user(phone);
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await startFocus(page);
  assert.match(await page.textContent('#phase'), /^到 \d\d:\d\d$/);
  await toBreak(page);
  assert.match(await page.textContent('#timer'), /^0[45]:\d\d$/);
  await page.screenshot({ path: join(output, 'focus-break-phone.png') });
  await page.click('#more');
  await state(page, 'focus');
  assert.match(await page.textContent('#timer'), /^0[45]:\d\d$/);
  await toBreak(page);
  await page.click('#start');
  await state(page, 'idle');
});

test('no console errors', () => {
  for (const page of users) if (!page.isClosed()) assert.deepEqual(page.errors, []);
});

test('the light, weather, time of day and radio change only your own view and stay after a reload', { timeout: 30_000 }, async () => {
  const page = await user(phone);
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await openPanel(page, 'view');
  await page.click('[data-weather=rain]');
  await page.click('.seg [data-time=evening]');
  await page.click('[data-radio=boombox]');
  await page.fill('#light', '30');
  await until(page, 'the room to stay in sight above the panel', () => {
    const { bottom, height } = document.querySelector('#scene canvas').getBoundingClientRect(); // the picture has an empty edge
    return bottom - height * .025 <= document.getElementById('view-panel').getBoundingClientRect().top + 1;
  });
  await page.reload();
  await roomReady(page);
  assert.deepEqual(await page.evaluate(() => ({ weather: document.getElementById('stage').dataset.weather, time: document.getElementById('stage').dataset.time, light: document.getElementById('light').value, radio: document.querySelector('[data-radio][aria-pressed=true]').dataset.radio })), { weather: 'rain', time: 'evening', light: '30', radio: 'boombox' });
  const falls = () => page.evaluate(() => getComputedStyle(document.querySelector('.weather'), '::before').animationName);
  const chosen = () => page.evaluate(() => [...document.querySelectorAll('#graphics-panel [aria-pressed=true]')].map(button => Object.values(button.dataset).find(value => !value.startsWith('graphic') && !value.startsWith('part') && !value.startsWith('motion') && !value.startsWith('detail'))).join(' '));
  await openPanel(page, 'graphics');
  assert.equal(await chosen(), 'balanced standard many on');
  assert.notEqual(await falls(), 'none');
  await page.click('[data-preset=saving]');
  assert.equal(await chosen(), 'saving standard off off');
  assert.equal(await falls(), 'none', 'power saving keeps the room still');
  await page.click('[data-detail=fine]');
  await page.click('[data-motion=few]');
  assert.equal(await chosen(), 'custom fine few off', 'changing one part makes it your own mix');
  await page.click('[data-preset=balanced]');
  await page.reload();
  await roomReady(page);
  await openPanel(page, 'graphics');
  assert.equal(await chosen(), 'balanced standard many on');
  await page.click('[data-preset=custom]');
  assert.equal(await chosen(), 'custom fine few off', 'your own mix is remembered');
  await page.evaluate(() => localStorage.setItem('body-doubling:view', JSON.stringify({ mode: 'four', near: false, saving: true })));
  await page.reload();
  await roomReady(page);
  assert.equal(await page.evaluate(() => document.querySelector('[data-preset=saving]').getAttribute('aria-pressed')), 'true', 'the power saving switch of older versions still counts');
  assert.deepEqual(page.errors, []);
});
