// Sounds: what plays when, and that everyone's choices stay on their own device.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { cleanSounds, kinds, places, songs } from '../public/sounds.js';
import { strings } from '../public/strings.js';
import { fileText, kindText, placeText } from '../public/sound-panel.js';
import { closePanel, launch, newProfile, newUser, openPanel, output, roomPath, roomReady, shiftTurn, sleep, startFocus, startServer, until } from './helpers.js';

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
const pressed = (page, kind) => tile(page, kind).getAttribute('aria-pressed');
const level = (page, kind) => page.locator(`[data-level=${kind}]`); // its row among what sounds now
async function tap(page, kind) {
  await page.click(`[data-place=${Object.keys(places).find(place => places[place].includes(kind))}]`);
  await tile(page, kind).click();
}

const pause = (page, part) => page.locator(`[data-part=${part}] [data-do=pause]`);

test('every sound has a file, and every name a text', async () => {
  for (const file of [...Object.values(kinds).flat(), ...songs, 'end-bowl', 'back-bowl', 'wave-wood', 'heart-box', 'kit-props-shop-bell', 'steps-soft', 'sit-chair', 'drink-tea', 'drink-gulp', 'cook-pot', 'ear-page-turn', 'kit-click-rocker-soft', 'clink-mugs']) {
    const response = await fetch(server.url + '/sounds/' + file + '.mp3');
    assert.equal(response.status, 200, file);
    assert.equal(response.headers.get('content-type'), 'audio/mpeg');
    await response.body.cancel();
  }
  assert.match(await (await fetch(server.url + '/sounds/credits.txt')).text(), /Leon Lin/);
  const names = [...Object.keys(kinds).map(kindText), ...Object.values(kinds).filter(files => files.length > 1).flat().map(fileText), ...songs.map(fileText), ...Object.keys(places).map(placeText)];
  assert.deepEqual(Object.values(places).flat().sort(), Object.keys(kinds).sort(), 'every sound has one place');
  for (const name of names) assert.equal(typeof strings.en[name], 'string', name);
});

test('damaged or old choices never break the page', () => {
  const fresh = { volume: { music: .7, room: .7 }, alerts: true, chosen: false, actions: false, song: null, songAt: 0, order: 'all', calm: { on: [], level: {}, file: {} }, focus: null,
    radios: [], liked: [], never: [], stations: ['lofi', 'chillhop', 'jazz', 'piano', 'rock', 'metal'], breaks: false, small: false, every: 14, stop: 1 };
  for (const kept of [null, 'x', 7, [], { volume: 'loud', song: 'gone', calm: 3, focus: 'x' }]) {
    const { mixes, ...rest } = cleanSounds(kept);
    assert.deepEqual(rest, fresh);
    assert.equal(mixes.length, 3, 'a few mixes to start from');
  }
  assert.deepEqual(cleanSounds({ mixes: [] }).mixes, [], 'taken away stays away');
  assert.deepEqual(cleanSounds({ mixes: [{ on: ['gone'] }, 7, { on: ['cat', 'gone'], level: { cat: 9 } }] }).mixes, [{ on: ['cat'], level: {}, file: {} }]);
  assert.deepEqual(cleanSounds({ volume: .3 }).volume, { music: .3, room: .3 }, 'one volume for both, from before');
  assert.deepEqual(cleanSounds({ volume: { music: 0, room: 2 } }).volume, { music: 0, room: .7 });
  assert.deepEqual([{ alerts: false }, { alerts: false, chosen: true }, { alerts: true }].map(kept => cleanSounds(kept).alerts), [true, false, true], 'on until you turn it off');
  const kept = cleanSounds({ calm: { on: ['fire', 'gone'], level: { fire: 2, rain: .2 }, file: { fire: 'rain-soft', breeze: 'breeze-soft' } } });
  assert.deepEqual(kept.calm, { on: ['fire'], level: { rain: .2 }, file: { breeze: 'breeze-soft' } });
});

