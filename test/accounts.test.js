// Account sync between linked devices. Needs Postgres: set TEST_DATABASE_URL,
// otherwise these tests are skipped. The tables are created by the server.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { WebSocket } from 'ws';
import { cleanLook } from '../public/looks.js';
import { launch, newUser, openPanel, roomPath, roomReady, seatLook, setMyName, startServer, until, pickLook } from './helpers.js';

const database = process.env.TEST_DATABASE_URL;
const skip = database ? false : 'set TEST_DATABASE_URL to run account tests';
let server, browser;
const users = [];

before(async () => {
  if (!database) return;
  server = await startServer({ env: { DATABASE_URL: database } });
  browser = await launch();
});

after(async () => {
  await browser?.close();
  await server?.stop();
});

// A browser profile that keeps its storage when its pages close, like a device.
async function device() {
  const page = await newUser(browser);
  users.push(page);
  return page.context();
}
async function open(context, url) {
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', error => page.errors.push(error.message));
  users.push(page);
  await page.goto(server.url + url);
  return page;
}
// Links a second device to the first one's account, as the pair code flow does.
// Returns what the home it lands in says, which is said only once.
async function link(first, second) {
  const list = await open(first, '/?list#link');
  await list.waitForSelector('#pair-code:not([hidden])');
  const code = (await list.textContent('#pair-code')).replace(/\D/g, '');
  await list.close();
  const claim = await open(second, '/pair#' + code);
  await claim.waitForURL(/\/r\//);
  await roomReady(claim);
  const said = await claim.textContent('#notice');
  await claim.close();
  return said;
}
// The field is only shown in rooms without accounts; names from older versions still sync.
const rename = (page, name) => page.$eval('#room-name', (input, name) => { input.value = name; input.dispatchEvent(new Event('change')); }, name);
const ownSeat = page => page.evaluate(() => (/^(你|You)/.test(document.querySelector('.seat-0 strong').textContent) ? 0 : 1));

test('a linked device takes the account\'s look and personal link', { skip }, async () => {
  const one = await device(), two = await device();
  const room = await open(one, roomPath());
  await roomReady(room);
  await openPanel(room, 'look');
  await pickLook(room, 'hair', 'long');
  await pickLook(room, 'shirt', '2');
  await room.close();
  await link(one, two);

  const self = async context => {
    const page = await open(context, '/?list#link');
    const id = await page.evaluate(() => localStorage.getItem('body-doubling:self'));
    await page.close();
    return id;
  };
  assert.equal(await self(two), await self(one), 'same person on both devices');
  const page = await open(two, roomPath());
  await roomReady(page);
  assert.equal(await seatLook(page, await ownSeat(page)), 'long #7fa6c9');
  // The page closes right after the change: the save has to outlive it (keepalive).
  await openPanel(page, 'look');
  await pickLook(page, 'hair', 'short');
  await pickLook(page, 'shirt', '3');
  await page.close();
  const token = await (await open(one, '/?list#link')).evaluate(() => localStorage.getItem('body-doubling:token'));
  const saved = async () => (await (await fetch(server.url + '/api/me', { headers: { Authorization: 'Bearer ' + token } })).json()).look;
  for (let i = 0; i < 40 && (await saved())?.shirt !== 3; i++) await new Promise(resolve => setTimeout(resolve, 100));
  assert.deepEqual(cleanLook(await saved()), cleanLook({ ...await saved(), hair: 'short', shirt: 3 }), 'the account has the new look');

  const back = await open(one, roomPath());
  await roomReady(back);
  assert.equal(await seatLook(back, await ownSeat(back)), 'short #e0a066');
  await back.close();
});

test('whether a room name is automatic follows the account', { skip }, async () => {
  const one = await device(), two = await device(), friendDevice = await device();
  await link(one, two);
  const path = roomPath();
  const friend = await open(friendDevice, path);
  await setMyName(friend, '小明');

  let page = await open(one, path);
  await until(page, 'named after friend', () => document.getElementById('room-name').value === '小明');
  await page.close();

  const stored = async context => {
    await new Promise(resolve => setTimeout(resolve, 1000)); // let the last save reach the server
    const list = await open(context, '/?list#link');
    await list.waitForSelector('#rooms-view:not([hidden])'); // shown once the account has synced
    const room = await list.evaluate(p => JSON.parse(localStorage.getItem('body-doubling:rooms')).find(r => r.path === p), path);
    await list.close();
    return room;
  };
  assert.equal((await stored(two)).auto, true);
  page = await open(two, path);
  await setMyName(friend, '阿明');
  await until(page, 'follows the friend on the other device', () => document.getElementById('room-name').value === '阿明');
  await page.close();

  page = await open(one, path);
  await roomReady(page);
  await openPanel(page, 'me');
  await rename(page, '读书会');
  await page.waitForTimeout(500);
  await page.close();
  const room = await stored(two);
  assert.equal(room.auto, false);
  assert.equal(room.name, '读书会');
});

test('when saves arrive out of order, the last change wins', { skip }, async () => {
  const one = await device(), two = await device();
  await link(one, two);
  const path = roomPath();
  const page = await open(one, path);
  await roomReady(page);
  const token = await page.evaluate(() => localStorage.getItem('body-doubling:token'));
  const account = async () => (await fetch(server.url + '/api/me', { headers: { Authorization: 'Bearer ' + token } })).json();

  // Holds the first save of each kind until the second one has been answered.
  const holdFirst = async (url, change) => {
    let release, count = 0;
    const second = new Promise(resolve => { release = resolve; });
    const done = [];
    await page.route('**' + url, async route => {
      const first = ++count === 1;
      if (first) await second;
      const response = await route.fetch();
      await route.fulfill({ response });
      done.push(first ? 'first' : 'second');
      if (!first) release();
    });
    await change();
    for (let i = 0; i < 80 && done.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual(done, ['second', 'first'], url + ' saves were reordered');
    await page.unroute('**' + url);
  };

  await openPanel(page, 'look');
  await holdFirst('/api/me/look', async () => {
    await pickLook(page, 'shirt', '1');
    await pickLook(page, 'shirt', '3');
  });
  assert.equal((await account()).look.shirt, 3);

  await holdFirst('/api/me/name', async () => {
    await setMyName(page, '旧名字');
    await setMyName(page, '新名字');
  });
  assert.equal((await account()).name, '新名字');

  await holdFirst('/api/me/rooms', async () => {
    for (const name of ['旧房间', '新房间']) {
      await openPanel(page, 'me');
      await rename(page, name);
    }
  });
  assert.equal((await account()).rooms.find(room => '/r/' + room.code === path).name, '新房间');

  // Another page starts its own count, so its changes are not mistaken for old ones.
  const other = await open(two, path);
  await roomReady(other);
  await openPanel(other, 'look');
  await pickLook(other, 'shirt', '0');
  for (let i = 0; i < 40 && (await account()).look.shirt !== 0; i++) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal((await account()).look.shirt, 0);
});

const get = (page, key) => page.evaluate(k => localStorage.getItem('body-doubling:' + k), key);
const hex32 = () => randomUUID().replaceAll('-', '');
const linkCode = self => createHash('sha256').update('nearo-link:' + self).digest('hex').slice(0, 16);
const call = async (path, body, token) => (await fetch(server.url + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
  body: JSON.stringify(body),
})).json();
async function sql(text, values) {
  const client = new pg.Client({ connectionString: database });
  await client.connect();
  try { return (await client.query(text, values)).rows; } finally { await client.end(); }
}

test('entering a room makes one account with what the browser already has', { skip }, async () => {
  const context = await device();
  const first = await open(context, '/');
  await first.waitForSelector('#own-link:not([hidden])');
  assert.equal(await get(first, 'token'), null, 'just looking makes no account');
  await first.evaluate(look => {
    localStorage.setItem('body-doubling:name', '小安');
    localStorage.setItem('body-doubling:look', JSON.stringify(look));
  }, { hair: 'short', shirt: 1 });
  const paths = [roomPath(), roomPath()];
  // Two tabs at once still make one account.
  const tabs = await Promise.all(paths.map(path => open(context, path)));
  // It is made once the page has a moment free. Without a graphics chip, drawing two 3D rooms takes seconds first.
  await until(tabs[0], 'an account', () => localStorage.getItem('body-doubling:token'), undefined, 25_000);
  const token = await get(tabs[0], 'token'), self = await get(tabs[0], 'self');
  const me = async () => (await fetch(server.url + '/api/me', { headers: { Authorization: 'Bearer ' + token } })).json();
  for (let i = 0; i < 40 && (await me()).rooms.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 100));
  const saved = await me();
  assert.equal(saved.name, '小安');
  assert.equal(saved.self, self);
  assert.equal(saved.look.hair, 'short');
  assert.deepEqual(saved.rooms.map(room => '/r/' + room.code).sort(), [...paths].sort());
  assert.equal((await sql('SELECT id FROM accounts WHERE self_id = $1', [self])).length, 1);
});

