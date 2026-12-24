// Sounds: what plays when, and that everyone's choices stay on their own device.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { cleanSounds, kinds, songs } from '../public/sounds.js';
import { strings } from '../public/strings.js';
import { fileText, kindText } from '../public/sound-panel.js';
import { closePanel, launch, newUser, openPanel, output, roomPath, roomReady, sleep, startFocus, startServer, until } from './helpers.js';

let server, browser;
before(async () => { server = await startServer(); browser = await launch(); });
after(async () => { await browser?.close(); await server?.stop(); });

const everything = JSON.stringify({ volume: .5, alerts: true, actions: true });
// page.heard: the sound files this page asked for, in order.
async function enter(path = roomPath(), { sounds, end, viewport = { width: 393, height: 851 }, ...options } = {}) {
  const page = await newUser(browser, { viewport, ...options });
  page.heard = [];
  page.on('request', request => { const name = /\/sounds\/(.+)\.mp3$/.exec(request.url())?.[1]; if (name) page.heard.push(name); });
  await page.addInitScript(({ path, sounds, end }) => {
    if (sessionStorage.getItem('prepared')) return;
    sessionStorage.setItem('prepared', '1');
    if (sounds) localStorage.setItem('body-doubling:sounds', sounds);
    if (end) localStorage.setItem('body-doubling:' + path, JSON.stringify({ id: Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join(''), end: Date.now() + end }));
  }, { path, sounds, end });
  await page.goto(server.url + path);
  await roomReady(page);
  return page;
}
const heard = async (page, name) => {
  for (let i = 0; i < 80 && !page.heard.includes(name); i++) await sleep(100);
  assert.ok(page.heard.includes(name), name + ' was not heard, only: ' + page.heard);
};
const tile = (page, kind) => page.locator(`.sound-tile[data-kind=${kind}]`);
const pressed = (page, kind) => tile(page, kind).locator('button').getAttribute('aria-pressed');

const pause = (page, part) => page.locator(`[data-part=${part}] [data-do=pause]`);

test('every sound has a file, and every name a text', async () => {
  for (const file of [...Object.values(kinds).flat(), ...songs, 'end-bowl', 'back-bowl', 'wave-wood', 'heart-box', 'kit-props-shop-bell', 'steps-soft', 'sit-chair', 'drink-tea', 'drink-gulp', 'cook-pot', 'ear-page-turn', 'kit-click-rocker-soft']) {
    const response = await fetch(server.url + '/sounds/' + file + '.mp3');
    assert.equal(response.status, 200, file);
    assert.equal(response.headers.get('content-type'), 'audio/mpeg');
    await response.body.cancel();
  }
  assert.match(await (await fetch(server.url + '/sounds/credits.txt')).text(), /Leon Lin/);
  const names = [...Object.keys(kinds).map(kindText), ...Object.values(kinds).filter(files => files.length > 1).flat().map(fileText), ...songs.map(fileText)];
  for (const name of names) assert.equal(typeof strings.en[name], 'string', name);
});

test('damaged or old choices never break the page', () => {
  const fresh = { volume: { music: .7, room: .7 }, alerts: false, actions: false, song: null, calm: { on: [], level: {}, file: {} }, focus: null };
  for (const kept of [null, 'x', 7, [], { volume: 'loud', song: 'gone', calm: 3, focus: 'x' }]) assert.deepEqual(cleanSounds(kept), fresh);
  assert.deepEqual(cleanSounds({ volume: .3 }).volume, { music: .3, room: .3 }, 'one volume for both, from before');
  assert.deepEqual(cleanSounds({ volume: { music: 0, room: 2 } }).volume, { music: 0, room: .7 });
  const kept = cleanSounds({ calm: { on: ['fire', 'gone'], level: { fire: 2, rain: .2 }, file: { fire: 'rain-soft', breeze: 'breeze-soft' } } });
  assert.deepEqual(kept.calm, { on: ['fire'], level: { rain: .2 }, file: { breeze: 'breeze-soft' } });
});

