// Books that a reading app sends with a key of its own. Needs Postgres:
// set TEST_DATABASE_URL, otherwise the account tests are skipped.
import { after, before, test } from 'node:test';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';
import { cleanBooks, maxSent } from '../books.js';
import { inOrder } from '../public/books-panel.js';
import { launch, newUser, openPanel, output, panelStill, roomPath, roomReady, startServer, until } from './helpers.js';

const database = process.env.TEST_DATABASE_URL;
const skip = database ? false : 'set TEST_DATABASE_URL to run reading tests';
let server, browser, sql;

before(async () => {
  if (!database) return;
  server = await startServer({ env: { DATABASE_URL: database } });
  sql = new pg.Client({ connectionString: database });
  await sql.connect();
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await sql?.end();
  await server?.stop();
});

const bookId = () => randomBytes(32).toString('hex');
const book = (change = {}) => ({ id: bookId(), title: '小王子', author: '聖修伯里', percent: 42, lastRead: '2026-12-24T10:00:00.000Z', finished: false, ...change });
let ip = '10.8.0.1';
async function call(method, path, body, token) {
  const response = await fetch(server.url + path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, ...(token && { Authorization: 'Bearer ' + token }) },
    ...(body !== undefined && { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, ...(text && { data: JSON.parse(text) }) };
}
async function person(name) {
  const { data: { token } } = await call('POST', '/api/account', { name, rooms: [], self: randomBytes(16).toString('hex') });
  const ask = (method, path, body) => call(method, path, body, token);
  return { token, ask, books: async () => (await ask('GET', '/api/reading')).data, key: async () => (await ask('POST', '/api/me/reading-keys')).data.key };
}
async function pair(a, b) {
  const { data: { code } } = await a.ask('POST', '/api/invite', {});
  assert.equal((await b.ask('POST', '/api/invite/accept', { code })).status, 200);
}
const send = (key, ...books) => call('PUT', '/api/reading', { books }, key);

test('only the six fields of a book are taken, and each is checked', () => {
  const now = Date.parse('2026-12-25T00:00:00Z');
  const good = book({ title: '  A\nB ', percent: 12.34, highlight: 'SECRET', author: null });
  assert.deepEqual(cleanBooks({ books: [good] }, now).books, [{ id: good.id, title: 'A B', author: '', percent: 12.3, finished: false, last_read: '2026-12-24T10:00:00.000Z' }]);
  assert.deepEqual(cleanBooks({ books: [] }, now), { books: [] });
  assert.equal(cleanBooks({ books: [book({ lastRead: '2030-01-01T00:00:00Z' })] }, now).books[0].last_read, '2026-12-25T00:00:00.000Z', 'a clock that is ahead');
  const twice = [book({ percent: 50 })];
  twice.push({ ...twice[0], percent: 10, lastRead: '2026-12-01T00:00:00Z' });
  assert.deepEqual(cleanBooks({ books: twice }, now).books.map(({ percent }) => percent), [50]);

  for (const bad of [null, [], {}, { books: {} }]) assert.deepEqual(cleanBooks(bad, now), { problem: 'books' });
  assert.deepEqual(cleanBooks({ books: Array(maxSent + 1).fill(good) }, now), { problem: 'too many' });
  const wrong = { id: ['', 'short', 'a'.repeat(129), '../../../../../../etc', 5], title: ['', '  ', null, 7], author: [7, {}], percent: [-1, 101, '50', null], lastRead: ['yesterday', '2026-12-24', '2026-12-24T10:00:00+08:00', '2026-13-40T10:00:00Z', 1766570400000, null], finished: ['false', 0, null] };
  for (const [field, values] of Object.entries(wrong)) {
    for (const value of values) assert.deepEqual(cleanBooks({ books: [good, book({ [field]: value })] }, now), { problem: field, index: 1 }, field + ' ' + value);
  }
  assert.deepEqual(cleanBooks({ books: [null] }, now), { problem: 'id', index: 0 });
});

test('a book is added, updated, and older news is ignored', { skip }, async () => {
  ip = '10.8.0.2';
  const a = await person('Andrew'), key = await a.key(), one = book();
  assert.deepEqual(await send(key), { status: 200, data: { saved: 0, ignored: 0 } }, 'an empty list tries the key');
  assert.deepEqual(await send(key, one), { status: 200, data: { saved: 1, ignored: 0 } });
  assert.deepEqual((await a.books()).mine, [one]);
  assert.deepEqual((await send(key, { ...one, percent: 5, lastRead: '2026-12-23T10:00:00.000Z' })).data, { saved: 0, ignored: 1 });
  assert.deepEqual((await a.books()).mine, [one]);
  assert.equal((await send(key, { ...one, finished: true })).data.saved, 1, 'the same time counts');
  const newer = { ...one, percent: 97.5, finished: true, lastRead: '2026-12-24T11:00:00.123Z' }, two = book({ title: 'Two' });
  assert.deepEqual((await send(key, newer, two)).data, { saved: 2, ignored: 0 });
  assert.deepEqual((await a.books()).mine, [newer, two]);

  assert.deepEqual(await send(key, book({ title: 'Three' }), book({ percent: 200 })), { status: 400, data: { problem: 'percent', index: 1 } });
  assert.equal((await call('PUT', '/api/reading', '{', key)).status, 400);
  assert.equal(await call('PUT', '/api/reading', { books: 'x'.repeat(600_000) }, key).then(({ status }) => status, () => 413), 413);
  assert.equal((await a.books()).mine.length, 2, 'nothing of a refused list is kept');
});

test('there is room for a great many books, not for endless ones', { skip }, async () => {
  ip = '10.8.0.3';
  const a = await person('Andrew'), key = await a.key(), known = book();
  await send(key, known);
  for (const count of [500, 500, 500, 499]) assert.equal((await send(key, ...Array.from({ length: count }, () => book()))).status, 200);
  assert.deepEqual(await send(key, book()), { status: 409, data: { problem: 'full' } });
  assert.equal((await send(key, { ...known, percent: 60 })).data.saved, 1, 'known ones still change');
});

test('the key opens nothing else, and stops working when it is cancelled', { skip }, async () => {
  ip = '10.8.0.4';
  const a = await person('Andrew'), other = await person('Other'), key = await a.key();
  for (const [method, path] of [['GET', '/api/reading'], ['GET', '/api/me'], ['GET', '/api/me/reading-keys'], ['POST', '/api/me/reading-keys'], ['GET', '/api/photos'], ['GET', '/api/me/signins'], ['DELETE', '/api/pairing'], ['POST', '/api/pair']]) {
    assert.equal((await call(method, path, undefined, key)).status, 401, method + ' ' + path);
  }
  assert.deepEqual(await send(a.token), { status: 401, data: { problem: 'key' } }, 'a device is not a reading app');
  for (const wrong of [undefined, 'nearo-read-' + 'x'.repeat(43), key.slice(0, -1)]) assert.equal((await send(wrong, book())).status, 401);

  const { rows } = await sql.query('SELECT r::text AS row FROM reading_keys r WHERE key_hash = $1', [createHash('sha256').update(key).digest('hex')]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].row.includes(key), false, 'only its hash is stored');
  const { data: { keys } } = await a.ask('GET', '/api/me/reading-keys');
  assert.deepEqual(Object.keys(keys[0]), ['id', 'added']);
  await other.ask('DELETE', '/api/me/reading-keys/' + keys[0].id);
  assert.equal((await send(key, book())).status, 200, 'nobody else can cancel it');
  assert.equal((await a.ask('DELETE', '/api/me/reading-keys/' + keys[0].id)).status, 204);
  assert.deepEqual(await send(key, book()), { status: 401, data: { problem: 'key' } });
  assert.equal((await a.books()).mine.length, 1, 'the books stay');
});

