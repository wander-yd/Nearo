// Shared test helpers: a real server per test file and isolated browser users.
import { groups } from '../public/status.js';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const output = join(root, 'test-output');
mkdirSync(output, { recursive: true });

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// A room code nobody else in this test run uses.
let rooms = 0;
export const roomPath = () => '/r/' + (process.pid.toString(16) + (++rooms).toString(16)).padStart(24, '0').slice(-24);

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

// Starts server.js from `dir` (the repo by default). Accounts are off unless
// env sets DATABASE_URL, and then everyone can make one unless it sets SIGN_UP.
export async function startServer({ env = {}, dir = root, port } = {}) {
  port ??= await freePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: dir,
    env: { ...process.env, PORT: String(port), ROOM_SECRET: 'test-room-secret', DATABASE_URL: '', SIGN_UP: 'open', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('server did not start:\n' + log)), 10_000);
    child.stdout.on('data', chunk => {
      log += chunk;
      if (log.includes('running on port')) { clearTimeout(timer); resolve(); }
    });
    child.stderr.on('data', chunk => { log += chunk; });
    child.on('exit', code => { clearTimeout(timer); reject(new Error('server exited ' + code + ':\n' + log)); });
  });
  child.removeAllListeners('exit');
  return {
    port,
    url: 'http://localhost:' + port,
    async stop() {
      if (child.exitCode !== null) return;
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await exited;
    },
  };
}

