// Two people in a room: looks reach the friend, and rooms take the friend's name.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { closePanel, launch, mySeat, newUser, openPanel, roomPath, roomReady, seatLook, setMyName, startFocus, startServer, toBreak, until, pickLook } from './helpers.js';

let server, browser;
const users = [];
const user = async () => { const page = await newUser(browser); users.push(page); return page; };
const friendHere = page => until(page, 'friend online', () => document.querySelectorAll('.seat.wavable').length === 1);
const roomName = page => page.inputValue('#room-name');
const nameBecomes = (page, name) => until(page, 'room name ' + name, n => document.getElementById('room-name').value === n, name);
const stored = (page, path) => page.evaluate(p => JSON.parse(localStorage.getItem('body-doubling:rooms')).find(r => r.path === p), path);

before(async () => {
  server = await startServer();
  browser = await launch();
});

after(async () => {
  await browser?.close();
  await server?.stop();
});

test('the home is furnished for both, and not during a focus', async () => {
  const room = server.url + roomPath();
  const a = await user(), b = await user();
  await a.goto(room);
  await b.goto(room);
  await friendHere(a);
  await friendHere(b);
  const chosen = page => page.evaluate(() => [...document.querySelectorAll('#decor-panel [aria-pressed=true]')].map(({ dataset }) => dataset.set ?? dataset.sofa ?? dataset.rug ?? dataset.wall).join(' '));
  const becomes = (page, choice) => until(page, choice, choice => [...document.querySelectorAll('#decor-panel [aria-pressed=true]')].map(({ dataset }) => dataset.set ?? dataset.sofa ?? dataset.rug ?? dataset.wall).join(' ') === choice, choice);
  assert.equal(await chosen(a), 'cabin purple red sage');
  await openPanel(a, 'decor');
  await a.click('[data-set=blue]');
  await becomes(b, 'blue cream blue blue');
  await openPanel(b, 'decor');
  await b.click('[data-sofa=green]');
  await becomes(a, 'green blue blue');
  assert.equal(await a.textContent('#decor-value'), '混搭');
  await a.click('[data-set=christmas]');
  await becomes(b, 'christmas purple red sage');
  for (const [set, colours] of [['newyear', 'cream red sage'], ['valentine', 'purple red rose'], ['christmas', 'purple red sage']]) {
    await a.click(`[data-set=${set}]`);
    await becomes(b, set + ' ' + colours);
  }

  await closePanel(b);
  await startFocus(b);
  await until(a, 'the choices to rest', () => document.querySelector('[data-set=blue]').disabled);
  assert.equal(await a.textContent('#decor-note'), '专注结束后可以换');
  await a.reload();
  await friendHere(a);
  assert.equal(await chosen(a), 'christmas purple red sage', 'kept while someone is there');
});

test('both go out to the yard and back in, and not during a focus', async () => {
  const room = server.url + roomPath();
  const a = await user(), b = await user();
  await a.goto(room);
  await b.goto(room);
  await friendHere(a);
  await friendHere(b);
  const says = (page, words) => until(page, words, words => document.getElementById('yard-name').textContent === words, words);
  await says(a, '去院子');
  await openPanel(a, 'view');
  await a.click('#yard-go');
  await says(a, '回屋里');
  await says(b, '回屋里');
  // Their own umbrella: the other one's stays up.
  const up = page => page.getAttribute('#umbrella', 'aria-checked');
  await openPanel(a, 'view');
  await a.click('#umbrella');
  assert.equal(await up(a), 'false');
  assert.equal(await up(b), 'true');
  await a.reload();
  await friendHere(a);
  await says(a, '回屋里');
  assert.equal(await up(a), 'false', 'still away after a reload');
  await openPanel(b, 'view');
  await b.click('#yard-go');
  await says(a, '去院子');
  assert.ok(!await a.isVisible('#umbrella'));
  await startFocus(b);
  await until(a, 'the way out to rest', () => document.getElementById('yard-go').disabled);
  assert.equal(await a.textContent('#yard-note'), '专注结束后可以去');
  // A page that asks all the same stays in.
  await a.evaluate(() => { document.getElementById('yard-go').disabled = false; document.getElementById('yard-go').click(); });
  await a.waitForTimeout(500);
  assert.equal(await b.textContent('#yard-name'), '去院子');
});

