// Songs you two show each other: the two cat tapes in the sound panel.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { cleanShare, linkFor, readLink } from '../public/share.js';
import { presets, shirts } from '../public/looks.js';
import { songs } from '../public/sounds.js';
import { together } from '../public/share.js';
import { strings } from '../public/strings.js';
import { launch, newUser, openPanel, output, roomPath, roomReady, startServer, until } from './helpers.js';

const track = '4uLU6hMCjMI75M1A2tKUQC', video = 'dQw4w9WgXcQ';
let server, browser, lookup;
const asked = [];
before(async () => {
  // Stands in for Spotify and YouTube.
  lookup = createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost').searchParams.get('url');
    asked.push({ url, headers: request.headers });
    response.end(JSON.stringify(url.includes('spotify') ? { title: 'Paper Lantern <i>' } : { title: 'Night Walk', author_name: 'Some Band - Topic' }));
  }).listen(0);
  await new Promise(resolve => lookup.once('listening', resolve));
  server = await startServer({ env: { SONG_LOOKUP: `http://localhost:${lookup.address().port}/oembed` } });
  browser = await launch();
});
after(async () => { await browser?.close(); await server?.stop(); lookup?.close(); });

async function enter(path) {
  const page = await newUser(browser, { viewport: { width: 393, height: 851 } });
  await page.goto(server.url + path);
  await roomReady(page);
  await openPanel(page, 'sound');
  await page.click('#sound-tab-songs');
  return page;
}
// 0: your own tape, 1: your friend's.
const whose = ['.pal.mine', '.pal:not(.mine)'];
const pal = (page, n) => page.locator(whose[n]);
const says = (page, n, text) => until(page, 'the tape to say ' + text, ([tape, text]) => document.querySelector(tape)?.querySelector('.pal-song').textContent.trim() === text, [whose[n], text]);

test('links to songs are understood, everything else is refused', () => {
  assert.deepEqual(together, songs);
  assert.deepEqual(readLink(`https://open.spotify.com/intl-de/track/${track}?si=abc`), { app: 'spotify', id: track });
  for (const link of [`https://music.youtube.com/watch?v=${video}&si=x`, `https://youtu.be/${video}?t=3`, `listen: https://www.youtube.com/watch?v=${video}`]) assert.deepEqual(readLink(link), { app: 'youtube', id: video });
  for (const link of ['', 'hello', 'https://open.spotify.com/playlist/' + track, 'https://evil.example/track/' + track, 'javascript:alert(1)', 'https://youtu.be/short']) assert.equal(readLink(link), null, link);
  const now = 1e12;
  for (const share of [null, 7, { song: 'gone', at: now }, { song: 'lofi-b', at: now + 60_000 }, { song: 'lofi-b', at: 'x' }, { app: 'spotify', id: '../x' }, { app: 'constructor', id: track }]) assert.equal(cleanShare(share, now), null);
  const share = cleanShare({ app: 'spotify', id: track, title: ' A\nB ', artist: 'C', more: 1 }, now);
  assert.deepEqual(share, { app: 'spotify', id: track, title: 'A B', artist: 'C' });
  assert.equal(linkFor(share, 'spotify'), 'https://open.spotify.com/track/' + track);
  assert.equal(linkFor(share, 'youtube'), 'https://music.youtube.com/search?q=A%20B%20C');
  assert.equal(linkFor({ ...share, title: '', artist: '' }, 'youtube'), 'https://open.spotify.com/track/' + track, 'without a name only the song itself can be opened');
});

