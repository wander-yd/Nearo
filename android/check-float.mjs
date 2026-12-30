// Tries the room that floats over other apps on a running emulator, against this repo's server.
// Usage: node android/check-float.mjs <debug apk> <the next one, not used here> <the test player's apk>
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import WebSocket from 'ws';
import { copyApp, output, sleep, startServer } from '../test/helpers.js';
import { adb, connect, connectAt, failures, measureTop, onTop, part, prepare, shell, shot, until } from './phone.mjs';

const [apk, , player] = process.argv.slice(2);
// Where our windows are: [{ left, top, right, bottom, touchable, alpha }], the topmost first.
function windows() {
  return shell('dumpsys window windows').split(/\n  Window #\d+ /).filter(text => /^Window\{\S+ u0 Nearo Float\}/.test(text)).map(text => {
    const [left, top, right, bottom] = /\bframe=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/.exec(text).slice(1).map(Number);
    return { left, top, right, bottom, width: right - left, height: bottom - top, touchable: !/NOT_TOUCHABLE/.test(text), alpha: Number(/\balpha=([\d.]+)/.exec(text)?.[1] ?? 1), shown: /isOnScreen=true/.test(text) && !/mViewVisibility=0x8/.test(text) };
  });
}
const room = () => windows().at(-1);
const middle = box => [Math.round((box.left + box.right) / 2), Math.round((box.top + box.bottom) / 2)];
const tap = async (x, y) => { shell(`input tap ${x} ${y}`); await sleep(700); };
const settings = () => shell('run-as app.nearo cat shared_prefs/float.xml');
const log = () => shell('logcat -d -s NearoFloat');
function find(name, more = '') {
  try { shell('uiautomator dump --windows /sdcard/ui.xml'); } catch { shell('uiautomator dump --windows /sdcard/ui.xml'); } // the tool itself falls over now and then
  const found = new RegExp(`${more}(?:content-desc|text)="${name}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`).exec(shell('cat /sdcard/ui.xml'));
  assert.ok(found, name + ' is on the card');
  const [left, top, right, bottom] = found.slice(1).map(Number);
  return { left, top, right, bottom };
}
// Presses a button on the card, found by its name as a screen reader would.
const press = name => tap(...middle(find(name)));
const openCard = async () => { for (let n = 0; n < 2 && windows().length === 1; n++) await tap(...middle(room())); /* a tap can get lost while Android is still moving windows */ assert.equal(windows().length, 2, 'the card is open'); };
const closeCard = async () => { if (windows().length > 1) await tap(20, 300); assert.equal(windows().length, 1); };
const dialer = async () => { // not Settings: Android hides floating windows there
  shell('am start -W -a android.intent.action.DIAL');
  await until('the room', () => room()?.shown);
};