test('it is silent at first, and loads only what is turned on', async () => {
  const page = await enter();
  await openPanel(page, 'sound');
  assert.equal(await page.locator('#sounds [aria-pressed=true]').count(), 0);
  assert.deepEqual(page.heard, []);
  await tile(page, 'fire').locator('button').click();
  await heard(page, 'fire-soft');
  assert.equal(await pressed(page, 'fire'), 'true');
  await page.locator('#sounds select[data-kind=fire]').selectOption('fire-low');
  await heard(page, 'fire-low');
  await tile(page, 'rain').locator('input').fill('0.6');
  await heard(page, 'rain-soft');
  assert.equal(await pressed(page, 'rain'), 'true', 'moving a bar turns its sound on');
  assert.deepEqual(page.heard, ['fire-soft', 'fire-low', 'rain-soft']);

  await page.click('#sound-tab-songs');
  await page.click('[data-song=lofi-b] button');
  await heard(page, 'lofi-b');
  assert.equal(await page.textContent('[data-part=music] b'), strings.zh.soundLofiB);
  await page.click('[data-do=next]');
  assert.equal(await page.textContent('[data-part=music] b'), strings.zh.soundSongChill);
  assert.deepEqual(page.errors, []);

  // A new version reloads the page by itself: the sound goes on.
  page.heard.length = 0;
  await page.reload();
  await roomReady(page);
  await heard(page, 'rain-soft');
  assert.deepEqual([...page.heard].sort(), ['fire-low', 'rain-soft', 'song-chill']);
  // Opened afresh it stays quiet, and one tap brings the same mix back.
  await openPanel(page, 'sound');
  for (const part of ['music', 'room']) await pause(page, part).click();
  page.heard.length = 0;
  await page.reload();
  await roomReady(page);
  await openPanel(page, 'sound');
  assert.equal(await pressed(page, 'fire'), 'false');
  assert.deepEqual(page.heard, []);
  await pause(page, 'room').click();
  await heard(page, 'fire-low');
  assert.ok(!page.heard.includes('song-chill'), 'the music stays paused');
});

test('the music and the room have their own pause and volume', async () => {
  const page = await enter();
  await openPanel(page, 'sound');
  await tile(page, 'fire').locator('button').click();
  await page.click('#sound-tab-songs');
  const tape = page.locator('[data-song=song-chill]'), playing = async () => [await tape.locator('button').getAttribute('aria-pressed'), await pressed(page, 'fire')];
  await tape.locator('button').click();
  await heard(page, 'song-chill');
  assert.deepEqual(await playing(), ['true', 'true']);
  await pause(page, 'music').click();
  assert.deepEqual(await playing(), ['false', 'true'], 'only the music stops');
  assert.equal(await page.textContent('[data-part=music] b'), strings.zh.soundSongChill, 'and is remembered');
  await pause(page, 'music').click();
  await pause(page, 'room').click();
  assert.deepEqual(await playing(), ['true', 'false']);
  await tape.locator('button').click();
  assert.deepEqual(await playing(), ['false', 'false'], 'the tape itself pauses too');
  await page.locator('[data-part=music] input').fill('0.2');
  await page.locator('[data-part=room] input').fill('0.9');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:sounds')).volume), { music: .2, room: .9 });
  await page.reload();
  await roomReady(page);
  await openPanel(page, 'sound');
  assert.deepEqual(await page.$$eval('.sound-player input', bars => bars.map(bar => bar.value)), ['0.2', '0.9']);
  assert.deepEqual(page.errors, []);
});

test('the panel is names and switches, and the credits are in the settings', async () => {
  const page = await enter();
  await openPanel(page, 'sound');
  assert.equal(await page.locator('#sounds p, #sounds a').count(), 0);
  for (const what of ['alerts', 'actions']) {
    const button = page.locator(`[data-allow=${what}]`);
    assert.equal(await button.getAttribute('aria-checked'), 'false');
    await button.click();
    assert.equal(await button.getAttribute('aria-checked'), 'true');
    assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem('body-doubling:sounds'))[key], what), true);
  }
  await closePanel(page);
  await openPanel(page, 'settings');
  assert.ok(await page.isVisible('#settings-panel a[href="/sounds/credits.txt"]'));
});

test('a focus keeps a mix of its own once it is changed', async () => {
  const page = await enter();
  await openPanel(page, 'sound');
  await tile(page, 'fire').locator('button').click();
  await closePanel(page);
  await startFocus(page);
  await openPanel(page, 'sound');
  assert.equal(await pressed(page, 'fire'), 'true', 'the sound goes on into the focus');
  await tile(page, 'rain').locator('button').click();
  await tile(page, 'fire').locator('button').click();
  await closePanel(page);
  await page.click('#start');
  await openPanel(page, 'sound');
  assert.deepEqual([await pressed(page, 'fire'), await pressed(page, 'rain')], ['true', 'false']);
});

test('the end of a focus rings once, but not when you end it yourself', async () => {
  const page = await enter(undefined, { sounds: everything, end: 3000 });
  await page.mouse.click(200, 300); // a browser plays nothing before the first tap
  await heard(page, 'end-bowl');
  assert.deepEqual(page.heard, ['end-bowl']);
  const other = await enter(undefined, { sounds: everything });
  await startFocus(other);
  await other.click('#start');
  await until(other, 'stopped', () => document.getElementById('stage').dataset.state === 'idle');
  await sleep(600);
  assert.deepEqual(other.heard, []);
});