test('a picked look shows on both screens and survives a reload', async () => {
  const room = server.url + roomPath();
  const a = await user(), b = await user();
  await a.goto(room);
  await b.goto(room);
  await friendHere(a);
  const seat = await mySeat(a);
  assert.deepEqual([await seatLook(a, 0), await seatLook(a, 1)], ['buzz #34323d', 'long #f1ece2'], 'default looks');

  await openPanel(a, 'look');
  await pickLook(a, 'hair', 'long');
  assert.equal(await a.getAttribute('#look-panel [data-hair=long]', 'aria-pressed'), 'true');
  await pickLook(a, 'shirt', 2);
  assert.equal(await seatLook(a, seat), 'long #7fa6c9');
  await until(b, 'B sees A\'s look', i => document.getElementById('seat' + i + '-scene').dataset.hair === 'long', seat);
  assert.equal(await seatLook(b, seat), 'long #7fa6c9');

  await openPanel(b, 'look');
  await pickLook(b, 'shirt', 3);
  await until(a, 'A sees B\'s colour', i => document.getElementById('seat' + i + '-scene').style.getPropertyValue('--shirt') === '#e0a066', 1 - seat);

  await a.reload();
  await friendHere(a);
  assert.equal(await seatLook(a, seat), 'long #7fa6c9');
});

test('outfits are kept side by side, and a look from the first version still works', async () => {
  const page = await user();
  await page.addInitScript(() => { if (!localStorage.getItem('body-doubling:look')) localStorage.setItem('body-doubling:look', '{"hair":"long","shirt":3}'); });
  await page.goto(server.url + roomPath());
  await roomReady(page);
  const worn = () => seatLook(page, 0);
  assert.equal(await worn(), 'long #e0a066', 'the old look');
  await openPanel(page, 'look');
  await page.click('[data-outfit="1"]');
  assert.equal(await worn(), 'messy #40373b', 'the second outfit starts as Wander');
  await pickLook(page, 'hairColour', 5);
  await page.click('[data-tab=outfits]');
  await page.click('[data-outfit="0"]');
  assert.equal(await worn(), 'long #e0a066', 'changing one leaves the other alone');

  // A ready-made one is added; nothing is replaced.
  await page.click('[data-do=new]');
  await page.click('[data-add=black]');
  assert.equal(await worn(), 'buzz #34323d');
  assert.equal(await page.locator('[data-outfit]').count(), 3);
  await page.click('[data-do=new]');
  await page.click('[data-add=copy]');
  assert.equal(await page.locator('[data-outfit]').count(), 4);
  assert.equal(await page.locator('[data-do=new]').count(), 0, 'four at most');
  assert.equal(await page.textContent('[data-outfit="3"]'), '黑猫 2');
  await page.click('[data-do=rename]');
  await page.fill('#look-panel input', '周末');
  await page.press('#look-panel input', 'Enter');
  assert.equal(await page.textContent('[data-outfit="3"]'), '周末');
  await page.click('[data-do=remove]');
  assert.equal(await page.locator('[data-outfit]').count(), 3);
  await page.click('#look-undo');
  assert.equal(await page.textContent('[data-outfit="3"]'), '周末', 'undo brings it back');
  for (let i = 0; i < 6; i++) await page.click('#look-undo');
  assert.equal(await page.isDisabled('#look-undo'), true);
  assert.equal(await worn(), 'long #e0a066', 'back to how it was when the panel opened');
  assert.equal(await page.locator('[data-outfit]').count(), 2);
  const wearing = () => page.evaluate(() => { const { top, hood, extras } = JSON.parse(localStorage.getItem('body-doubling:look')); return { top, hood, extras }; });
  await pickLook(page, 'top', 'sweater');
  await pickLook(page, 'hood', 'ears');
  assert.deepEqual(await wearing(), { top: 'hoodie', hood: true, extras: ['ears'] }, 'ears need clothes with a hood, and the hood up');
  await pickLook(page, 'hood', 'fox');
  await pickLook(page, 'extras', 'beret');
  assert.deepEqual(await wearing(), { top: 'hoodie', hood: false, extras: ['fox', 'beret'] }, 'a hat takes the hood down');
  await pickLook(page, 'hood', 'ears');
  await page.click('[data-tab=extras]');
  assert.equal(await page.getAttribute('[data-extras=beret]', 'aria-pressed'), 'false', 'the hood covers the hat');
  await pickLook(page, 'extras', 'beret');
  await pickLook(page, 'extras', 'beret');
  assert.deepEqual((await wearing()).extras, ['ears']);
  await page.click('[data-tab=outfits]');
  await page.click('[data-outfit="1"]');
  await page.reload();
  await roomReady(page);
  assert.equal(await worn(), 'messy #40373b', 'kept after a reload');
});

test('a room takes the friend\'s name until it is renamed by hand', async () => {
  const path = roomPath();
  const a = await user(), b = await user();
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  assert.match(await roomName(a), /^房间 \d+$/, 'a friend with no name leaves it alone');

  await setMyName(b, '小明');
  await nameBecomes(a, '小明');
  assert.equal((await stored(a, path)).auto, true);
  await setMyName(b, '阿明');
  await nameBecomes(a, '阿明');

  await openPanel(a, 'me');
  await a.fill('#room-name', '读书会');
  await a.press('#room-name', 'Enter');
  await setMyName(b, '明明');
  await until(a, 'friend name shown', () => document.querySelector('.seat.wavable strong').textContent === '明明');
  assert.equal(await roomName(a), '读书会');
  assert.equal((await stored(a, path)).auto, false);
});