// A throwaway copy of the app, for tests that change front-end files.
export function copyApp() {
  const dir = mkdtempSync(join(tmpdir(), 'nearo-test-'));
  for (const name of ['server.js', 'db.js', 'signin.js', 'books.js', 'cafe.js', 'package.json', 'public', 'desktop/build-page.mjs', 'desktop/page']) cpSync(join(root, name), join(dir, name), { recursive: true });
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

export const launch = () => chromium.launch();

// A separate browser profile: its own localStorage, so its own person.
// Console errors and page errors are collected in page.errors.
export const newUser = async (browser, options = {}) => newPage(await browser.newContext({ locale: 'zh-CN', ...options }));

// The same in a profile kept on disk, like someone's own browser. newUser is a private window, where
// Chromium stops when a page reads a folder back that it had remembered. Close it with page.context().close().
export const newProfile = async (options = {}) => newPage(await chromium.launchPersistentContext('', { locale: 'zh-CN', ...options }));

async function newPage(context) {
  await context.addInitScript(() => { window.keepControls ??= true; }); // the buttons stay; ui.test.js covers hiding
  // Pictures of the room keep the tests quick, on every page of this person: without a graphics chip,
  // trying the 3D room holds a page up for seconds. scene.test.js covers the 3D room.
  await context.addInitScript(() => { window.roomForce ??= 'pictures'; });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', error => page.errors.push(error.message));
  page.on('console', message => {
    // A restarting server briefly refuses connections; that is expected in some tests.
    if (message.type() === 'error' && !/WebSocket|ERR_CONNECTION_REFUSED|Failed to load resource/.test(message.text())) {
      page.errors.push(message.text());
    }
  });
  return page;
}

// Which seat (0 or 1) this page's own person sits in.
export const mySeat = page => page.evaluate(() => (document.querySelector('.seat.wavable')?.classList.contains('seat-0') ? 1 : 0));

// hairstyle and shirt colour shown on a seat, e.g. "long #7fa6c9".
export const seatLook = (page, index) => page.evaluate(i => {
  const el = document.getElementById('seat' + i + '-scene');
  return el.dataset.hair + ' ' + el.style.getPropertyValue('--shirt');
}, index);

// Resolves once the condition holds in the page, or fails with the label.
export async function until(page, label, fn, arg, timeout = 8000) {
  try {
    await page.waitForFunction(fn, arg, { timeout });
  } catch {
    throw new Error('timed out waiting for: ' + label);
  }
}

// The room is in the page from the start, but its buttons do nothing until the
// app has started, which can take a while with an account to sync. The first
// render comes after every button is wired up and fills in the captions.
export const roomReady = page => until(page, 'the room to start', () =>
  !document.getElementById('room-view').hidden && document.getElementById('seat0-status').textContent !== '');

// Opens a panel of the room page the way a person does: 'status', 'view', 'sound', 'menu', or one
// that opens from the menu.
export async function openPanel(page, name) {
  if (await page.isVisible('#' + name + '-panel')) return;
  await closePanel(page);
  if (name === 'decor') { await page.click('#view'); await page.click('#view-panel [data-open=decor]'); return panelStill(page); }
  const button = { status: '#now', view: '#view', sound: '#sound', menu: '#menu' }[name];
  if (!button) {
    await page.click('#menu');
    const through = { look: 'me', lang: 'settings', turn: 'settings', graphics: 'settings', account: 'settings' }[name];
    if (through) await page.click(`#menu-panel [data-open=${through}]`);
    await page.click(`.sheet:visible [data-open=${name}]:visible`);
  } else await page.click(button);
  await panelStill(page);
}
// Lets an opening panel finish its slide: a click on something that still moves can end up on its neighbour.
export const panelStill = page => page.evaluate(() => {
  for (const slide of document.getAnimations()) if (['up', 'across'].includes(slide.animationName)) slide.finish();
});
// Picks one choice in the open look panel, such as 'hair', 'long'.
export async function pickLook(page, part, value) {
  const tab = { hair: 'hair', hairColour: 'hair', top: 'clothes', shirt: 'clothes', hood: 'hood', extras: 'extras', pet: 'animal', coat: 'coat', load: 'load', wear: 'wear' }[part];
  await page.click(`#look-panel [data-side=${['animal', 'coat', 'load', 'wear'].includes(tab) ? 'pet' : 'me'}]`);
  await page.click(`[data-tab=${tab}]`);
  await page.click(`#look-panel [data-${part.replace('C', '-c')}="${value}"]`);
}
export async function closePanel(page) {
  const close = page.locator('.sheet:visible [data-close]');
  if (await close.count()) await close.click();
}
// Starts the rhythm that is already chosen, 25/5 at first.
export async function startFocus(page) {
  await page.click('#start');
  await page.waitForSelector('#focus-panel:visible');
  await panelStill(page);
  await page.click('[data-focus=go]');
  await until(page, 'focusing', () => document.getElementById('stage').dataset.state === 'focus');
}
// Changes the stored turn of focus while the page is closed, and comes back. A page that is open would write its own.
export async function shiftTurn(page, by) {
  const url = page.url();
  await page.goto(new URL('/?list', url).href);
  await page.evaluate(([key, by]) => {
    const kept = JSON.parse(localStorage.getItem(key));
    for (const name of Object.keys(by)) kept[name] = Date.now() + by[name];
    localStorage.setItem(key, JSON.stringify(kept));
  }, ['body-doubling:' + new URL(url).pathname, by]);
  await page.goto(url);
  await roomReady(page);
}
// Moves on to just after the end of the focus.
export async function toBreak(page) {
  await shiftTurn(page, { end: -1000 });
  await until(page, 'on a break', () => document.getElementById('stage').dataset.state === 'break');
}
// The tab something stands under.
export const groupOf = kind => Object.keys(groups).find(name => Object.hasOwn(groups[name], kind)) ?? 'own';
export async function pickStatus(page, kind) {
  await openPanel(page, 'status');
  await page.click(`#status-tabs [data-group=${groupOf(kind)}]`);
  await page.click(`#status-pick [data-status=${kind}]:visible`);
  await closePanel(page);
}

// Sets the name a person shows to their friend.
export async function setMyName(page, name) {
  await openPanel(page, 'me');
  await page.fill('#my-name', name);
  await page.press('#my-name', 'Enter');
  await closePanel(page);
}