test('a device that joins an account keeps its look, rooms and personal link', { skip }, async () => {
  const one = await device(), two = await device(), friend = await device();
  const mine = await open(one, roomPath());
  await roomReady(mine);
  await openPanel(mine, 'look');
  await pickLook(mine, 'hair', 'long');
  await pickLook(mine, 'shirt', '2');
  await until(mine, 'an account', () => localStorage.getItem('body-doubling:token'));
  await mine.close();

  const ownRoom = roomPath();
  let other = await open(two, ownRoom);
  await roomReady(other);
  await openPanel(other, 'look');
  await pickLook(other, 'hair', 'short');
  await pickLook(other, 'shirt', '3');
  await until(other, 'an account', () => localStorage.getItem('body-doubling:token'));
  const oldSelf = await get(other, 'self');
  await other.close();
  // The friend is paired with the second device.
  const friendSelf = hex32();
  const { token: friendToken } = await call('/api/account', { name: '小友', rooms: [], self: friendSelf });
  const { code: invite } = await call('/api/invite', {}, await get(await open(two, '/f/' + linkCode(oldSelf)), 'token'));
  const { room: shared } = await call('/api/invite/accept', { code: invite }, friendToken);

  assert.match(await link(one, two), /原来的形象还留着/);
  other = await open(two, ownRoom);
  await roomReady(other);
  const newSelf = await get(other, 'self');
  assert.notEqual(newSelf, oldSelf);
  assert.equal(await seatLook(other, await ownSeat(other)), 'long #7fa6c9', 'wears the account\'s look');
  await openPanel(other, 'look');
  await other.click('[data-do=new]');
  await other.click('[data-kept="0"]');
  assert.equal(await seatLook(other, await ownSeat(other)), 'short #e0a066', 'the device\'s look comes back');
  await other.screenshot({ path: 'test-output/kept-look.png' });
  await other.click('[data-outfit="0"]');
  assert.equal(await seatLook(other, await ownSeat(other)), 'long #7fa6c9', 'and the account\'s was not lost');
  assert.equal(await other.evaluate(p => JSON.parse(localStorage.getItem('body-doubling:rooms')).some(room => room.path === p), ownRoom), true);

  // The pairing came along: every link, old or new, leads to the same home.
  for (const [context, self] of [[one, friendSelf], [two, friendSelf]]) {
    const page = await open(context, '/f/' + linkCode(self));
    await page.waitForURL(server.url + '/r/' + shared);
    await page.close();
  }
  for (const self of [oldSelf, newSelf]) assert.equal((await call('/api/friend', { self: friendSelf, friend: linkCode(self) }, friendToken)).together, true);
  const own = await open(two, '/f/' + linkCode(oldSelf));
  await own.waitForSelector('#own-link:not([hidden])');
  const rows = await sql('SELECT merged_into FROM accounts WHERE self_id = $1', [oldSelf]);
  assert.ok(rows[0].merged_into, 'the old account is marked, not deleted');
});

