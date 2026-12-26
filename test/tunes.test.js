// Songs from Jamendo: the lists, what is played after what, and hearing them together. A small server stands in for Jamendo.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { cleanShare } from '../public/share.js';
import { isRadio, isTune, stationIn, styles } from '../public/tunes.js';
import { launch, newUser, openPanel, output, roomPath, roomReady, startServer, until } from './helpers.js';

let server, browser, jamendo;
const asked = [];
const song = (id, name, more = {}) => ({ id: String(id), name, artist_name: 'Band ' + id, duration: 200, audio: `https://prod-1.storage.jamendo.com/?trackid=${id}`, shareurl: 'https://www.jamendo.com/track/' + id, ...more });
before(async () => {
  jamendo = createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost'), tag = url.searchParams.get('tags');
    asked.push(url);
    const results = url.pathname.endsWith('/similar/') ? [song(91, 'Alike')]
      : tag === 'rock' ? [song(1, 'One <b>'), song(2, 'Two'), song(3, 'Three'), song(4, 'Elsewhere', { audio: 'https://evil.example/a.mp3' }), song('x', 'No number')] : tag === 'lofi' ? [song(7, 'Seven')] : url.searchParams.get('search') === '初音 miku' ? [song(8, 'Found')] : url.searchParams.get('search') === 'vocaloid' ? Array.from({ length: 9 }, (_, i) => song(50 + i, 'Voice ' + i)) : [];
    response.end(JSON.stringify({ headers: { status: 'success' }, results }));
  }).listen(0);
  await new Promise(resolve => jamendo.once('listening', resolve));
  server = await startServer({ env: { JAMENDO_ID: 'an-id', JAMENDO_URL: `http://localhost:${jamendo.address().port}/` } });
  browser = await launch();
});
after(async () => { await browser?.close(); await server?.stop(); jamendo?.close(); });