test('it is silent at first, and loads only what is turned on', async () => {
  const page = await enter();
  await openPanel(page, 'sound');
  assert.equal(await page.locator('.sound-tile[aria-pressed=true], [data-level], [data-mix][aria-pressed=true]').count(), 0);
  assert.deepEqual(page.heard, []);
  await tap(page, 'fire');
  await heard(page, 'fire-soft');
  assert.equal(await pressed(page, 'fire'), 'true');
  await page.locator('#sounds select[data-kind=fire]').selectOption('fire-low');
  await heard(page, 'fire-low');
  await tap(page, 'rain');
  await heard(page, 'rain-soft');
  await level(page, 'rain').locator('input').fill('0.6');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:sounds')).calm.level.rain), .6);
  assert.deepEqual(page.heard, ['fire-soft', 'fire-low', 'rain-soft']);

  await page.click('#sound-tab-songs');
  await page.click('[data-pick=lofi-b]');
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
  assert.equal(await pressed(page, 'fire'), 'true', 'still chosen');
  assert.ok(await page.isVisible('.sound-on.paused'));
  assert.deepEqual(page.heard, []);
  await pause(page, 'room').click();
  await heard(page, 'fire-low');
  assert.ok(!page.heard.includes('song-chill'), 'the music stays paused');
});

test('a tap on the fire in the room lights its sound, and another puts it out', async () => {
  const page = await enter(), fire = () => page.click('#hearth');
  await fire();
  await heard(page, 'fire-soft');
  await openPanel(page, 'sound');
  assert.equal(await pressed(page, 'fire'), 'true');
  await pause(page, 'room').click();
  await closePanel(page);
  await fire(); // chosen but paused: it goes on
  await openPanel(page, 'sound');
  assert.equal(await pressed(page, 'fire'), 'true');
  assert.ok(await page.isHidden('.sound-on.paused'));
  await closePanel(page);
  await fire();
  await openPanel(page, 'sound');
  assert.equal(await pressed(page, 'fire'), 'false');
  assert.deepEqual(page.errors, []);
});

test('a mix is kept with one tap, played with another, and taken away again', async () => {
  const page = await enter();
  await openPanel(page, 'sound');
  const mixes = () => page.$$eval('[data-mix]', buttons => buttons.map(button => [button.getAttribute('aria-label'), button.getAttribute('aria-pressed')].join())), before = await mixes();
  assert.deepEqual(before, ['壁炉、下雨,false', '夜晚森林、虫鸣、溪流,false', '微风、海浪,false']);
  assert.ok(await page.isHidden('[data-do=keep]'), 'nothing to keep yet');
  await tap(page, 'cat');
  await tap(page, 'rain');
  await level(page, 'cat').locator('input').fill('0.9');
  await page.click('[data-do=keep]');
  assert.deepEqual(await mixes(), ['下雨、猫呼噜,true', ...before]);
  await page.click('[data-mix] >> nth=2');
  await heard(page, 'ear-stream');
  assert.equal(await page.locator('[data-level]').count(), 3);
  await page.click('[data-mix] >> nth=0');
  assert.equal(await level(page, 'cat').locator('input').inputValue(), '0.9', 'as loud as it was kept');
  await level(page, 'rain').locator('[data-off]').click();
  assert.equal(await page.getAttribute('[data-do=keep]', 'aria-pressed'), 'false', 'another mix now');
  await tap(page, 'rain');
  await page.click('[data-do=keep]');
  assert.deepEqual(await mixes(), before);
  assert.deepEqual(page.errors, []);
});