const app = copyApp();
const index = join(app.dir, 'public/index.html');
writeFileSync(index, readFileSync(index, 'utf8').replace('<script type="module"', "<script>window.roomForce = 'pictures'; window.keepControls = true;</script>\n  $&"));
// The emulator dies drawing 3D. So this page says the same things to the app as the real one, but draws plain
// colours: one for each thing someone can do. The imports stay named, because the site collects them.
const desk = join(app.dir, 'desktop/page/desk.js');
const names = [...readFileSync(desk, 'utf8').matchAll(/(?:from|import\()\s*'(\/[^']+)'/g)].map(match => match[1]);
writeFileSync(desk, `if (window.never) { ${names.map(name => `await import('${name}');`).join(' ')} }
const { look, saver, key } = window.desk, tell = text => window.chrome.webview.postMessage(text);
const wrap = document.getElementById('room'), canvas = wrap.querySelector('canvas'), ink = canvas.getContext('2d');
const [w, h] = look === 'duo' ? [146, 136] : [232, 226], colours = { focus: '#4a6fa5', phone: '#8a5fb0', break: '#5c9c62', here: '#e0a850', eat: '#d9534f', sleep: '#334', pet: '#ddd' };
const draw = (scene, x, y, n) => {
  ink.fillStyle = scene.time === 'day' ? '#cfa77a' : '#6b4c35'; ink.fillRect(x + 20, y + 60, w - 40, h - 70);
  scene.seats.forEach((who, i) => { ink.fillStyle = who.pet ? colours.pet : colours[who.state === 'idle' ? who.kind : who.state] ?? '#0ff'; ink.fillRect(x + (i ? w - 65 : 25), y + 50, 40, h - 90); ink.fillStyle = '#fff'; ink.fillText(String(n), x + (i ? w - 80 : 60), y + 80); });
};
tell('size ' + w + ' ' + h);
if (saver) {
  canvas.width = w * 8; canvas.height = h * 5;
  const heads = [];
  for (let n = 0; n < 40; n++) { draw(JSON.parse(window.desk.scene), n % 8 * w, Math.floor(n / 8) * h, n); heads.push(45, 45, w - 45, 45); }
  tell('picture ' + key + ' ' + btoa(atob(canvas.toDataURL('image/png').split(',')[1]) + 'heads ' + heads.join(' ')));
} else {
  canvas.width = w; canvas.height = h; canvas.style.width = '100%';
  draw(JSON.parse(window.desk.scene), 0, 0, 'live');
  wrap.dataset.kind = 'live'; wrap.dataset.drawn = '1';
  tell('heads 45 45 ' + (w - 45) + ' 45');
  window.hear = text => { tell('heard ' + text); if (text.startsWith('scene ')) { ink.clearRect(0, 0, w, h); draw(JSON.parse(text.slice(6)), 0, 0, 'live'); } };
}
tell('ready');
`);
const server = await startServer({ dir: app.dir, port: 3000, env: { DATABASE_URL: process.env.TEST_DATABASE_URL } });
const call = async (method, path, token, body) => {
  const response = await fetch(server.url + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) });
  assert.ok(response.ok, path + ' ' + response.status);
  return response.status === 204 ? null : response.json();
};
const account = async letter => (await call('POST', '/api/account', '', { self: letter.repeat(32), rooms: [], look: { hair: letter === 'a' ? 'buzz' : 'long', shirt: 0 } })).token;
let page, friend, browser;
try {
  adb('wait-for-device');
  prepare();
  adb('reverse', 'tcp:3000', 'tcp:3000');
  // Two people who are paired; the first one's account goes on the phone.
  const mine = await account('a'), theirs = await account('b');
  await call('POST', '/api/invite/accept', theirs, { code: (await call('POST', '/api/invite', mine, {})).code });
  const { pairing: { home } } = await call('GET', '/api/me', mine);
  const heard = [];
  friend = new WebSocket(`${server.url.replace('http', 'ws')}/r/${home}?id=${'c'.repeat(32)}`, ['nearo', theirs]);
  friend.on('message', bytes => heard.push(JSON.parse(bytes)));
  await new Promise((resolve, reject) => { friend.on('open', resolve); friend.on('error', reject); });
  const say = message => friend.send(JSON.stringify(message));
  const does = (status, end = 0) => say({ end, name: 'Bea', status });
  const presence = () => heard.findLast(message => message.type === 'presence');
  does('eat');

  adb('install', '-r', apk);
  shell('pm grant app.nearo android.permission.POST_NOTIFICATIONS');
  shell('am start -W -n app.nearo/.MainActivity');
  page = await connectAt(`location.pathname === '/pair' && !document.getElementById('pair-view').hidden`);
  await sleep(1500);
  await measureTop(page);
  const { code } = await call('POST', '/api/pair', mine);
  await page.tap('#pair-input');
  shell('input text ' + code);
  await sleep(1000);
  await page.tap('#pair-submit');
  await until('home', () => page.run(`location.pathname === '/r/${home}' && !document.getElementById('room-view').hidden`));
  await sleep(5000);

  await part('off by default; the switch asks Android first and then turns on', async () => {
    assert.equal(await page.run(`document.getElementById('floating').hidden + ' ' + document.getElementById('floating').getAttribute('aria-pressed')`), 'false false');
    assert.doesNotMatch(shell('dumpsys activity services app.nearo'), /ServiceRecord.*FloatService/);
    assert.equal(shell('pidof app.nearo:float || true').trim(), '', 'nothing of it runs');
    await page.run(`document.querySelector('[data-open=settings]').click()`);
    await sleep(800);
    shot('1-switch-off');
    await page.tap('#floating');
    await until('Android\'s question', () => !onTop(), 15_000);
    await sleep(1500);
    shot('1-question');
    shell('appops set app.nearo SYSTEM_ALERT_WINDOW allow');
    shell('input keyevent 4');
    await until('Nearo again', () => onTop() || void shell('input keyevent 4'), 15_000);
    await until('on', () => page.run(`document.getElementById('floating').getAttribute('aria-pressed') === 'true'`), 10_000);
    await sleep(700);
    // Then Android asks whether its switch may stand among the phone's own.
    shot('1-tile-question');
    await press('Add tile');
    shot('1-switch-on');
    // The page hands its pictures to the card, which runs in another process.
    await until('the pictures', () => /floating-tiles$/m.test(shell('run-as app.nearo ls files')), 60_000);
    assert.ok(!room()?.shown, 'not over Nearo itself');
  });
  await part('floats over another app with what the other one really does', async () => {
    await dialer();
    await until('the picture', () => /NearoFloat: picture/.test(log()), 60_000);
    await until('the connection', () => /NearoFloat: connected/.test(log()), 20_000);
    await sleep(1500);
    assert.equal(windows().length, 1);
    shot('2-eats');
    const before = (log().match(/NearoFloat: picture/g) ?? []).length;
    does('sleep');
    await until('another picture', () => (log().match(/NearoFloat: picture/g) ?? []).length > before, 30_000);
    const over = icons => until('the bubble', () => new RegExp('over their heads: ' + icons).test(log()), 5000);
    await over('(null 🍜|🍜 null)'); // nothing over someone who is just here
    await over('(null 🌙|🌙 null)');
    await sleep(700);
    shot('2-sleeps');
  });
  await part('stays where it is put, and sits down near the bottom', async () => {
    const before = room(), [x, y] = middle(before);
    assert.ok(before.bottom > 1100, 'at the bottom: ' + JSON.stringify(before));
    shell(`input swipe ${x} ${y} ${x - 150} ${y - 400} 600`);
    await sleep(1000);
    const after = room();
    assert.ok(Math.abs(after.left - before.left + 150) < 12 && Math.abs(after.top - before.top + 400) < 12, JSON.stringify([before, after]));
    shot('2-anywhere');
    const [a, b] = middle(after);
    shell(`input swipe ${a} ${b} ${a} ${b + 370} 600`); // not quite down
    await sleep(1000);
    assert.ok(Math.abs(room().top - before.top) < 3, 'sits again: ' + JSON.stringify([before, room()]));
    assert.equal(windows().length, 1, 'the ✕ is gone again');
  });
  await part('a tap opens the card, a tap elsewhere closes it', async () => {
    await openCard();
    shot('3-card');
    assert.ok(room().bottom <= windows()[0].top, 'the card does not cover the room');
    await closeCard();
    await openCard();
    await tap(...middle(room()));
    assert.equal(windows().length, 1, 'a second tap on the room closes it too');
  });
  await part('everything on both pages of the card has a name and is large enough for a finger', async () => {
    const dp = Number(/(\d+)\s*$/.exec(shell('wm density'))[1]) / 160;
    const measure = () => {
      find('Settings');
      const nodes = [...shell('cat /sdcard/ui.xml').matchAll(/<node [^>]*package="app.nearo"[^>]*>/g)].map(([node]) => {
        const [left, top, right, bottom] = /bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"/.exec(node).slice(1).map(Number);
        const says = name => new RegExp(` ${name}="([^"]*)"`).exec(node)?.[1];
        return { name: says('content-desc') || says('text'), presses: says('clickable') === 'true', scrolls: says('scrollable') === 'true', wide: (right - left) / dp, high: (bottom - top) / dp, top, bottom };
      });
      const all = nodes.filter(one => one.presses && one.top >= windows()[0].top), cut = nodes.filter(one => one.scrolls).map(one => one.bottom); // the next row only peeps out
      assert.ok(all.length > 8, JSON.stringify(nodes));
      return all.filter(one => !one.name || one.wide < 43.5 || (one.high < 43.5 && !cut.includes(one.bottom)));
    };
    await openCard();
    assert.deepEqual(measure(), []);
    await press('Settings');
    shot('5-settings');
    assert.deepEqual(measure(), []);
    await closeCard();
  });
  await part('the weather is the one chosen in Nearo', async () => {
    for (const weather of ['rain', 'snow', 'clear']) {
      await page.run(`document.querySelector('.seg [data-weather=${weather}]').click()`);
      await until(weather, () => new RegExp(`&quot;weather&quot;:&quot;${weather}`).test(settings()), 10_000);
      await sleep(600);
      if (weather !== 'clear') shot('3-' + weather);
      if (weather !== 'snow') continue;
      // Its switch hides it on this phone only.
      await openCard();
      await press('Settings');
      await press('Weather');
      assert.match(settings(), /name="sky" value="false"/);
      shot('3-no-weather');
      await press('Weather');
      assert.match(settings(), /name="sky" value="true"/);
      shot('3-weather');
      await closeCard();
    }
  });
  await part('a status and a wave reach the other one, and theirs come back', async () => {
    await openCard();
    await press('Daily');
    const row = middle(find('Walk'));
    shell(`input swipe ${row[0]} ${row[1] + 20} ${row[0]} ${row[1] - 130} 400`); // the others are further down
    await sleep(700);
    shot('3-scrolled');
    await press('Cook');
    await until('the status', () => presence().friend?.status === 'cook', 10_000);
    await until('it on the page too', () => page.run(`JSON.parse(localStorage.getItem('body-doubling:/r/${home}')).status === 'cook'`), 10_000).catch(error => console.log('the page sleeps behind other apps:', error.message));
    await press('Fun');
    shot('3-fun');
    await press('Game');
    await until('the new status', () => presence().friend?.status === 'game', 10_000);
    await until('it over your own head', () => /over their heads: .*🎮/.test(log()), 5000);
    await press('Wave');
    await until('the wave', () => heard.some(message => message.type === 'react' && message.kind === 'wave'), 10_000);
    await closeCard();
    await sleep(5500);
    say({ react: 'heart' });
    await until('the heart', () => /bubble \d ❤/.test(log()), 10_000);
    shot('4-heart');
  });
  await part('pushed into an edge half of them stays, or a tab, and a tap brings them back', async () => {
    const wide = Number(/(\d+)x\d+\s*$/.exec(shell('wm size'))[1]), before = room(), stands = () => log().match(/stands .*/g)?.at(-1);
    const push = async (from, to) => { const [x, y] = middle(from); shell(`input swipe ${x} ${y} ${x + to} ${y - 100} 600`); await sleep(1500); };
    // By the left, the middle or the right of them, to where the finger is this far from the edge.
    const pull = async (part, to) => { const from = room(), y = middle(from)[1]; shell(`input swipe ${Math.round(from.left + from.width * part)} ${y} ${to} ${y - 100} 600`); await sleep(1500); };
    const count = () => (log().match(/stands /g) ?? []).length;
    const seat = icon => log().match(/over their heads: .*/g).at(-1).slice(18).trim().split(' ').indexOf(icon);
    does('eat');
    await until('what the other one does', () => seat('🍜') >= 0, 10_000);

    await push(before, wide - before.right + Math.round(before.width * .3));
    assert.equal(stands(), 'stands half in the edge');
    const half = room();
    assert.ok(Math.abs(half.left + half.width / 2 - wide) < 3 && half.shown, JSON.stringify(half));
    await until('the other one on the side in sight', () => seat('🍜') === 0, 20_000);
    await sleep(700);
    shot('9-half');
    await tap(half.left + Math.round(half.width / 4), middle(half)[1]);
    assert.deepEqual([room().left, room().top], [before.left, before.top], 'where they were');
    assert.equal(windows().length, 1, 'and no card');

    for (const part of [.15, .5, .85]) {
      await pull(part, wide - 5);
      assert.equal(stands(), 'stands behind a tab', 'held at ' + part);
      if (part > .8) break;
      await tap(...middle(windows()[0]));
      assert.equal(stands(), 'stands free');
    }
    assert.ok(windows().length === 2 && !room().shown, JSON.stringify(windows()));
    const tab = windows()[0];
    assert.equal(tab.right, wide);
    shot('9-tab');
    say({ react: 'wave' });
    await until('the wave', () => /bubble \d 👋/.test(log().slice(log().lastIndexOf('behind a tab'))), 10_000);
    shot('9-wave');
    // The other edge, straight from the tab: a pull inwards from there must not be Android's Back.
    const front = shell('dumpsys activity activities').match(/topResumedActivity=.*/)?.[0], n = count();
    shell(`input swipe ${wide - 12} ${middle(tab)[1]} 30 ${middle(tab)[1] - 60} 700`);
    await until('them to land', () => count() > n, 5000);
    await sleep(700);
    assert.equal(shell('dumpsys activity activities').match(/topResumedActivity=.*/)?.[0], front, 'not Back');
    assert.equal(stands(), 'stands free');
    assert.equal(windows().length, 1);
    await pull(.8, Math.round(room().left + before.width * .4));
    assert.equal(stands(), 'stands half in the edge');
    assert.ok(Math.abs(room().right - room().width / 2) < 3, JSON.stringify(room()));
    await until('the other one on that side now', () => seat('🍜') === 1, 20_000);
    await sleep(700);
    shot('9-left');
    await pull(.8, 5);
    assert.equal(stands(), 'stands behind a tab');
    assert.equal(windows()[0].left, 0);
    // Kept while the screen turns and while the phone sleeps.
    const upright = windows()[0];
    shell('wm set-ignore-orientation-request true; wm user-rotation lock 1'); // the dialer itself would stay upright
    try {
      await sleep(3000);
      shot('9-turned');
      assert.ok(windows()[0].shown && windows()[0].left < 100 && windows()[0].bottom <= wide, JSON.stringify(windows()));
    } finally {
      shell('wm user-rotation lock 0; wm set-ignore-orientation-request false');
      await sleep(3000);
    }
    assert.equal(windows()[0].top, upright.top, 'back where it was');
    shell('input keyevent 223');
    await sleep(3000);
    shell('input keyevent 224; wm dismiss-keyguard');
    await until('the tab again', () => windows().length === 2 && windows()[0].shown, 15_000);
    await until('its connection', () => log().lastIndexOf('connected') > log().lastIndexOf('asleep'), 20_000);
    await tap(...middle(windows()[0]));
    assert.equal(windows().length, 1);
    assert.equal(stands(), 'stands free');
    const [x, y] = middle(room()), [toX, toY] = middle(before);
    shell(`input swipe ${x} ${y} ${toX} ${toY} 600`); // for what follows
    await sleep(1500);
    assert.ok(Math.abs(room().left - before.left) < 12 && Math.abs(room().top - before.top) < 12, JSON.stringify([before, room()]));
    does('sleep');
  });
  await part('the card plays and pauses another music app', async () => {
    adb('install', '-r', player);
    shell('am start-foreground-service -n test.player/.Player');
    const heardKey = key => until(key, () => new RegExp('Player *: ' + key + '$', 'm').test(shell('logcat -d -s Player')), 10_000);
    await heardKey('playing');
    await openCard();
    await sleep(1500);
    await press('Pause');
    await heardKey('pause');
    await sleep(1500);
    await press('Play');
    await heardKey('play');
    await press('Next song');
    await heardKey('next');
    await closeCard();
  });
  await part('the notification has the same buttons', async () => {
    shell('cmd statusbar expand-notifications');
    await sleep(1500);
    shell('input swipe 270 900 270 150 400'); // past what the emulator's own apps complain about
    await sleep(1500);
    shot('4-notification');
    await press('Pause');
    await until('quiet', () => (shell('logcat -d -s Player').match(/: pause$/gm) ?? []).length === 2, 10_000);
    await press('Put away');
    await until('no room', () => !room()?.shown, 10_000);
    await sleep(1000);
    shot('4-put-away');
    await press('The room is put away');
    await until('the room', () => room()?.shown, 10_000);
    shell('cmd statusbar collapse');
    await until('its connection', () => log().lastIndexOf('connected') > log().lastIndexOf('asleep'), 20_000);
    await sleep(1000);
  });
  shell('cmd statusbar collapse');
  await part('in a game that fills the screen they sit on its edge', async () => {
    const before = room();
    shell('am start -W -n test.player/.Full');
    await sleep(2500);
    shot('4-full');
    assert.ok(room().top > before.top + 10, JSON.stringify([before, room()]));
    await dialer();
    await sleep(1000);
    assert.equal(room().top, before.top);
  });
  await part('during a focus the card shows until when', async () => {
    does('here', Date.now() + 20 * 60_000);
    await openCard();
    await sleep(1500);
    shot('4-friend-focuses');
    await closeCard();
  });
  await part('during your own you choose what you do meanwhile', async () => {
    await page.run(`document.getElementById('start').click()`);
    await sleep(700);
    await page.run(`document.querySelector('[data-focus=go]').click()`);
    await until('the focus', () => presence().friend?.end > Date.now(), 15_000);
    await sleep(1500);
    await openCard();
    shot('4-focus');
    assert.throws(() => find('Phone'), /is on the card/, 'that would stop it');
    await press('Tasks');
    await press('Knit');
    await until('it for the other one', () => presence().friend?.act === 'knit', 10_000);
    assert.ok(presence().friend.end > Date.now(), 'and the focus goes on');
    await sleep(700);
    shot('4-knits');
    await closeCard();
    await page.run(`document.getElementById('start').click()`);
    await until('its end', () => !(presence().friend?.end > Date.now()), 15_000);
  });
  await part('a focus starts, stops and comes back from the card', async () => {
    const rings = () => /Alarm\{[^}]* app\.nearo\}/.test(shell('dumpsys alarm'));
    const goes = on => until(on ? 'the focus' : 'no focus', () => presence().friend?.end > Date.now() === on, 10_000);
    await openCard();
    await press('Start focus');
    await goes(true);
    assert.ok(presence().friend.end - Date.now() < 26 * 60_000, 'as long as chosen in Nearo');
    assert.ok(rings(), 'the phone will ring');
    shot('4-started');
    await press('End focus');
    await goes(false);
    assert.ok(!rings(), 'and now it will not');
    shot('4-stopped');
    await press('Undo');
    await goes(true);
    assert.ok(rings());
    await press('End focus');
    await goes(false);
    await closeCard();
  });
  await part('one of your own is written on the card', async () => {
    shell('settings put secure show_ime_with_hard_keyboard 1');
    const typing = () => /mInputShown=true/.test(shell('dumpsys input_method'));
    await openCard();
    await press('Mine');
    shot('4-mine');
    await press('New');
    await until('the keyboard', typing, 10_000);
    await sleep(1500);
    shot('4-write');
    shell('input text Tea%swith%sBea');
    await sleep(1000);
    shot('4-written');
    find('Tea with Bea');
    await press('Cook'); // the words chose another one, in the same row
    shot('4-motion');
    await press('Use'); // it only takes the tap when the keyboard does not cover it
    await until('it for the other one', () => { const { status, custom } = presence().friend ?? {}; return status === 'custom' && custom.emoji + custom.words === '🍲Tea with Bea'; }, 10_000);
    await until('no keyboard', () => !typing(), 10_000);
    await sleep(700);
    shot('4-own');
    find('Tea with Bea');
    // Back leaves the form and closes nothing else.
    await press('New');
    await until('the keyboard', typing, 10_000);
    shell('input keyevent 4');
    await until('no keyboard', () => !typing(), 10_000);
    await sleep(700);
    if (!/text="Tea with Bea"/.test((shell('uiautomator dump --windows /sdcard/ui.xml'), shell('cat /sdcard/ui.xml')))) await press('Back'); // the first one was for the keyboard
    find('Tea with Bea');
    await press('Recent');
    await press('Here');
    await closeCard();
    shell('am start -W -n app.nearo/.MainActivity');
    await until('Nearo', onTop, 15_000);
    await until('it among those in Nearo', () => page.run(`JSON.parse(localStorage.getItem('body-doubling:own-statuses')).some(one => one.words === 'Tea with Bea')`), 15_000);
    await dialer();
  });
  await part('speaks the language chosen in Nearo', async () => {
    for (const [language, daily, cook, wave] of [['zh', '生活', '煮饭', '挥手'], ['hant', '生活', '煮飯', '揮手'], ['en', 'Daily', 'Cook', 'Wave']]) {
      // In Nearo itself, as a person does; Android soon freezes a page that is behind another app.
      shell('am start -W -n app.nearo/.MainActivity');
      await until('Nearo', onTop, 15_000);
      await page.run(`document.querySelector('[data-lang=${language}]').click()`);
      await sleep(1000);
      await dialer();
      await sleep(1000);
      await openCard();
      await press(daily); // it opens at what they do
      shot('4-lang-' + language);
      find(cook);
      find(wave);
      await closeCard();
    }
    assert.ok(room()?.shown, 'the room stays');
  });
  await part('looks, turning, size and opacity', async () => {
    await openCard();
    await press('Settings');
    shot('5-more');
    for (const [name, key] of [['Cabin', 'cabin'], ['Just us', 'duo'], ['No walls', 'floor']]) {
      await press(name);
      assert.match(settings(), new RegExp(`name="look">${key}<`));
    }
    await press('Turn right');
    assert.match(settings(), /angle-floor" value="1"/);
    const before = room();
    for (const name of ['Size', 'Opacity']) {
      const bar = find(name, 'class="android.widget.SeekBar"[^>]*');
      await tap(Math.round(bar.left + (bar.right - bar.left) * .6), middle(bar)[1]);
    }
    const after = room();
    assert.ok(after.width > before.width + 20, JSON.stringify([before, after]));
    assert.ok(after.alpha > .4 && after.alpha < .9, 'alpha ' + after.alpha);
  });
  await part('the live room takes over from the picture, and back', async () => {
    await press('Power saving');
    await until('the live room', () => /NearoFloat: drawn/.test(log()), 60_000);
    const news = () => (log().match(/heard scene /g) ?? []).length;
    await until('what happened while it opened', news, 10_000);
    const before = news();
    does('eat');
    await until('news in it', () => news() > before, 10_000);
    await sleep(700);
    shot('6-live');
    await press('Power saving');
    await sleep(1500);
    assert.match(settings(), /name="saver" value="true"/);
  });
  await part('it can stay on the home screen only', async () => {
    shell('appops set app.nearo GET_USAGE_STATS allow');
    await press('Always on top');
    try { await until('no room over the dialer', () => !room()?.shown, 10_000); } catch (error) {
      console.log(shell('date') + shell('dumpsys usagestats').split('\n').filter(line => /ACTIVITY_(RESUMED|PAUSED|STOPPED)/.test(line)).slice(0, 60).join('\n'));
      throw error;
    }
    shell('input keyevent 3');
    await until('the room at home', () => room()?.shown, 10_000);
    shot('6-home');
    shell('am start -W -a android.intent.action.DIAL');
    await until('no room again', () => !room()?.shown, 10_000);
    shell('input keyevent 3');
    await until('the room at home again', () => room()?.shown, 10_000);
    await openCard();
    await press('Settings');
    await press('Always on top');
    await closeCard();
    await dialer();
    await openCard();
    await press('Settings');
  });
  await part('tap through reaches the app behind', async () => {
    await press('Tap through');
    assert.equal(windows().length, 1);
    assert.equal(room().touchable, false);
    assert.ok(room().alpha <= .8);
    shell('logcat -c');
    await tap(...middle(room()));
    await sleep(1500);
    assert.doesNotMatch(shell('logcat -d'), /Untrusted touch/);
    // The notification's button; the service is not open to other apps, so root presses it here.
    adb('root'); await sleep(2000); adb('wait-for-device'); adb('reverse', 'tcp:3000', 'tcp:3000');
    shell('am start-foreground-service -n app.nearo/.FloatService -a touch');
    await until('touch again', () => room().touchable);
  });
  await part('rests while the screen is off, and its owner stays', async () => {
    shell('logcat -c');
    shell('input keyevent 223');
    await until('sleep', () => /NearoFloat: asleep/.test(log()), 15_000);
    await sleep(1500);
    assert.equal(presence().friend?.online, true, 'still here for the other one');
    shell('input keyevent 224');
    shell('wm dismiss-keyguard');
    await until('awake', () => /NearoFloat: awake[^]*connected/.test(log()), 30_000);
    assert.ok(room().shown);
  });
  const visit = async () => {
    const open = async () => { await openCard(); await press('Open Nearo'); await until('Nearo', onTop, 15_000); };
    try { await open(); } catch (error) {
      // Just after the screen comes on, this Android sometimes loses track of what is in front: Nearo opens, and the app
      // behind it takes its place again without anyone asking. Then Nearo says that it went off screen.
      // Or it accepts that Nearo comes to the front and never carries it out; the home screen gets it out of that.
      const accepted = /START u0 .*app\.nearo\/\.MainActivity.*BAL_ALLOW/.test(shell('logcat -d -s ActivityTaskManager').slice(-3000));
      if (!accepted && !/ Nearo *: Off screen/.test(shell('logcat -d -s Nearo'))) throw error;
      console.log('Android sent Nearo back; once more');
      shell('input keyevent 3');
      await sleep(1500);
      await dialer();
      await open();
    }
    await until('no window over it', () => !room()?.shown, 10_000);
    await dialer();
  };
  await part('makes way for Nearo and comes back', visit);
  await part('and as the live room too', async () => {
    const live = async name => { await openCard(); await press('Settings'); await press(name); await closeCard(); };
    await live('Power saving');
    await sleep(3000);
    await visit();
    await live('Power saving');
  });
  await part('your own camera, which goes on behind other apps only with the floating room', async () => {
    // The other one watches in a real browser. Without the feature named here it would hide its address, which the emulator cannot look up.
    browser = await chromium.launch({ channel: 'chrome', args: ['--disable-features=WebRtcHideLocalIpsWithMdns'] });
    const watcher = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    await watcher.addInitScript(token => localStorage.setItem('body-doubling:token', token), theirs);
    await watcher.goto(`${server.url}/r/${home}`);
    const at = () => watcher.evaluate(() => { const film = document.querySelector('#their video'); return film.videoWidth && !document.getElementById('their').classList.contains('waiting') ? film.currentTime : 0; });
    const moves = async (label, time = 20_000) => { const from = await at(); await until(label, async () => { const now = await at(); return now > 0 && Math.abs(now - from) > .5; }, time); };
    const says = text => until('the other one to read ' + text, () => watcher.evaluate(text => document.getElementById('their-words').textContent === text, text), 20_000);
    const service = () => /ServiceRecord.*\.Film\b/.test(shell('dumpsys activity services app.nearo'));
    const film = () => shell('logcat -d -s Nearo').split('\n').filter(line => /[Cc]amera/.test(line)).join('\n');
    const nearo = async () => { shell('am start -W -n app.nearo/.MainActivity'); await until('Nearo', onTop, 15_000); await sleep(1500); };

    // Presses a button among the notifications, which may be folded up.
    const shade = async (name, row) => {
      shell('cmd statusbar expand-notifications');
      await sleep(1500);
      shell('input swipe 270 900 270 150 400');
      await sleep(1500);
      shot('8-' + name.split(' ')[0].toLowerCase());
      try {
        if (row) { // folded up: its own arrow opens it
          await tap(479, middle(find(row))[1]);
          shot('8-notice-open');
        }
        await press(name);
      } finally { shell('cmd statusbar collapse'); }
    };

    await nearo();
    page.close(); // it answers no more after all that came before
    page = await connect();
    await until('home', () => page.run(`!document.getElementById('cam').hidden`));
    await page.tap('#cam');
    await sleep(2000);
    shot('8-asks');
    await press('While using the app');
    await until('your own picture', () => page.run(`document.getElementById('cam-preview').videoWidth > 0`), 20_000);
    assert.equal(service(), false, 'nobody else sees it yet');
    await until('the button for the other camera', () => page.run(`!document.getElementById('cam-flip').hidden`), 5000);
    shot('8-own');
    await page.tap('#cam-go');
    await until('the service', service, 10_000);
    await moves('the picture at the other one', 40_000);
    await sleep(1000);
    shot('8-live');
    await watcher.screenshot({ path: join(output, 'android-8-other.png') });
    assert.equal(await page.run(`document.getElementById('cam-preview').srcObject.getAudioTracks().length`), 0);

    await dialer();
    try {
      for (let n = 0; n < 5; n++) { await sleep(5000); await moves('it goes on behind another app, after ' + n * 5 + ' s'); }
    } finally { console.log(film()); }
    shot('8-behind');
    shell('cmd statusbar expand-notifications');
    await sleep(1500);
    shot('8-notice');
    shell('cmd statusbar collapse');
    await sleep(1000);

    // A locked phone rests, and so it stays until Nearo is open again.
    shell('input keyevent 223');
    await until('no service', () => !service(), 15_000);
    shell('input keyevent 224');
    shell('wm dismiss-keyguard');
    await sleep(3000);
    assert.equal(service(), false);
    const rested = () => page.run(`document.getElementById('cam-preview').srcObject === null`);
    await until('the camera to be off', rested, 10_000).catch(async error => { console.log('hidden, live:', await page.run(`document.hidden + ' ' + document.getElementById('cam').className`)); throw error; });
    await nearo();
    await moves('the picture again', 40_000);

    // The notification's button ends it.
    await dialer();
    await moves('behind another app again');
    await shade('Turn camera off', 'Your camera is on');
    await until('the end', async () => !service() && await watcher.evaluate(() => document.getElementById('their').hidden), 15_000);
    await nearo();
    assert.equal(await page.run(`document.getElementById('cam').classList.contains('live')`), false);

    // With the floating room put away it rests too.
    await page.tap('#cam');
    await until('your own picture', () => page.run(`document.getElementById('cam-preview').videoWidth > 0`), 20_000);
    await page.tap('#cam-go');
    await moves('the picture at the other one', 40_000);
    await dialer();
    await shade('Put away');
    await until('no service', () => !service(), 15_000);
    await says('离开一下').catch(() => says('Away for a moment'));
    await nearo();
    await page.run(`document.getElementById('cam').click()`);
    await sleep(500);
    await page.run(`document.getElementById('cam-go').click()`);
    await until('the end', () => !service(), 10_000);
    shell('am start -W -a android.intent.action.DIAL');
    await shade('The room is put away');
    await until('the room', () => room()?.shown, 10_000);
    console.log(film());
  });
  await part('comes back after an update of the app', async () => {
    page.close();
    shell('logcat -c');
    adb('install', '-r', apk);
    await until('the room again', () => room()?.shown, 30_000);
    await until('its connection', () => /NearoFloat: connected/.test(log()), 30_000); // still busy starting before that
    await sleep(2000);
  });
  console.log(/TOTAL PSS:.*/.exec(shell('dumpsys meminfo app.nearo:float'))?.[0]);
  const drop = async () => {
    const [x, y] = middle(room()), to = [270, 133];
    shell(`input swipe ${x} ${y} ${to[0]} ${to[1]} 900`);
    await until('no room', () => !room()?.shown, 10_000);
  };
  await part('dropping it on the ✕ puts it away, and one tap brings it back', async () => {
    const before = room();
    await drop();
    await sleep(500);
    shot('7-undo');
    await press('Bring back');
    await until('the room', () => room()?.shown, 10_000);
    assert.deepEqual([room().left, room().top], [before.left, before.top], 'where it was');
    assert.equal(windows().length, 1);
  });
  await part('the switch above the notifications does too', async () => {
    await sleep(2000);
    await drop();
    await sleep(8000);
    assert.equal(windows().filter(window => window.shown).length, 0, 'the offer goes away');
    shell('cmd statusbar expand-settings');
    await sleep(1500);
    shot('7-switches');
    shell('cmd statusbar collapse');
    shell('cmd statusbar click-tile app.nearo/.FloatTile');
    await until('the room', () => room()?.shown, 10_000);
    shell('cmd statusbar click-tile app.nearo/.FloatTile');
    await until('no room', () => !room()?.shown, 10_000);
  });
  await part('the settings switch it off', async () => {
    shell('am start -W -n app.nearo/.MainActivity');
    page = await connect();
    await until('on in the settings', () => page.run(`!document.getElementById('floating').hidden && document.getElementById('floating').getAttribute('aria-pressed') === 'true'`));
    await page.run(`document.getElementById('floating').click()`);
    await until('off', () => page.run(`document.getElementById('floating').getAttribute('aria-pressed') === 'false'`), 10_000);
    await sleep(1500);
    assert.doesNotMatch(shell('dumpsys activity services app.nearo'), /ServiceRecord.*FloatService/);
    shell('input keyevent 3');
    await sleep(2500);
    assert.equal(windows().length, 0, 'and it stays off');
  });
} catch (error) {
  failures.push('the check itself');
  console.log(error.stack);
  try { shot('failed'); } catch { /* the emulator is gone */ }
}
try { console.log(adb('logcat', '-d').split('\n').filter(line => /NearoFloat|AndroidRuntime|nearo.*(died|crash|Killing|denied|not allowed|service)/i.test(line)).slice(-80).map(line => line.slice(0, 300)).join('\n')); } catch { /* the emulator is gone */ }
console.log(failures.length ? 'failed: ' + failures.join(', ') : 'all fine');
page?.close();
friend?.close();
await browser?.close();
await Promise.race([server.stop(), sleep(5000)]);
app.remove();
process.exit(failures.length ? 1 : 0);