test('one of Nearo’s songs plays from the same place for both, until one stops', async () => {
  const path = roomPath(), a = await enter(path), b = await enter(path);
  assert.ok(await b.isHidden('#radio.shared'));
  await pal(a, 0).click();
  await a.click('[data-together=song-moody]');
  await says(b, 1, 'Moody Lofi');
  assert.equal(await b.evaluate(() => document.querySelectorAll('.pal.on').length), 1);
  assert.equal(await b.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:sounds') ?? '{}').song ?? null), null, 'nothing plays by itself');
  assert.equal(await b.locator('#radio.shared').count(), 1, 'a note over the radio');
  await pal(b, 1).click();
  await until(a, 'both tapes to turn', () => document.querySelectorAll('.pal.on').length === 2);
  const began = page => page.evaluate(() => JSON.parse(sessionStorage.getItem('body-doubling:sounds-together')));
  assert.deepEqual(await began(a), await began(b));
  await a.screenshot({ path: join(output, 'share-together.png') });
  await a.click('[data-part=music] [data-do=pause]');
  await until(b, 'the tape of A to be empty', () => !document.querySelector('.pal:not(.mine)').classList.contains('on'));
  assert.equal(await b.getAttribute('[data-part=music] [data-do=pause]', 'aria-label'), strings.zh.soundPause(strings.zh.soundSongs), 'B listens on');
  await b.reload();
  await roomReady(b);
  await openPanel(b, 'sound');
  await b.click('#sound-tab-songs');
  await says(a, 1, 'Moody Lofi');
  assert.deepEqual([a.errors, b.errors], [[], []]);
});

test('a song from a music app opens in the app the other one uses', async () => {
  const path = roomPath(), a = await enter(path), b = await enter(path);
  await pal(a, 0).click();
  await a.fill('.pal-form input', 'not a link');
  await a.keyboard.press('Enter');
  assert.ok(await a.isVisible('.pal-form'));
  await a.fill('.pal-form input', `https://music.youtube.com/watch?v=${video}&si=who-shared-it`);
  await says(a, 0, 'Night Walk · Some Band');
  await says(b, 1, 'Night Walk · Some Band');
  await pal(b, 1).click();
  assert.deepEqual(await b.$$eval('.pal-apps a', links => links.map(link => link.href)), ['https://open.spotify.com/search/Night%20Walk%20Some%20Band', 'https://music.youtube.com/watch?v=' + video]);
  await b.screenshot({ path: join(output, 'share-app.png') });
  await b.context().route(/spotify|youtube/, route => route.abort());
  await b.click('.pal-apps [data-app=spotify]');
  await until(b, 'the tape to open Spotify from now on', () => document.querySelector('a.pal')?.href.startsWith('https://open.spotify.com/search/'));
  // The other way round. The page already knows that A uses YouTube Music.
  await pal(b, 0).click();
  await b.fill('.pal-form input', 'https://open.spotify.com/track/' + track);
  await says(a, 1, 'Paper Lantern <i>');
  assert.equal(await pal(a, 1).getAttribute('href'), 'https://music.youtube.com/search?q=Paper%20Lantern%20%3Ci%3E');
  assert.ok(!asked.some(({ url }) => url.includes('who-shared-it')), 'only the song is looked up');
  await pal(a, 0).click();
  await until(b, 'taken back', () => !document.querySelector('a.pal'));
  await b.close();
  await until(a, 'gone with the page', () => !document.querySelector('a.pal'));
  assert.deepEqual(a.errors, []);
});

test('the black cat\'s tape is left and the white cat\'s right, for both', async () => {
  const path = roomPath(), wear = (page, look) => page.evaluate(look => { localStorage.setItem('body-doubling:look', JSON.stringify(look)); }, look);
  // The white one comes first, so the seats are the other way round.
  const white = await enter(path), black = await enter(path);
  for (const [page, look] of [[white, presets.white], [black, presets.black]]) {
    await wear(page, look);
    await page.reload();
    await roomReady(page);
    await openPanel(page, 'sound');
    await page.click('#sound-tab-songs');
  }
  const row = page => page.$$eval('.pal', tapes => tapes.map(tape => [tape.classList.contains('mine'), tape.querySelector('svg rect').getAttribute('fill')]));
  const [dark, light] = [shirts[presets.black.shirt], shirts[presets.white.shirt]];
  for (const page of [white, black]) await until(page, 'both hoods', ([dark, light]) => [...document.querySelectorAll('.pal')].map(tape => tape.querySelector('svg rect').getAttribute('fill')).join() === [dark, light].join(), [dark, light]);
  assert.deepEqual(await row(black), [[true, dark], [false, light]]);
  assert.deepEqual(await row(white), [[false, dark], [true, light]]);
  await white.screenshot({ path: join(output, 'share-sides.png') });
  await black.close();
  await white.reload(); // alone
  await roomReady(white);
  await openPanel(white, 'sound');
  await white.click('#sound-tab-songs');
  assert.deepEqual(await row(white), [[false, dark], [true, light]]);
  assert.deepEqual(white.errors, []);
});
