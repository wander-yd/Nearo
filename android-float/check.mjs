// Tries the floating room on a running emulator, over another app.
// node android-float/check.mjs <debug apk>
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1e8, timeout: 60_000 });
const shell = command => adb('shell', command);
const sleep = time => new Promise(done => setTimeout(done, time));
mkdirSync('test-output', { recursive: true });
const shot = name => writeFileSync(`test-output/float-${name}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8, timeout: 30_000 }));
const failures = [];
async function part(name, check) {
  try { await check(); console.log('ok - ' + name); } catch (error) {
    failures.push(name);
    console.log('not ok - ' + name + '\n' + error.stack);
    try { shot('failed-' + failures.length); } catch { /* the emulator is gone */ }
  }
}
async function until(label, check, timeout = 20_000) {
  for (const stop = Date.now() + timeout; Date.now() < stop; await sleep(400)) { const value = check(); if (value) return value; }
  throw new Error('timed out waiting for: ' + label);
}

const app = 'app.nearo.floating';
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
const settings = () => shell(`run-as ${app} cat shared_prefs/float.xml`);
// Presses a button on the card, found by its name as a screen reader would.
async function press(name) {
  shell('uiautomator dump --windows /sdcard/ui.xml');
  const found = new RegExp(`content-desc="${name}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`).exec(shell('cat /sdcard/ui.xml'));
  assert.ok(found, name + ' is on the card');
  const [left, top, right, bottom] = found.slice(1).map(Number);
  await tap(Math.round((left + right) / 2), Math.round((top + bottom) / 2));
}