// 200 seconds of silence, 8 bits at 8000 a second.
const audio = Buffer.concat([Buffer.from('RIFF----WAVEfmt '), Buffer.from(new Uint32Array([16, 0x10001, 8000, 8000, 0x80001]).buffer), Buffer.from('data'), Buffer.from(new Uint32Array([1_600_000]).buffer), Buffer.alloc(1_600_000, 128)]);
audio.writeUInt32LE(audio.length - 8, 4);
async function enter(path = roomPath(), open = true) {
  const page = await newUser(browser, { viewport: { width: 393, height: 851 } });
  page.played = [];
  await page.route('https://prod-1.storage.jamendo.com/**', route => {
    page.played.push(new URL(route.request().url()).searchParams.get('trackid'));
    const from = Number(/bytes=(\d+)/.exec(route.request().headers().range ?? '')?.[1] ?? 0);
    return route.fulfill({ status: 206, contentType: 'audio/wav', body: audio.subarray(from), headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${from}-${audio.length - 1}/${audio.length}`, 'Access-Control-Allow-Origin': open ? '*' : 'https://www.jamendo.com' } });
  });
  await page.addInitScript(() => { window.players = []; const { Audio } = window; window.Audio = function (...more) { const made = new Audio(...more); window.players.push(made); return made; }; });
  await page.goto(server.url + path);
  await roomReady(page);
  await openPanel(page, 'sound');
  await page.click('#sound-tab-songs');
  return page;
}
const rock = async page => { await page.click('[data-tape=jam]'); await page.click('.song-styles [data-style=rock]'); await until(page, 'the list', () => document.querySelectorAll('.song-list [data-pick^="jam:rock/"]').length === 3); };
const now = page => page.evaluate(() => { const player = window.players.findLast(one => !one.paused); return player ? { at: player.currentTime, song: new URL(player.src).searchParams.get('trackid') } : null; });
const plays = page => until(page, 'music', () => window.players.some(one => !one.paused && one.currentTime > 0));

test('only known lists and songs count', async () => {
  for (const good of ['jam:lofi/1', 'jam:rock-sung/123', 'jam:like-5/6', 'jam:find-%E5%88%9D%E9%9F%B3%20miku/9']) assert.ok(isTune(good), good);
  for (const bad of ['jam:lofi', 'jam:polka/1', 'jam:lofi/x', 'jam:like-x/1', 'jam:find-/1', 'jam:find-%20/1', 'jam:find-%FF/1', 'jam:find-a b/1', 'lofi-b', null, 'xjam:lofi/1']) assert.ok(!isTune(bad), String(bad));
  assert.deepEqual(cleanShare({ song: 'jam:lofi/1', at: 5 }, 10), { song: 'jam:lofi/1', at: 5 });
  assert.equal((await fetch(server.url + '/api/tunes/polka')).status, 404);
  assert.equal((await fetch(server.url + '/api/tunes/find-%FF')).status, 404);
  const lists = await Promise.all([1, 2].map(async () => (await fetch(server.url + '/api/tunes/rock')).json()));
  assert.deepEqual(lists[0], lists[1]);
  assert.deepEqual(lists[0].songs.map(({ id }) => id).sort(), ['1', '2', '3'], 'songs from anywhere else are left out');
  assert.equal(asked.filter(url => url.searchParams.get('tags') === 'rock').length, 1, 'asked once');
  assert.equal(asked.filter(url => url.searchParams.get('search') === 'rock').length, 1, 'few have the tag, so the word is looked for as well');
  assert.equal(asked.find(url => url.searchParams.get('tags') === 'rock').searchParams.get('vocalinstrumental'), 'instrumental');
});

test('songs follow each other; liked ones bring others like them, disliked ones never come back', async () => {
  const page = await enter();
  await rock(page);
  await page.screenshot({ path: join(output, 'tunes.png') });
  const [first, second] = await page.$$eval('.song-list [data-pick]', all => all.map(one => one.dataset.pick));
  await page.click('.song-list [data-pick] >> nth=0');
  await plays(page);
  assert.equal(await page.getAttribute('.song-list a', 'href'), 'https://www.jamendo.com/track/' + first.split('/')[1]);
  await page.evaluate(() => { const player = window.players.at(-1); player.currentTime = player.duration - .2; });
  await until(page, 'the next one', song => document.querySelector(`[data-pick="${song}"]`).getAttribute('aria-pressed') === 'true', second);
  assert.equal(await page.evaluate(() => window.players.length), 1, 'an iPhone plays the next one only in the same player');
  await page.click('.song-list [data-do=never]');
  await until(page, 'it is gone', song => !document.querySelector(`[data-pick="${song}"]`), second);
  await page.click('.song-list [data-do=like]');
  await until(page, 'songs like it', () => document.querySelector('[data-style^=like]'));
  await page.click('[data-part=music] [data-do=next]');
  await until(page, 'one that is alike', () => document.querySelector('[data-part=music] b').textContent === 'Alike · Band 91');
  await page.click('[data-tape=jam]');
  await page.click('.song-styles [data-style=rock]');
  await page.click('[data-do=sung]');
  await until(page, 'songs with singing', () => document.querySelector('[data-pick^="jam:rock-sung/"]'));
  assert.equal(asked.at(-1).searchParams.get('vocalinstrumental'), 'vocal');
  assert.deepEqual(page.errors, []);
});

test('two hear the same song at the same moment, and the same one after it', async () => {
  const path = roomPath(), [a, b] = await Promise.all([enter(path), enter(path)]);
  await rock(a);
  await a.click('.song-list [data-pick] >> nth=0');
  await plays(a);
  await a.evaluate(() => { window.players.at(-1).currentTime = 190; });
  await a.click('.pal.mine'); // one tap shows what plays
  await until(b, 'the name', () => / · Band \d$/.test(document.querySelector('.pal:not(.mine)').querySelector('.pal-song').textContent));
  await b.click('.pal:not(.mine)');
  await plays(b);
  const near = async () => { const [x, y] = await Promise.all([now(a), now(b)]); return x && y && x.song === y.song && Math.abs(x.at - y.at) < 1.6 ? x : null; };
  const before = await near();
  assert.ok(before?.at > 188, JSON.stringify([await now(a), await now(b)]));
  let then = null;
  for (let i = 0; i < 40 && !(then && then.song !== before.song); i++) { await a.waitForTimeout(500); then = await near(); }
  assert.notEqual(then?.song, before.song);
  assert.equal(await b.locator('.pal.on').count(), 2);
  assert.deepEqual([a.errors, b.errors], [[], []]);
});

test('where Jamendo does not let the page mix its songs, the browser plays them', async () => {
  const page = await enter(roomPath(), false);
  await rock(page);
  await page.click('.song-list [data-pick] >> nth=0');
  await plays(page);
  await page.locator('[data-part=music] input').fill('0.2');
  assert.equal(await page.evaluate(() => window.players.findLast(one => !one.paused).volume), .2);
  assert.deepEqual(page.errors.filter(error => !/CORS/.test(error)), []);
});

test('every style is one tap further, and a search becomes a station', async () => {
  const page = await enter();
  await page.click('[data-tape=jam]');
  await page.click('[data-do=every]');
  await page.screenshot({ path: join(output, 'tunes-every.png') });
  assert.equal(await page.locator('.tune-groups [data-style]').count(), styles.length);
  assert.ok(!(await page.locator('.tune-groups').textContent()).includes('sound'), 'every one has a name');
  await page.click('.tune-groups [data-style=vocaloid]:visible');
  await page.click('[data-do=every]');
  assert.equal(await page.isVisible('.tune-groups [data-style=vtuber]'), false, 'too few songs');
  await page.click('[data-do=every]');
  await until(page, 'its songs', () => document.querySelectorAll('.song-list [data-pick]').length === 9);
  assert.equal(asked.findLast(url => url.searchParams.get('tags') === 'vocaloid').searchParams.get('vocalinstrumental'), null, 'sung or not');
  assert.equal(await page.getAttribute('.song-styles [data-style=vocaloid]', 'aria-pressed'), 'true');
  await page.click('[data-do=search]');
  await page.fill('.tune-search input', ' 初音  Miku ');
  await page.press('.tune-search input', 'Enter');
  await until(page, 'what was found', () => document.querySelector('.song-list [data-pick^="jam:find-"]'));
  await page.screenshot({ path: join(output, 'tunes-search.png') });
  assert.equal(await page.textContent('.song-styles [aria-pressed=true]'), '初音 miku');
  await page.reload();
  await roomReady(page);
  await openPanel(page, 'sound');
  await page.click('#sound-tab-songs');
  await page.click('[data-tape=jam]');
  await page.click('.song-styles [data-style^=find-]');
  await page.click('[data-drop]');
  await until(page, 'the station is gone', () => !document.querySelector('[data-style^=find-]'));
  assert.deepEqual(page.errors, []);
});

test('a pasted radio address plays, and stays on this device', async () => {
  assert.equal(stationIn(' https://radio.example/live '), 'radio:https://radio.example/live');
  for (const bad of ['http://radio.example/live', 'javascript:alert(1)', 'https://me:secret@radio.example/', 'radio', '']) assert.equal(stationIn(bad), null, bad);
  assert.ok(!isRadio('radio:http://radio.example/'));
  assert.equal(cleanShare({ song: 'radio:https://radio.example/live', at: 5 }, 10), null);
  const page = await enter();
  await page.route('https://radio.example/**', route => route.fulfill({ contentType: 'audio/wav', body: audio }));
  await page.click('[data-tape=radio]');
  await page.fill('.radio-add input', 'https://radio.example/live');
  await page.press('.radio-add input', 'Enter');
  await plays(page);
  await page.screenshot({ path: join(output, 'tunes-radio.png') });
  assert.equal(await page.textContent('[data-part=music] b'), 'radio.example/live');
  await page.click('[data-station]');
  await until(page, 'it is gone', () => !document.querySelector('[data-station]') && window.players.every(one => one.paused));
  assert.deepEqual(page.errors, []);
});

test('songs can be shuffled or repeated, and the one shown to the friend changes along', async () => {
  const path = roomPath(), [a, b] = await Promise.all([enter(path), enter(path)]), song = page => page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:sounds')).song);
  await rock(a);
  assert.equal(await a.textContent('[data-do=sung]'), '有人声');
  await a.screenshot({ path: join(output, 'tunes-tools.png') });
  await a.click('.song-list [data-pick] >> nth=0');
  await plays(a);
  const first = await song(a), end = () => a.evaluate(() => { const player = window.players.at(-1); player.currentTime = player.duration - .2; });
  const theirs = () => b.textContent('.pal:not(.mine)');
  await a.click('.pal.mine');
  await until(b, 'the first song', () => document.querySelector('.pal:not(.mine)').textContent.includes('Band'));
  const before = await theirs();
  await a.click('[data-part=music] [data-do=next]');
  await until(b, 'the next song', before => { const now = document.querySelector('.pal:not(.mine)').textContent; return now.includes('Band') && now !== before; }, before);
  assert.notEqual(await song(a), first);
  await a.click('[data-do=order]');
  await a.click('[data-do=order]');
  assert.equal(await a.textContent('[data-do=order]'), '单曲循环');
  const again = await song(a);
  await plays(a);
  await end();
  await until(a, 'the same one again', () => window.players.some(one => !one.paused && one.currentTime > 0 && one.currentTime < 20));
  assert.equal(await song(a), again);
  await b.click('.pal:not(.mine)');
  await until(a, 'no order of their own while two listen', () => !document.querySelector('[data-do=order]'));
  assert.deepEqual([a.errors, b.errors], [[], []]);
});