test('leaving an account that has other devices changes nothing for them', { skip }, async () => {
  const self = hex32(), room = { code: roomPath().slice(3), name: '旧房间', last: 5, id: hex32() };
  const { token: stays } = await call('/api/account', { name: '甲', rooms: [room], self });
  const { token: leaves } = await call('/api/pair/claim', { code: (await call('/api/pair', {}, stays)).code, rooms: [] });
  const { token: target } = await call('/api/account', { name: '乙', rooms: [], self: hex32() });
  const { code } = await call('/api/pair', {}, target);
  assert.equal((await call('/api/pair/claim', { code, rooms: [], self }, leaves)).token, leaves, 'the device keeps its token');
  const me = async token => (await fetch(server.url + '/api/me', { headers: { Authorization: 'Bearer ' + token } })).json();
  assert.equal((await me(stays)).name, '甲');
  assert.equal((await me(stays)).rooms.length, 1);
  assert.equal((await me(leaves)).name, '乙');
  assert.equal((await me(leaves)).rooms[0].id, room.id);
  const [owner] = await sql('SELECT a.name FROM account_links l JOIN accounts a ON a.id = l.account_id WHERE l.code = $1', [linkCode(self)]);
  assert.equal(owner.name, '甲');
});

test('a database from before this version keeps everything', { skip }, async () => {
  const name = 'nearo_old_' + process.pid, url = new URL(database);
  url.pathname = '/' + name;
  await sql('CREATE DATABASE ' + name);
  const old = new pg.Client({ connectionString: url.href });
  await old.connect();
  let upgraded;
  try {
    const id = randomUUID(), self = hex32(), code = roomPath().slice(3);
    await old.query(`
      CREATE TABLE accounts (id uuid PRIMARY KEY, name text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), self_id text, look jsonb);
      CREATE TABLE devices (token_hash text PRIMARY KEY, account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now(), last_seen timestamptz NOT NULL DEFAULT now());
      CREATE TABLE account_rooms (account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE, code text NOT NULL, name text NOT NULL, last bigint NOT NULL DEFAULT 0, person_id text NOT NULL, auto boolean, PRIMARY KEY (account_id, code));
    `);
    await old.query('INSERT INTO accounts (id, name, self_id, look) VALUES ($1, $2, $3, $4)', [id, 'Andrew', self, '{"hair":"buzz","shirt":4}']);
    await old.query('INSERT INTO account_rooms VALUES ($1, $2, $3, 7, $4, false)', [id, code, 'Hehe', hex32()]);
    const all = async () => [
      (await old.query('SELECT id, name, self_id, look FROM accounts')).rows,
      (await old.query('SELECT * FROM account_rooms')).rows,
    ];
    const before = await all();
    for (let start = 0; start < 2; start++) { // a second start must change nothing either
      upgraded = await startServer({ env: { DATABASE_URL: url.href } });
      for (let i = 0; i < 40; i++) {
        const { rows } = await old.query("SELECT to_regclass('account_links') AS there");
        if (rows[0].there) break;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      assert.deepEqual(await all(), before);
      assert.deepEqual((await old.query('SELECT code, account_id FROM account_links')).rows, [{ code: linkCode(self), account_id: id }]);
      await upgraded.stop();
      upgraded = null;
    }
  } finally {
    await upgraded?.stop();
    await old.end();
    await sql('DROP DATABASE ' + name + ' WITH (FORCE)');
  }
});

test('no console errors', { skip }, () => {
  for (const page of users) assert.deepEqual(page.errors, []);
});

test('the look chosen last is what every device and the friend show', { skip }, async () => {
  const context = await device(), path = roomPath();
  const page = await open(context, path);
  await openPanel(page, 'look');
  await pickLook(page, 'shirt', '1');
  await until(page, 'an account', () => localStorage.getItem('body-doubling:token'));
  const token = await page.evaluate(() => localStorage.getItem('body-doubling:token'));
  const id = await page.evaluate(path => JSON.parse(localStorage.getItem('body-doubling:' + path)).id, path);
  const sockets = [];
  const enter = async (id, token, more = '') => {
    const ws = new WebSocket(server.url.replace('http', 'ws') + path + '?id=' + id + more, token ? ['nearo', token] : []), heard = [];
    sockets.push(ws);
    ws.on('message', bytes => heard.push(JSON.parse(bytes)));
    await new Promise((resolve, reject) => ws.on('open', resolve).on('error', reject));
    return { heard, say: message => ws.send(JSON.stringify(message)), async wait(label, fits) {
      for (let i = 0; i < 60; i++) {
        if (heard.length && fits(heard.at(-1), heard)) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      assert.fail('never heard: ' + label + ' ' + JSON.stringify(heard.at(-1)));
    } };
  };
  try {
    const friend = await enter('f'.repeat(32)), desk = await enter(id, token, '&desk=1');
    friend.say({ end: 0, name: 'B', status: 'here' });
    await friend.wait('the first shirt', m => m.friend?.look?.shirt === 1);
    const old = await page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:look')));

    // Chosen on another device while this page stays open.
    const save = await fetch(server.url + '/api/me/look', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ ...old, shirt: 3, pet: { animal: 'rabbit', styles: {} } }) });
    assert.equal(save.status, 204);
    await friend.wait('the new shirt', m => m.friend?.look?.shirt === 3);
    await desk.wait('the new shirt, and the animal', m => m.me?.look?.shirt === 3 && m.me.pet?.animal === 'rabbit');
    await until(page, 'the new shirt on the open page', () => JSON.parse(localStorage.getItem('body-doubling:look')).shirt === 3);
    await until(page, 'the new shirt in the panel', () => document.querySelector('#look-panel [data-shirt="3"]').getAttribute('aria-pressed') === 'true');
    assert.deepEqual(page.errors, []);

    // A page that missed it comes back and still says the old look.
    const phone = await enter(id, token, '&phone=1');
    phone.say({ end: 0, name: 'A', status: 'eat', ago: 0, look: cleanLook(old) });
    await friend.wait('the phone', m => m.friend?.status === 'eat');
    assert.ok(phone.heard.some(m => m.type === 'look' && m.look.shirt === 3));
    assert.ok(!friend.heard.slice(friend.heard.findIndex(m => m.friend?.look?.shirt === 3)).some(m => m.friend && m.friend.look?.shirt !== 3), 'the friend saw the old look again');
    assert.equal(desk.heard.at(-1).me.look.shirt, 3);
  } finally {
    for (const ws of sockets) ws.close();
  }
});