test('the paired one sees titles and progress, nothing more, and only while paired', { skip }, async () => {
  ip = '10.8.0.5';
  const a = await person('Andrew'), b = await person('Ebby'), stranger = await person('Other');
  await send(await a.key(), book());
  assert.deepEqual(await b.books(), { mine: [], theirs: [] });
  await pair(a, b);
  assert.deepEqual(await b.books(), { mine: [], theirs: [{ title: '小王子', percent: 42, finished: false }] });
  assert.deepEqual((await a.books()).theirs, []);
  assert.deepEqual(await stranger.books(), { mine: [], theirs: [] });
  await b.ask('DELETE', '/api/pairing');
  assert.deepEqual(await b.books(), { mine: [], theirs: [] });
});

test('books and the key come along when an account joins another', { skip }, async () => {
  ip = '10.8.0.6';
  const phone = await person('Phone'), laptop = await person('Laptop');
  const both = book(), only = book({ title: 'Only' });
  const key = await phone.key();
  await send(key, { ...both, percent: 80, lastRead: '2026-12-24T12:00:00.000Z' }, only);
  await send(await laptop.key(), both);
  const { data: { code } } = await laptop.ask('POST', '/api/pair');
  assert.equal((await phone.ask('POST', '/api/pair/claim', { code, rooms: [] })).status, 200);
  assert.deepEqual((await laptop.books()).mine.map(({ title, percent }) => [title, percent]), [['小王子', 80], ['Only', 42]]);
  assert.equal((await send(key, { ...only, percent: 43 })).status, 200);
  assert.equal((await laptop.books()).mine[1].percent, 43);
});