test('the music and the room have their own pause and volume', async () => {
  const page = await enter();
  await openPanel(page, 'sound');
  await tap(page, 'fire');
  await page.click('#sound-tab-songs');
  const song = page.locator('[data-pick=song-chill]');
  const playing = async () => [await song.getAttribute('aria-pressed') === 'true', await page.locator('.sound-on.paused').count() === 0];
  await song.click();
  await heard(page, 'song-chill');
  assert.deepEqual(await playing(), [true, true]);
  await pause(page, 'music').click();
  assert.deepEqual(await playing(), [false, true], 'only the music stops');
  assert.equal(await page.textContent('[data-part=music] b'), strings.zh.soundSongChill, 'and is remembered');
  await pause(page, 'music').click();
  await pause(page, 'room').click();
  assert.deepEqual(await playing(), [true, false]);
  await song.click();
  assert.deepEqual(await playing(), [false, false], 'the song itself pauses too');
  await page.locator('[data-part=music] input').fill('0.2');
  await page.locator('[data-part=room] input').fill('0.9');
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:sounds')).volume), { music: .2, room: .9 });
  await page.reload();
  await roomReady(page);
  await openPanel(page, 'sound');
  assert.deepEqual(await page.$$eval('.sound-player input', bars => bars.map(bar => bar.value)), ['0.2', '0.9']);
  assert.deepEqual(page.errors, []);
});