test('a friend arriving, waving and drinking is heard only by who wants it', async () => {
  const path = roomPath(), sent = [];
  const a = await enter(path, { sounds: everything });
  a.on('websocket', ws => ws.on('framesent', frame => sent.push(String(frame.payload))));
  await a.reload();
  await roomReady(a);
  await a.mouse.click(200, 300);
  await sleep(500);
  const b = await enter(path);
  await heard(a, 'kit-props-shop-bell');
  const wave = async kind => {
    await b.locator('.person.wavable .hit').click();
    await b.click(`#react-menu [data-kind=${kind}]`);
  };
  await wave('wave');
  await heard(a, 'wave-wood');
  await sleep(2000); // the server passes on one every two seconds
  await b.locator('.person:not(.wavable) .hit').click();
  await b.click('#drink');
  await heard(a, 'drink-tea');
  assert.deepEqual(b.heard, [], 'nothing is on for the friend');
  // During a focus the wave waits, and small actions are silent.
  a.heard.length = 0;
  await a.reload();
  await roomReady(a);
  await startFocus(a);
  await sleep(3200);
  await wave('heart');
  await sleep(1000);
  assert.deepEqual(a.heard, []);
  await a.click('#start');
  await heard(a, 'heart-box');
  assert.ok(sent.length);
  assert.ok(!sent.some(text => /sound|alerts|volume/.test(text)), 'choices of sound are never sent');
});

test('the panel fits every screen', async () => {
  for (const [width, height, lang] of [[320, 568, 'en-US'], [393, 851, 'zh-TW'], [851, 393, 'zh-TW'], [1280, 720, 'en-US']]) {
    const page = await enter(undefined, { viewport: { width, height }, locale: lang });
    const bar = await page.evaluate(() => [...document.querySelectorAll('.bar button')].filter(el => el.offsetWidth).map(el => { const r = el.getBoundingClientRect(); return [el.id, r.left >= 0 && r.right <= innerWidth && r.height >= 44 && r.width >= 40, Math.round(r.width)]; }));
    assert.deepEqual(bar.filter(([, fits]) => !fits), [], width + ' bar');
    await openPanel(page, 'sound');
    await tile(page, 'birds').locator('button').click();
    await page.screenshot({ path: join(output, `sound-${width}.png`) });
    const out = await page.evaluate(() => {
      const panel = document.getElementById('sound-panel'), edge = panel.getBoundingClientRect(), player = document.querySelector('.sound-player').getBoundingClientRect();
      return { wide: panel.scrollWidth - panel.clientWidth, player: player.bottom <= innerHeight + 1 && player.top >= edge.top, small: [...panel.querySelectorAll('button, input, select')].filter(el => el.offsetWidth && el.offsetHeight < 44).length };
    });
    assert.deepEqual(out, { wide: 0, player: height > 500, small: 0 }, width + '');
    assert.deepEqual(page.errors, []);
    await page.click('#sound-tab-songs');
    await page.screenshot({ path: join(output, `sound-songs-${width}.png`) });
  }
});

test('tapping any of the radios opens the music, also when the buttons are hidden and from another side', async () => {
  const page = await enter();
  const radio = page.locator('#radio'), tap = async () => {
    await until(page, 'the radio', () => !document.getElementById('radio').hidden, undefined, 20_000);
    await radio.click();
    await until(page, 'the music', () => !document.getElementById('sound-panel').hidden && !document.getElementById('sound-songs').hidden);
  };
  await openPanel(page, 'sound');
  assert.ok(await page.isVisible('#sound-room'), 'the button still opens the surroundings first');
  await closePanel(page);
  for (const kind of ['tapes', 'boombox', 'wooden']) {
    await openPanel(page, 'view');
    await page.click(`[data-radio=${kind}]`);
    await closePanel(page);
    await tap();
    assert.equal(await radio.getAttribute('aria-expanded'), 'true');
    await page.click('#sound-tab-room');
    await closePanel(page);
  }
  await page.click('#scene', { position: { x: 5, y: 5 } });
  await until(page, 'the buttons to hide', () => !document.getElementById('stage').classList.contains('awake'));
  await tap();
  await closePanel(page);
  for (let i = 0; i < 2; i++) { await page.click('#turn-right'); await page.waitForTimeout(600); }
  await tap();
  assert.deepEqual(page.heard, [], 'nothing plays until a tape is picked');
  assert.deepEqual(page.errors, []);
});
