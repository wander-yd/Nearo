// Caching and automatic updates after a deploy.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { copyApp, launch, newUser, roomPath, roomReady, startServer, until } from './helpers.js';

let server, browser;

before(async () => {
  server = await startServer();
  browser = await launch();
});

after(async () => {
  await browser?.close();
  await server?.stop();
});

test('files are revalidated with an ETag and a 304', async () => {
  for (const path of ['/', '/app.js', '/style.css', '/room/room.js', '/vendor/three.core.js', '/room/pictures/night.webp', roomPath(), '/f/0123456789abcdef', '/pair']) {
    const response = await fetch(server.url + path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('cache-control'), 'no-cache', path);
    assert.match(response.headers.get('etag') ?? '', /^".+"$/, path);
  }
  const first = await fetch(server.url + '/style.css');
  const etag = first.headers.get('etag');
  const again = await fetch(server.url + '/style.css', { headers: { 'If-None-Match': etag } });
  assert.equal(again.status, 304);
  assert.equal((await again.arrayBuffer()).byteLength, 0);
  const wrong = await fetch(server.url + '/style.css', { headers: { 'If-None-Match': '"other"' } });
  assert.equal(wrong.status, 200);
});

test('the page and /api/version agree on the version', async () => {
  const { version } = await (await fetch(server.url + '/api/version')).json();
  const html = await (await fetch(server.url + '/')).text();
  assert.match(version, /^[\w-]{16}$/);
  assert.ok(html.includes(`<meta name="nearo-version" content="${version}">`));
});

test('the site can be installed as an app', async () => {
  const page = await browser.newPage();
  await page.goto(server.url + '/');
  const devtools = await page.context().newCDPSession(page);
  const { data, errors } = await devtools.send('Page.getAppManifest');
  assert.deepEqual(errors, []);
  const { installabilityErrors } = await devtools.send('Page.getInstallabilityErrors');
  // Incognito test windows can never install; anything else is a real problem.
  assert.deepEqual(installabilityErrors.filter(error => error.errorId !== 'in-incognito'), []);
  for (const { src, sizes } of JSON.parse(data).icons) {
    const width = await page.evaluate(async src => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return image.naturalWidth;
    }, src);
    assert.equal(width + 'x' + width, sizes, src);
  }
  await page.close();
});

test('open pages pick up a deploy: idle rooms at once, focusing rooms after focus', async () => {
  const app = copyApp();
  let copy = await startServer({ dir: app.dir });
  try {
    const idle = await newUser(browser), focusing = await newUser(browser), list = await newUser(browser);
    await idle.goto(copy.url + roomPath());
    await focusing.goto(copy.url + roomPath());
    await list.goto(copy.url + '/?list');
    await roomReady(focusing);
    await focusing.click('#start');
    const version = page => page.$eval('meta[name=nearo-version]', meta => meta.content);
    const old = await version(idle);
    for (const page of [idle, focusing, list]) await page.evaluate(() => { window.marker = true; });

    // Deploy: change a front-end file and restart.
    await copy.stop();
    appendFileSync(join(app.dir, 'public', 'style.css'), '\n/* deployed */\n');
    copy = await startServer({ dir: app.dir, port: copy.port });
    const { version: next } = await (await fetch(copy.url + '/api/version')).json();
    assert.notEqual(next, old);

    await until(idle, 'idle room reloads', () => !window.marker, undefined, 15_000);
    assert.equal(await version(idle), next);

    await until(focusing, 'update notice', () => /新版本/.test(document.getElementById('notice').textContent), undefined, 15_000);
    assert.equal(await focusing.evaluate(() => window.marker), true, 'not reloaded while focusing');
    await focusing.click('#start');
    await until(focusing, 'reload after focus', () => !window.marker);
    assert.equal(await version(focusing), next);

    await list.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await until(list, 'list reloads', () => !window.marker);
    assert.equal(await version(list), next);

    // And it stops there.
    for (const page of [idle, list]) await page.evaluate(() => { window.marker = true; });
    await list.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await new Promise(resolve => setTimeout(resolve, 2000));
    assert.equal(await idle.evaluate(() => window.marker), true);
    assert.equal(await list.evaluate(() => window.marker), true);
    for (const page of [idle, focusing, list]) assert.deepEqual(page.errors, []);
  } finally {
    await copy.stop();
    app.remove();
  }
});