test('liked songs, stations and the last song are the same on all devices, what plays is not', { skip }, async () => {
  const phone = await device(), laptop = await device();
  const path = roomPath(), kept = page => page.evaluate(() => JSON.parse(localStorage.getItem('body-doubling:sounds')));
  // As after some listening; more is changed while the page is closed.
  const listened = async (context, change) => {
    const page = await open(context, path);
    await roomReady(page);
    await page.evaluate(change => localStorage.setItem('body-doubling:sounds', JSON.stringify({ ...JSON.parse(localStorage.getItem('body-doubling:sounds') ?? '{}'), ...change })), change);
    await page.reload();
    await roomReady(page);
    return page;
  };
  const a = await listened(phone, { liked: ['11', '12'], never: ['13'], stations: ['metal', 'find-cats'], song: 'jam:metal/11', songAt: Date.now() - 60_000 });
  await until(a, 'the account to know', () => JSON.parse(localStorage.getItem('body-doubling:taste') ?? '{}').liked?.length === 2);
  await link(phone, laptop);
  const b = await open(laptop, path);
  await roomReady(b);
  const has = (page, liked, song) => until(page, 'liked ' + liked, ([liked, song]) => { const now = JSON.parse(localStorage.getItem('body-doubling:sounds') ?? '{}'); return now.liked?.join() === liked && now.song === song; }, [liked, song]);
  await has(b, '11,12', 'jam:metal/11');
  assert.deepEqual((await kept(b)).stations, ['metal', 'find-cats'], 'a new device brings no stations of its own');
  assert.equal(await b.evaluate(() => sessionStorage.getItem('body-doubling:sounds-playing') || ''), '', 'and it stays silent');
  await b.close();
  // Both change something without knowing of each other.
  const away = await laptop.newPage();
  await away.route('**/api/**', route => route.abort());
  await away.goto(server.url + '/sounds/credits.txt');
  await away.evaluate(() => { const now = JSON.parse(localStorage.getItem('body-doubling:sounds')); localStorage.setItem('body-doubling:sounds', JSON.stringify({ ...now, liked: ['21', '11'], song: 'own:secret', songAt: Date.now() })); });
  await away.close();
  const again = await listened(phone, { liked: ['31', '11', '12'], song: 'song-chill', songAt: Date.now() - 1000 });
  await until(again, 'the account to know', () => JSON.parse(localStorage.getItem('body-doubling:taste')).liked.includes('31'));
  const c = await open(laptop, path);
  await roomReady(c);
  await until(c, 'both changes', () => JSON.parse(localStorage.getItem('body-doubling:sounds')).liked.join() === '21,31,11');
  assert.equal((await kept(c)).song, 'own:secret', 'the later one stays');
  await until(c, 'the account to know', () => JSON.parse(localStorage.getItem('body-doubling:taste')).liked.includes('21'));
  await c.close();
  await again.reload(); // the other device had taken its place
  await has(again, '21,31,11', 'song-chill');
  const token = await again.evaluate(() => localStorage.getItem('body-doubling:token'));
  const saved = JSON.stringify((await (await fetch(server.url + '/api/me', { headers: { Authorization: 'Bearer ' + token } })).json()).music);
  assert.ok(!saved.includes('secret'), 'your own files are not told');
  for (const page of [a, again, c]) assert.deepEqual(page.errors, []);
});