// A second of a quiet tone.
function tone(name, seconds = 1) {
  const rate = 8000, body = Buffer.alloc(rate * seconds * 2), head = Buffer.alloc(44);
  for (let i = 0; i < rate * seconds; i++) body.writeInt16LE(Math.round(2000 * Math.sin(i / 4)), i * 2);
  head.write('RIFF', 0); head.writeUInt32LE(36 + body.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(body.length, 40);
  return { name, mimeType: 'audio/wav', buffer: Buffer.concat([head, body]) };
}

test('your own music plays one song after the other, stays after a reload and is never sent', async () => {
  const page = await enter(), sent = [];
  page.on('request', request => { if (request.method() !== 'GET') sent.push(request.url()); });
  page.on('websocket', ws => ws.on('framesent', frame => sent.push(String(frame.payload))));
  await openPanel(page, 'sound');
  await page.click('#sound-tab-songs');
  const names = () => page.locator('.song-list [data-pick]').allTextContents(), add = async (files, button = '[data-add=Files]') => {
    const chooser = page.waitForEvent('filechooser');
    await page.click(button);
    await (await chooser).setFiles(files);
  };
  await add([tone('Two_moons <b>.wav', 60), tone('01 First.wav'), { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') }], '[data-tape=mine]');
  await until(page, 'both songs', () => document.querySelectorAll('.song-list [data-pick]').length === 2);
  assert.deepEqual(await names(), ['01 First', 'Two moons <b>'], 'in order, without the text file');
  await add([tone('01 First.wav')]);
  await page.click('.song-list [data-pick] >> nth=0');
  await until(page, 'the next song', () => document.querySelector('[data-part=music] b').textContent === 'Two moons <b>');
  assert.deepEqual(await page.$$eval('.song-list [data-pick]', rows => rows.map(row => row.getAttribute('aria-pressed'))), ['false', 'true'], 'the same file is not added twice');
  await page.screenshot({ path: join(output, 'sound-mine.png') });
  await page.reload();
  await roomReady(page);
  await openPanel(page, 'sound');
  await page.click('#sound-tab-songs'); // on the tape that plays
  await until(page, 'the songs again', () => document.querySelectorAll('.song-list [data-pick]').length === 2);
  assert.equal(await page.textContent('[data-part=music] b'), 'Two moons <b>');
  await page.click('.song-list [data-away] >> nth=1');
  await until(page, 'only one left', () => document.querySelectorAll('.song-list [data-pick]').length === 1);
  assert.equal(await page.textContent('[data-part=music] b'), strings.zh.soundSongs, 'what was playing is gone too');
  await add([{ name: 'broken.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('not music') }]);
  await page.click('.song-list [data-pick] >> text=broken');
  await until(page, 'the next song that works', () => document.querySelector('[data-part=music] b').textContent === '01 First');
  assert.ok(!sent.some(text => /First|moons/.test(text)));
  assert.deepEqual(page.errors, []);
});

test('a song goes on from where it was on the next page, a loop and a file of your own', async () => {
  const page = await enter();
  await page.addInitScript(() => {
    window.loops = []; // where each loop began
    window.players = new Set();
    const { start } = AudioBufferSourceNode.prototype, { play } = HTMLMediaElement.prototype;
    AudioBufferSourceNode.prototype.start = function (when, offset = 0) { if (this.loop) loops.push(offset); return start.apply(this, arguments); };
    HTMLMediaElement.prototype.play = function () { players.add(this); return play.apply(this, arguments); };
  });
  const again = async () => {
    await page.reload();
    await roomReady(page);
    await openPanel(page, 'sound');
    await page.click('#sound-tab-songs');
  };
  const at = () => page.evaluate(() => Math.max(0, ...[...players].map(player => player.currentTime)));
  await again();
  await page.click('[data-pick=song-chill]');
  await until(page, 'the loop', () => loops.length > 0);
  const first = await page.evaluate(() => loops[0]);
  await sleep(2500);
  await again();
  await until(page, 'the loop again', () => loops.length > 0);
  const later = await page.evaluate(() => loops[0]) - first;
  assert.ok(later > 1.5 && later < 10, 'the loop went on after ' + later + ' seconds');

  const chooser = page.waitForEvent('filechooser');
  await page.click('[data-tape=mine]');
  await (await chooser).setFiles([tone('Long.wav', 60)]);
  await page.click('.song-list [data-pick] >> text=Long');
  await until(page, 'the file', () => [...players].some(player => player.currentTime > 3));
  await again();
  await until(page, 'the file again', () => [...players].some(player => player.currentTime > 0));
  const place = await at();
  assert.ok(place > 2.5 && place < 20, 'the file went on after ' + place + ' seconds');
  await pause(page, 'music').click(); // paused, it waits there
  await again();
  await pause(page, 'music').click();
  await until(page, 'the file once more', () => [...players].some(player => player.currentTime > 0));
  assert.ok(await at() >= place - .5, 'also after a pause');
  assert.deepEqual(page.errors, []);
});

test('a folder of music shows a song that is added later', async t => {
  const page = await newProfile({ viewport: { width: 393, height: 851 } });
  t.after(() => page.context().close());
  await page.goto(server.url + roomPath());
  await roomReady(page);
  // The browser's own store stands in for a folder on the computer: its window cannot be opened here.
  const put = (name, bytes) => page.evaluate(async ([name, bytes]) => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('Lofi', { create: true }), steps = name.split('/'), last = steps.pop();
    let place = folder;
    for (const step of steps) place = await place.getDirectoryHandle(step, { create: true });
    const file = await (await place.getFileHandle(last, { create: true })).createWritable();
    await file.write(new Uint8Array(bytes));
    await file.close();
    window.showDirectoryPicker = async () => folder;
  }, [name, [...tone('', 5).buffer]]);
  await put('b.wav');
  await put('more/a.wav');
  await put('cover.jpg');
  await openPanel(page, 'sound');
  await page.click('#sound-tab-songs');
  await page.click('[data-tape=folder]');
  await until(page, 'its name', () => document.querySelector('[data-tape=folder]').textContent === 'Lofi');
  await until(page, 'the folder', () => document.querySelectorAll('.song-list [data-pick]').length === 2);
  assert.deepEqual(await page.locator('.song-list [data-pick]').allTextContents(), ['a', 'b']);
  await page.click('.song-list [data-pick] >> nth=0');
  await until(page, 'it plays', () => document.querySelector('.song-list [data-pick]').getAttribute('aria-pressed') === 'true');
  await put('c.wav');
  await page.reload();
  await roomReady(page);
  await until(page, 'the new song', () => document.querySelectorAll('.song-list [data-pick]').length === 3);
  await openPanel(page, 'sound');
  await page.click('#sound-tab-songs');
  await page.click('.song-list [data-away]');
  await until(page, 'no folder', () => !document.querySelector('.song-list [data-pick]'));
  assert.deepEqual(page.errors, []);
});

test('the panel is names and switches, and the credits are in the settings', async () => {
  const page = await enter();
  await openPanel(page, 'sound');
  assert.equal(await page.locator('#sounds p, #sounds a').count(), 0);
  await page.click('#sound-tab-more');
  for (const [what, first] of [['alerts', true], ['actions', false], ['breaks', false], ['small', false]]) {
    const button = page.locator(`[data-allow=${what}]`);
    assert.equal(await button.getAttribute('aria-checked'), String(first), what);
    await button.click();
    assert.equal(await button.getAttribute('aria-checked'), String(!first), what);
    assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem('body-doubling:sounds'))[key], what), !first);
  }
  await closePanel(page);
  await openPanel(page, 'settings');
  assert.ok(await page.isVisible('#settings-panel a[href="/sounds/credits.txt"]'));
});

test('a focus keeps a mix of its own once it is changed', async () => {
  const page = await enter();
  await openPanel(page, 'sound');
  await tap(page, 'fire');
  await closePanel(page);
  await startFocus(page);
  await openPanel(page, 'sound');
  assert.equal(await pressed(page, 'fire'), 'true', 'the sound goes on into the focus');
  await tap(page, 'rain');
  await tap(page, 'fire');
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
    await tap(page, 'birds');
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

test('the room sounds the way it looks, and the dice puts sounds together', async () => {
  const page = await enter(), on = () => page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:sounds') ?? '{}').calm?.on ?? []);
  await openPanel(page, 'view');
  await page.click('.seg [data-weather=rain]');
  await heard(page, 'rain-soft');
  await page.click('.seg [data-weather=snow]');
  assert.deepEqual(await on(), ['breeze']);
  await page.click('.seg [data-weather=clear]');
  assert.deepEqual(await on(), []);
  await closePanel(page);
  await page.click('#hearth');
  await heard(page, 'fire-soft');
  await page.click('#hearth');
  assert.deepEqual(await on(), []);
  await openPanel(page, 'sound');
  await page.click('[data-do=dice]');
  const first = await on();
  assert.ok(first.length > 1);
  await page.click('[data-do=dice]');
  assert.notDeepEqual(await on(), first);
  assert.equal(await page.locator('[data-level]').count(), (await on()).length);
  assert.deepEqual(page.errors, []);
});

test('the music stops for a break and goes on where it was', async () => {
  const page = await enter(), title = () => page.textContent('[data-part=music] b');
  await openPanel(page, 'sound');
  await tap(page, 'rain');
  await page.click('#sound-tab-songs');
  await page.click('.song-list [data-pick] >> nth=0');
  await heard(page, 'lofi-b');
  await page.click('#sound-tab-more');
  assert.ok(await page.isHidden('.quiet'));
  await page.click('[data-allow=small]');
  await page.click('[data-allow=breaks]');
  await page.click('[data-more=stop]');
  assert.deepEqual(await page.locator('.quiet output').allTextContents(), ['14', '2']);
  await page.screenshot({ path: join(output, 'sounds-quiet.png') });
  await closePanel(page);
  await startFocus(page);
  await shiftTurn(page, { from: -14.5 * 60_000, end: 35.5 * 60_000 }); // half a minute into the first pause
  await openPanel(page, 'sound');
  await until(page, 'a pause', () => /^☕ 1:\d\d$/.test(document.querySelector('[data-part=music] b').textContent));
  assert.equal(await page.textContent('[data-part=room] b'), '下雨', 'the rain goes on');
  await page.click('[data-part=music] [data-do=pause]');
  await until(page, 'music through the pause', () => !document.querySelector('[data-part=music] b').textContent.includes('☕'));
  assert.equal(await title(), strings.zh.soundLofiB);
  assert.deepEqual(page.errors, []);
});