test('a key is made, copied and cancelled in the settings', { skip }, async () => {
  const page = await newUser(browser, { viewport: { width: 390, height: 844 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const open = async () => {
    await openPanel(page, 'settings');
    await page.click('#reading-row');
    await panelStill(page);
  };
  await page.goto(server.url + roomPath());
  await roomReady(page);
  await open();
  await page.click('#reading-make');
  await page.waitForSelector('#reading-keys li');
  const key = await page.inputValue('#reading-key');
  await page.click('#reading-copy');
  await until(page, 'copied', () => document.getElementById('reading-status').textContent === '已复制');
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), key);
  assert.equal(await page.isVisible('#reading-make'), false, 'one is enough');
  await page.screenshot({ path: join(output, 'reading-key.png') });
  assert.equal((await send(key)).status, 200);

  await page.reload();
  await roomReady(page);
  await open();
  await page.waitForSelector('#reading-keys li');
  assert.equal(await page.isVisible('#reading-key'), false, 'shown only once');
  assert.equal((await page.content()).includes(key), false);
  page.once('dialog', dialog => dialog.dismiss());
  await page.click('#reading-keys button');
  assert.equal((await send(key)).status, 200, 'not cancelled by mistake');
  page.once('dialog', dialog => dialog.accept());
  await page.click('#reading-keys button');
  await page.waitForSelector('#reading-make:visible');
  assert.equal((await send(key)).status, 401);
  assert.deepEqual(page.errors, []);
});

test('a friend\'s books: those in the middle first, furthest first', () => {
  const list = [{ title: 'a', percent: 100, finished: true }, { title: 'b', percent: 8, finished: false }, { title: 'c', percent: 56, finished: false }];
  assert.deepEqual(inOrder(list).map(({ title }) => title), ['c', 'b', 'a']);
});

test('the bookshelf shows the books of both', { skip }, async () => {
  ip = '10.8.0.7';
  const a = await person('Andrew'), b = await person('Ebby');
  await pair(a, b);
  const titles = ['Project Hail Mary', 'Atomic Habits', '解憂雜貨店', 'The Hobbit', '<b>小王子</b>', 'A very long title that goes on and on, far past the edge of any cover that was ever printed for it'];
  await send(await a.key(), ...titles.map((title, i) => book({ title, percent: [42.9, 78, 15, 99, 60, 0][i], finished: i === 3, lastRead: `2026-12-24T1${9 - i}:00:00.000Z` })));
  await send(await b.key(), book({ title: 'Little Women', percent: 100, finished: true }), book({ title: '傲慢與偏見', percent: 31 }), book({ title: "Howl's Moving Castle", percent: 56 }));
  for (const [size, viewport] of Object.entries({ phone: { width: 390, height: 844 }, small: { width: 320, height: 568 }, laptop: { width: 1366, height: 768 }, low: { width: 740, height: 360 } })) {
    const page = await newUser(browser, { viewport });
    await page.addInitScript(token => localStorage.setItem('body-doubling:token', token), a.token);
    await page.goto(server.url + roomPath());
    await roomReady(page);
    await until(page, 'the shelf', () => !document.getElementById('bookshelf').hidden, undefined, 20_000);
    await page.click('#bookshelf');
    await until(page, 'all books', () => document.querySelectorAll('#books-shelves b').length === 9);
    await panelStill(page);
    assert.deepEqual(await page.locator('.covers >> nth=0').locator('b').allTextContents(), titles);
    assert.deepEqual(await page.locator('.covers >> nth=0').locator('.far + span').allTextContents(), ['42%', '78%', '15%', '✓', '60%', '0%']);
    assert.deepEqual(await page.locator('.covers >> nth=1').locator('b').allTextContents(), ["Howl's Moving Castle", '傲慢與偏見', 'Little Women']);
    const { wide, high } = await page.evaluate(() => { const panel = document.getElementById('books-panel'); return { wide: panel.scrollWidth - panel.clientWidth, high: panel.getBoundingClientRect().top }; });
    assert.equal(wide, 0, size + ': only the shelves slide sideways');
    assert.ok(high >= 0);
    await page.screenshot({ path: join(output, `books-${size}.png`) });
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#books-panel'), false);
    assert.deepEqual(page.errors, []);
    await page.close();
  }
});

test('books are written down, changed and removed by hand, apart from the ones an app sends', { skip }, async () => {
  ip = '10.8.0.8';
  const a = await person('Andrew'), b = await person('Ebby'), key = await a.key(), sent = book({ title: 'Sent' });
  await pair(a, b);
  await send(key, sent);
  const { status, data: { id } } = await a.ask('POST', '/api/me/books', { title: ' 小王子\n', percent: 40, author: 'x' });
  assert.equal(status, 200);
  assert.equal((await a.ask('PUT', '/api/me/books/' + id, { title: '小王子', percent: 100 })).status, 200);
  const mine = (await a.books()).mine;
  assert.deepEqual(mine.map(({ title, author, percent, finished }) => [title, author, percent, finished]), [['小王子', '', 100, true], ['Sent', '聖修伯里', 42, false]]);
  assert.deepEqual((await b.books()).theirs.map(book => Object.keys(book)), Array(2).fill(['title', 'percent', 'finished']), 'nothing more than of the others');

  for (const bad of [null, {}, { title: '', percent: 1 }, { title: 'x' }, { title: 'x', percent: 1.5 }, { title: 'x', percent: 101 }, { title: 'x', percent: -1 }, { title: 7, percent: 1 }]) assert.equal((await a.ask('POST', '/api/me/books', bad)).status, 400, JSON.stringify(bad));
  assert.deepEqual((await send(key, book({ id }))).data, { problem: 'id', index: 0 }, 'an app cannot write over it');
  for (const method of ['PUT', 'DELETE']) assert.equal((await a.ask(method, '/api/me/books/' + sent.id, { title: 'x', percent: 1 })).status, 404, 'what an app sent stays as it is');
  assert.equal((await b.ask('PUT', '/api/me/books/' + id, { title: 'x', percent: 1 })).status, 404, 'nobody else can change it');
  await b.ask('DELETE', '/api/me/books/' + id);
  assert.equal((await call('POST', '/api/me/books', { title: 'x', percent: 1 }, key)).status, 401);
  assert.deepEqual((await a.books()).mine, mine);
  assert.equal((await a.ask('DELETE', '/api/me/books/' + id)).status, 204);
  assert.deepEqual((await a.books()).mine.map(({ title }) => title), ['Sent']);
  assert.equal((await a.ask('PUT', '/api/me/books/' + id, { title: 'x', percent: 1 })).status, 404, 'removed stays removed');
});

test('a book is written down on the shelf', { skip }, async () => {
  for (const [size, viewport] of Object.entries({ phone: { width: 390, height: 844 }, small: { width: 320, height: 568 }, laptop: { width: 1366, height: 768 }, low: { width: 740, height: 360 } })) {
    const page = await newUser(browser, { viewport });
    await page.goto(server.url + roomPath()); // someone without an account yet
    await roomReady(page);
    await until(page, 'the shelf', () => !document.getElementById('bookshelf').hidden, undefined, 20_000);
    await page.click('#bookshelf');
    const shows = (label, ...books) => until(page, label, want => JSON.stringify([...document.querySelectorAll('#books-shelves li:not(:first-child)')].map(li => [li.querySelector('b').textContent, li.lastChild.textContent])) === want, JSON.stringify(books));
    await page.click('.covers .new');
    await panelStill(page);
    await page.click('#book-form .primary');
    assert.equal(await page.isVisible('#book-form'), true, 'it needs a title');
    assert.equal(await page.isVisible('#book-remove'), false);
    await page.fill('#book-title', "Howl's Moving Castle");
    await page.fill('#book-far', '35');
    assert.equal(await page.textContent('#book-part'), '35%');
    assert.equal(await page.evaluate(() => { const panel = document.getElementById('books-panel'); return panel.scrollWidth - panel.clientWidth; }), 0);
    await page.screenshot({ path: join(output, `book-form-${size}.png`) });
    await page.click('#book-form .primary');
    await shows('the new book', ["Howl's Moving Castle", '35%']);

    await page.click('.covers .new');
    await page.fill('#book-title', "HOWL'S  moving castle");
    await page.press('#book-title', 'Enter');
    assert.notEqual(await page.textContent('#book-warning'), '', 'twice the same');
    await page.click('#book-back');

    await page.click('button.jacket:not(.new)');
    assert.equal(await page.inputValue('#book-far'), '35');
    await page.fill('#book-far', '100');
    await page.click('#book-form .primary');
    await shows('finished', ["Howl's Moving Castle", '✓']);
    await page.click('button.jacket:not(.new)');
    await page.click('#book-remove');
    await shows('removed');
    assert.deepEqual(page.errors, []);
    await page.close();
  }
});