try {
  adb('wait-for-device');
  shell('settings put global hide_error_dialogs 1');
  shell('pm disable-user --user 0 com.google.android.gms'); // restarts a minute after booting and takes apps down with it
  shell('settings put global heads_up_notifications_enabled 0'); // they complain about that, on top of the card
  shell('wm size 540x1204'); // POCO M5, at half the pixels
  shell('wm density 220');
  adb('install', '-r', process.argv[2]);
  shell(`pm grant ${app} android.permission.POST_NOTIFICATIONS`);
  shell(`am start -W -n ${app}/.MainActivity`);
  await sleep(1500);
  shot('0-app');
  shell(`appops set ${app} SYSTEM_ALERT_WINDOW allow`);
  shell('uiautomator dump /sdcard/ui.xml');
  const start = /text="Float"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(shell('cat /sdcard/ui.xml')).slice(1).map(Number);
  await tap(Math.round((start[0] + start[2]) / 2), Math.round((start[1] + start[3]) / 2));
  // Another app behind the room. Not Settings: Android hides floating windows there.
  shell('am start -W -a android.intent.action.DIAL');
  try { await until('the room', () => room()?.shown); }
  catch (error) { console.log(shell(`dumpsys activity services ${app}`), shell('dumpsys window windows | grep -A25 -i nearo | head -60')); throw error; }
  await sleep(1500);

  await part('floats over another app', async () => {
    assert.doesNotMatch(/topResumedActivity=.*/.exec(shell('dumpsys activity activities'))[0], /nearo/);
    assert.equal(windows().length, 1);
    shot('1-saver');
  });
  await part('drags', async () => {
    const before = room(), [x, y] = middle(before);
    shell(`input swipe ${x} ${y} ${x - 150} ${y - 300} 600`);
    await sleep(700);
    const after = room();
    assert.ok(Math.abs(after.left - before.left + 150) < 12 && Math.abs(after.top - before.top + 300) < 12, JSON.stringify([before, after]));
    assert.equal(windows().length, 1, 'the ✕ is gone again');
  });
  await part('a tap opens the card, a tap elsewhere closes it', async () => {
    await tap(...middle(room()));
    assert.equal(windows().length, 2);
    shot('2-card');
    await tap(20, 400);
    assert.equal(windows().length, 1);
    await tap(...middle(room()));
    assert.equal(windows().length, 2);
    await tap(...middle(room()));
    assert.equal(windows().length, 1, 'a second tap on the room closes it too');
  });
  await part('looks, statuses, turning', async () => {
    await tap(...middle(room()));
    for (const [name, key] of [['Cabin', 'cabin'], ['Just us', 'duo'], ['No walls', 'floor']]) {
      await press(name);
      assert.match(settings(), new RegExp(`name="look">${key}<`));
      await sleep(400);
      shot('3-' + key);
    }
    for (const [name, key] of [['Rest', 'rest'], ['Ebby away', 'away'], ['Eat', 'eat'], ['Focus', 'focus']]) {
      await press(name);
      assert.match(settings(), new RegExp(`name="status">${key}<`));
      if (key === 'away') { await sleep(400); shot('3-away'); }
    }
    await press('Turn right');
    assert.match(settings(), /angle-floor" value="1"/);
    await press('Turn left');
    assert.match(settings(), /angle-floor" value="0"/);
  });
  await part('size and opacity', async () => {
    const before = room();
    for (const name of ['Size', 'Opacity']) {
      shell('uiautomator dump --windows /sdcard/ui.xml');
      const [left, top, right, bottom] = new RegExp(`class="android.widget.SeekBar"[^>]*content-desc="${name}"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"`).exec(shell('cat /sdcard/ui.xml')).slice(1).map(Number);
      await tap(Math.round(left + (right - left) * .6), Math.round((top + bottom) / 2));
    }
    const after = room();
    assert.ok(after.width > before.width + 20, JSON.stringify([before, after]));
    assert.ok(after.alpha > .4 && after.alpha < .9, 'alpha ' + after.alpha);
    shot('4-size-opacity');
  });
  await part('tap through reaches the app behind', async () => {
    await press('Tap through');
    assert.equal(windows().length, 1);
    assert.equal(room().touchable, false);
    assert.ok(room().alpha <= .8);
    const [x, y] = middle(room());
    const top = () => /topResumedActivity=.*/.exec(shell('dumpsys activity activities'))[0];
    const before = top();
    shell('logcat -c');
    await tap(x, y);
    await sleep(1500);
    assert.doesNotMatch(shell('logcat -d'), /Untrusted touch/);
    console.log('behind:', before.trim(), '->', top().trim());
    // The notification's button; the service is not open to other apps, so root presses it here.
    adb('root'); await sleep(2000); adb('wait-for-device');
    console.log(shell(`am start-foreground-service -n ${app}/.FloatService -a touch`).trim());
    await until('touch again', () => room().touchable);
  });
  await part('stops while the screen is off', async () => {
    shell('input keyevent 223');
    await until('sleep', () => /NearoFloat: asleep/.test(shell('logcat -d')));
    shell('input keyevent 224');
    await until('awake', () => /NearoFloat: awake/.test(shell('logcat -d')));
    shell('wm dismiss-keyguard');
    await sleep(1500);
    assert.ok(room().shown);
  });
  await part('memory in power saving', async () => { console.log(/TOTAL PSS:.*/.exec(shell(`dumpsys meminfo ${app}`))?.[0]); });

  // The emulator dies drawing 3D, so the debug build's page has none: this shows that the
  // see-through page opens and the pictures take over. The 3D itself needs a real phone.
  await part('live 3D gives way to the pictures where there is none', async () => {
    shell('logcat -c');
    await tap(...middle(room()));
    await press('Live 3D');
    const said = await until('an answer', () => /NearoFloat: (drawn|no3d|gone)/.exec(shell('logcat -d'))?.[1], 90_000);
    assert.equal(said, 'no3d');
    await until('power saving', () => /name="saver" value="true"/.test(settings()));
    await tap(20, 400);
    shot('5-no3d');
  });
  await part('dropping it on the ✕ closes it', async () => {
    const [x, y] = middle(room()), to = [270, Math.round(1204 - 110 * 220 / 160)];
    shell(`input swipe ${x} ${y} ${to[0]} ${to[1]} 900`);
    await until('no window', () => windows().length === 0);
    assert.doesNotMatch(shell(`dumpsys activity services ${app}`), /ServiceRecord/);
  });
} catch (error) {
  failures.push('the check itself');
  console.log(error.stack);
  try { shot('failed'); } catch { /* the emulator is gone */ }
}
try { console.log(adb('logcat', '-d').split('\n').filter(line => /NearoFloat|AndroidRuntime|nearo.*(died|crash|Killing|denied|not allowed|service)/i.test(line)).slice(-60).join('\n')); } catch { /* the emulator is gone */ }
console.log(failures.length ? 'failed: ' + failures.join(', ') : 'all fine');
process.exit(failures.length ? 1 : 0);