test('rooms saved before the auto flag follow the "房间 N" pattern', async () => {
  const old = roomPath(), custom = roomPath();
  const c = await user(), friend = await user();
  await c.goto(server.url + '/?list');
  await c.evaluate(([old, custom]) => localStorage.setItem('body-doubling:rooms', JSON.stringify([
    { path: old, name: '房间 3', last: 1 }, { path: custom, name: '我的读书角', last: 2 },
  ])), [old, custom]);
  await setMyNameIn(friend, server.url + old, '小红');
  await c.goto(server.url + old);
  await nameBecomes(c, '小红');

  await friend.goto(server.url + custom);
  await c.goto(server.url + custom);
  await friendHere(c);
  await until(c, 'friend name shown', () => document.querySelector('.seat.wavable strong').textContent === '小红');
  assert.equal(await roomName(c), '我的读书角');
});

test('an offline friend keeps their name', async () => {
  const path = roomPath();
  const a = await user(), b = await user();
  await a.goto(server.url + path);
  await b.goto(server.url + path);
  await friendHere(a);
  await setMyName(b, '小明');
  await until(a, 'friend named', () => document.querySelector('.seat.wavable strong')?.textContent === '小明');
  const friendSeat = 1 - await mySeat(a);
  const caption = page => page.evaluate(i => ['name', 'status', 'sub'].map(part => document.getElementById('seat' + i + '-' + part).textContent), friendSeat);

  await b.close();
  await until(a, 'friend offline', i => document.getElementById('seat' + i + '-sub').textContent === '小明 离线', friendSeat, 15_000);
  assert.deepEqual(await caption(a), ['小猫', '陪着你', '小明 离线']);
  assert.ok(await a.isVisible('#seat' + friendSeat + '-sub'));
  await a.reload();
  await until(a, 'status shown', i => document.getElementById('seat' + i + '-status').textContent !== '', friendSeat);
  await until(a, 'sub after reload', i => document.getElementById('seat' + i + '-sub').textContent === '小明 离线', friendSeat);

  // A device that only has the synced room name (automatic, named after the friend).
  const other = await user();
  await other.goto(server.url + '/?list');
  await other.evaluate(p => localStorage.setItem('body-doubling:rooms', JSON.stringify([{ path: p, name: '小明', auto: true, last: 1 }])), path);
  await other.goto(server.url + path);
  await until(other, 'name shown', () => [...document.querySelectorAll('.seat .sub')].some(el => el.textContent === '小明 离线' && !el.hidden));

  // Alone with no friend yet: the cat, without a friend's name.
  const lonely = await user();
  await lonely.goto(server.url + roomPath());
  await until(lonely, 'caption', () => [...document.querySelectorAll('.seat strong')].some(el => el.textContent === '小猫'));
  const statuses = await lonely.$$eval('.seat .status', els => els.map(el => el.textContent));
  assert.ok(statuses.includes('陪着你'), 'status: ' + statuses);
});

test('a cat keeps you company while the friend is away, and follows your state', async () => {
  const path = roomPath();
  const a = await user();
  await a.goto(server.url + path);
  await roomReady(a);
  const seat = await a.evaluate(() => (document.querySelector('#seat0-name').textContent.match(/^(你|You)/) ? 0 : 1));
  const petOn = (i, state) => until(a, 'cat ' + state, ([i, state]) => document.getElementById('seat' + i + '-scene').dataset.pet === state, [i, state]);
  await petOn(1 - seat, 'idle');
  const bubble = await a.evaluate(i => {
    const scene = document.getElementById('seat' + i + '-scene');
    return [getComputedStyle(scene.querySelector('.bubble')).display];
  }, 1 - seat);
  assert.deepEqual(bubble, ['none'], 'the cat has no bubble');

  await startFocus(a);
  await petOn(1 - seat, 'focus');
  assert.equal(await a.textContent('#seat' + (1 - seat) + '-status'), '在你旁边睡觉');
  await toBreak(a);
  await petOn(1 - seat, 'break');
  assert.equal(await a.evaluate(i => document.getElementById('seat' + i + '-scene').dataset.pet, seat), undefined, 'no cat on my seat');

  const b = await user();
  await b.goto(server.url + path);
  await until(a, 'cat leaves', i => !('pet' in document.getElementById('seat' + i + '-scene').dataset), 1 - seat);
  assert.equal(await a.isVisible('#seat' + (1 - seat) + '-scene .bubble'), false, 'just being here needs no bubble');
  await b.close();
  await petOn(1 - seat, 'break');
});

async function setMyNameIn(page, url, name) {
  await page.goto(url);
  await setMyName(page, name);
}

test('no console errors', () => {
  for (const page of users) if (!page.isClosed()) assert.deepEqual(page.errors, []);
});
