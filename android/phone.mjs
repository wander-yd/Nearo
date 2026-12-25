// What both checks do with the emulator and with the page inside the app.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import WebSocket from 'ws';
import { output, sleep } from '../test/helpers.js';

export const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1e8, timeout: 60_000 });
export const shell = command => adb('shell', command);
export const shot = name => writeFileSync(join(output, 'android-' + name + '.png'), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8, timeout: 30_000 }));
export const say = text => console.log('ok - ' + text);
export const failures = [];
function lately() { // what the phone said, before a later part empties its log
  try { return shell('logcat -d').split('\n').filter(line => /NearoFloat|ActivityTaskManager|Input ?Dispatcher|uiautomator|nearo/i.test(line) && !/AppsFilter|location\/camera/.test(line)).slice(-40).map(line => line.slice(0, 260)).join('\n'); } catch { return ''; }
}
// The rest still runs when one part fails, so one run shows every problem.
export async function part(name, check) {
  try { await check(); say(name); } catch (error) { failures.push(name); try { shot('failed-' + failures.length); } catch {} console.log('not ok - ' + name + '\n' + error.stack + '\n' + lately()); }
}
export async function until(label, check, timeout = 60_000) {
  for (const stop = Date.now() + timeout; Date.now() < stop; await sleep(500)) {
    try { const value = await check(); if (value) return value; } catch {}
  }
  try { shot('failed'); } catch {}
  throw new Error('timed out waiting for: ' + label);
}
export const onTop = () => /topResumedActivity.*app\.nearo/.test(shell('dumpsys activity activities'));

// How far the page starts below the top of the screen; measured once, with no keyboard open.
let top = 0;
export async function measureTop(page) {
  await page.run(`addEventListener('pointerdown', event => { window.probe = event.clientY * devicePixelRatio; }, { once: true })`);
  shell('input tap 270 1050');
  top = Math.round(1050 - await until('the first tap', () => page.run('window.probe')));
  console.log('the page starts', top, 'pixels down');
  assert.ok(top >= 0 && top < 200, 'a sensible top: ' + top);
}

// Talks to the page inside the app through its debugging socket.
export async function connect() {
  // Looks up the app each time: after an update the one that is running may be just about to end.
  const target = await until('the page', async () => {
    adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + shell('pidof app.nearo').trim());
    return (await (await fetch('http://localhost:9333/json', { signal: AbortSignal.timeout(5000) })).json()).find(item => item.type === 'page');
  }, 90_000);
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.on('open', resolve); socket.on('error', reject); });
  let id = 0;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const own = ++id;
    const listen = data => {
      const message = JSON.parse(data);
      if (message.id !== own) return;
      socket.off('message', listen);
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    };
    socket.on('message', listen);
    setTimeout(() => { socket.off('message', listen); reject(new Error('no answer from the page')); }, 15_000).unref();
    socket.send(JSON.stringify({ id: own, method, params }));
  });
  const run = async expression => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: false });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const tap = async selector => {
    const { x, y } = await run(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: (r.x + r.width / 2) * devicePixelRatio, y: (r.y + r.height / 2) * devicePixelRatio + ${top} }; })()`);
    // A real finger, so that keyboard focus and "was this a tap?" are real too.
    shell(`input tap ${Math.round(x)} ${Math.round(y)}`);
    await sleep(700);
  };
  return { run, tap, close: () => socket.close() };
}

/** The page once this is true in it. The app starts with an empty page, and a connection to that one never sees the next. */
export async function connectAt(expression) {
  let page = await connect();
  await until(expression, async () => {
    try { return await page.run(expression); } catch (error) {
      console.log('connects again:', error.message);
      page.close();
      page = await connect();
    }
  }, 120_000);
  return page;
}

/** The size of the phone, and no browser. */
export function prepare() {
  shell('settings put global hide_error_dialogs 1'); // the slow emulator complains about its own apps
  // Its Google services restart a minute after booting and take every app that used their fonts down with them.
  shell('pm disable-user --user 0 com.google.android.gms');
  shell('settings put global heads_up_notifications_enabled 0'); // other apps complain about that, on top of everything
  shell('am force-stop com.google.android.apps.nexuslauncher'); // closes its "isn't responding" message
  adb('reverse', 'tcp:3000', 'tcp:3000');
  for (const name of ['com.android.chrome', 'org.chromium.webview_shell']) { try { shell('pm disable-user --user 0 ' + name); } catch {} }
  const browsers = shell('cmd package query-activities -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d https://example.com');
  assert.match(browsers, /No activities found/, 'no browser is left on the phone');
  // The size of the phone it is for (POCO M5), at half the pixels.
  shell('wm size 540x1204');
  shell('wm density 220');
}
