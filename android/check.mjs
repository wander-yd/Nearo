// Checks the Android app on a running emulator, against this repo's server.
// Usage: node android/check.mjs <debug apk> <debug apk with the next version> <the pretend music app>
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { copyApp, output, roomPath, sleep, startServer } from '../test/helpers.js';
import { adb, connect, connectAt, failures, measureTop, onTop, part, prepare, say, shell, shot, until } from './phone.mjs';

const [first, second, player] = process.argv.slice(2);
const appVersion = () => /versionCode=(\d+)/.exec(shell('dumpsys package app.nearo'))[1];
const built = /versionCode (\d+)/.exec(readFileSync(new URL('app/build.gradle', import.meta.url), 'utf8'))[1], newer = String(Number(built) + 1); // the two apps

// Presses something in another app, by what its id or text contains.
async function press(what, timeout = 20_000) {
  const spot = await until(what, () => {
    shell('uiautomator dump /sdcard/ui.xml');
    const node = shell('cat /sdcard/ui.xml').split('<node').find(text => new RegExp(what, 'i').test(/(?:resource-id|content-desc|text)="[^"]*(?:done|shutter|ok|next|allow|photo)[^"]*"/i.exec(text)?.[0] ?? ''));
    return node && /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node);
  }, timeout);
  shell(`input tap ${(+spot[1] + +spot[3]) / 2 | 0} ${(+spot[2] + +spot[4]) / 2 | 0}`);
}
const cameraOnTop = () => /topResumedActivity.*camera/i.test(shell('dumpsys activity activities'));
// A button of the page's kind that asks the phone's camera for a photo.
async function askForPhoto(capture) {
  await page.run(`(() => { document.getElementById('test-shot')?.remove(); const i = Object.assign(document.createElement('input'), { id: 'test-shot', type: 'file', accept: 'image/*' }); if (${capture}) i.setAttribute('capture', 'environment'); i.style = 'position:fixed;top:40%;left:10%;z-index:99999;font-size:24px;background:red'; document.body.append(i); window.shot = null; i.onchange = async () => { const { shrink } = await import('/photos.js'); const file = i.files[0]; try { const small = await shrink(file); window.shot = { from: file.size, to: small.size, exif: new TextDecoder('latin1').decode(await small.arrayBuffer()).includes('Exif') }; } catch (error) { window.shot = { error: String(error), size: file?.size }; } }; i.oncancel = () => { window.shot = 'none'; }; })()`);
  await page.tap('#test-shot');
}
// A button of the page's kind that asks for music.
async function askForMusic(accept) {
  await page.run(`(() => { document.getElementById('test-shot')?.remove(); const i = Object.assign(document.createElement('input'), { id: 'test-shot', type: 'file', multiple: true, accept: ${JSON.stringify(accept)} }); i.style = 'position:fixed;top:40%;left:10%;z-index:99999;font-size:24px;background:red'; document.body.append(i); window.songs = null; i.onchange = async () => { const all = await Promise.all([...i.files].map(async file => [file.name, await file.text()])); window.songs = all.sort((a, b) => a[0] < b[0] ? -1 : 1); }; i.oncancel = () => { window.songs = 'none'; }; })()`);
  await page.tap('#test-shot');
}
// Taps, or holds, what another app shows under exactly this name.
async function touch(name, time = 60) {
  const spot = await until(name, () => {
    shell('uiautomator dump /sdcard/ui.xml');
    const node = shell('cat /sdcard/ui.xml').split('<node').find(text => new RegExp('(?:text|content-desc)="(?:' + name + ')"', 'i').test(text));
    return node && /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node);
  }, 20_000);
  const at = `${(+spot[1] + +spot[3]) / 2 | 0} ${(+spot[2] + +spot[4]) / 2 | 0}`;
  shell(`input swipe ${at} ${at} ${time}`);
  await sleep(1200);
}
async function openCamera() {
  await askForPhoto(true);
  await until('the camera', cameraOnTop, 20_000);
}

const app = copyApp();
// The emulator has no graphics chip and dies drawing the 3D room, so the room
// shows its stored pictures here. The 3D room needs a real phone.
const index = join(app.dir, 'public/index.html');
writeFileSync(index, readFileSync(index, 'utf8').replace('<script type="module"', "<script>window.roomForce = 'pictures'; window.keepControls = true;</script>\n  $&"));
const server = await startServer({ dir: app.dir, port: 3000, env: { DATABASE_URL: process.env.TEST_DATABASE_URL } });
let page;
try {
  // Root only to move the clock: nobody waits 25 minutes here.
  adb('root');
  await sleep(2000);
  adb('wait-for-device');
  shell('settings put global auto_time 0');
  for (const link of ['https://photos.app.goo.gl/abc', 'https://photos.google.com/share/abc', 'https://drive.google.com/drive/folders/x']) {
    console.log(link, 'opens in', shell(`cmd package resolve-activity --brief -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d ${link}`).trim().split('\n').pop(), '| offered by', shell(`cmd package query-activities --brief -a android.intent.action.VIEW -c android.intent.category.BROWSABLE -d ${link}`).trim().replace(/\s+/g, ' '));
  }
  prepare();
  adb('install', '-r', first);
  shell('pm grant app.nearo android.permission.POST_NOTIFICATIONS');
  shell('am start -W -n app.nearo/.MainActivity');
  page = await connectAt(`location.pathname === '/pair' && !document.getElementById('pair-view').hidden`);
  await sleep(1500);
  await measureTop(page);
  shot('1-code');
  say('starts without any browser on the phone, at the 8-digit code');

  // The emulator has no Google services running and no account, so all it can show is that nothing breaks.
  await part('without Google services, scanning and Google say that it did not work', async () => {
  for (const wish of ['scan', 'google test-client.apps.googleusercontent.com nonce']) {
    await page.run(`window.answer = ''; nearoSignIn.onmessage = event => { answer = event.data; }; nearoSignIn.postMessage(${JSON.stringify(wish)})`);
    const answer = await until('an answer to ' + wish, () => page.run('answer'), 30_000);
    console.log(wish.split(' ')[0], '->', answer);
    assert.match(answer, /^(failed|none)$/);
  }
  assert.equal(await page.run(`document.getElementById('signin-scan').hidden`), false);
  if (!onTop()) { shell('input keyevent 4'); await sleep(1000); }
  });

  // A browser's account with one room, then its code typed into the app.
  const path = roomPath();
  const made = await fetch(server.url + '/api/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ self: 'a'.repeat(32), rooms: [{ code: path.slice(3), id: 'b'.repeat(32), name: 'Test', last: Date.now() }] }) });
  const { token } = await made.json();
  assert.ok(token, 'an account: ' + made.status);
  const { code } = await (await fetch(server.url + '/api/pair', { method: 'POST', headers: { Authorization: 'Bearer ' + token } })).json();
  await page.tap('#pair-input');
  shell('input text ' + code);
  await until('the typed code', () => page.run(`document.getElementById('pair-input').value.replace(/\\D/g, '').length === 8`), 10_000);
  shot('1-typing');
  await page.tap('#pair-submit');
  await until('the account\'s home', () => page.run(`location.pathname.startsWith('/r/') && !document.getElementById('room-view').hidden && !!localStorage.getItem('body-doubling:token')`));
  say('linking with the code works');

  await page.run(`location.href = ${JSON.stringify(path)}`);
  await until('the room', () => page.run(`location.pathname === ${JSON.stringify(path)} && !document.getElementById('room-view').hidden && document.getElementById('seat0-status').textContent !== ''`));
  await sleep(6000);
  shot('2-room');
  say('the room opens');

  await part('links outside Nearo, target=_blank too, never load in it', async () => {
  for (const href of ['https://example.com/', 'https://drive.google.com/drive/folders/x', 'obsidian://open?vault=x']) {
    await page.run(`(() => { document.getElementById('test-link')?.remove(); const a = Object.assign(document.createElement('a'), { id: 'test-link', href: ${JSON.stringify(href)}, target: '_blank', rel: 'noopener noreferrer', textContent: 'link' }); a.style = 'position:fixed;top:40%;left:40%;z-index:99999;padding:20px;background:red'; document.body.append(a); })()`);
    await page.tap('#test-link');
    await sleep(1500);
    assert.equal(await page.run('location.pathname'), path, href);
    assert.ok(onTop(), 'Nearo stays on screen after ' + href);
    if (href.includes('drive')) shot('3-no-app');
  }
  await page.run(`document.getElementById('test-link').remove()`);
  });

  await part('paste works', async () => {
  // Outside the room's stage, so its own tap handling stays out of this.
  await page.run(`(() => { const i = Object.assign(document.createElement('input'), { id: 'test-paste' }); i.style = 'position:fixed;top:40%;left:10%;z-index:99999;font-size:20px'; document.body.append(i); })()`);
  await page.tap('#test-paste');
  shell('input text nearo-paste');
  await until('typing in the field', () => page.run(`document.getElementById('test-paste').value === 'nearo-paste'`), 8000);
  shell('input keycombination 113 29'); // select all
  shell('input keycombination 113 31'); // copy
  await sleep(500);
  await page.run(`document.getElementById('test-paste').value = ''`);
  shell('input keycombination 113 50'); // paste
  try { await until('the pasted text', () => page.run(`document.getElementById('test-paste').value === 'nearo-paste'`), 8000); }
  catch (error) { console.log('field:', await page.run(`JSON.stringify([document.activeElement.id, document.hasFocus(), document.getElementById('test-paste').value])`)); throw error; }
  finally { await page.run(`document.getElementById('test-paste').remove()`); }
  shell('input keyevent 111'); // puts the keyboard away
  await sleep(700);
  });
  await page.run(`localStorage.setItem('nearo:album', 'kept')`);

  await part('the phone\'s camera gives the page a photo', async () => {
  const camera = shell('cmd package resolve-activity --brief -a android.media.action.IMAGE_CAPTURE').trim().split('\n').pop();
  console.log('camera:', camera);
  for (const permission of ['CAMERA', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'RECORD_AUDIO']) { try { shell(`pm grant ${camera.split('/')[0]} android.permission.${permission}`); } catch {} }
  // Refused, there is still the gallery. Asked again and allowed, the camera opens.
  await askForPhoto(false);
  await touch('Don.t allow');
  await until('the gallery', () => !onTop() && !cameraOnTop(), 20_000);
  await sleep(2500); // while it still opens, going back twice would leave Nearo too
  shell('input keyevent 4');
  await until('Nearo again', onTop, 15_000);
  await until('the page to hear there is none', () => page.run(`window.shot === 'none'`), 10_000);
  await askForPhoto(true);
  await touch('While using the app');
  await until('the camera', cameraOnTop, 20_000);
  await sleep(4000);
  shot('3-camera');
  shell('input keyevent 4'); // back without a photo
  await until('Nearo again', onTop, 10_000);
  await until('the page to hear there is none', () => page.run(`window.shot === 'none'`), 10_000);
  await sleep(1500); // until the camera is quite gone, a tap goes nowhere
  await openCamera();
  await sleep(4000);
  await press('shutter');
  await sleep(3000);
  shot('3-taken');
  await press('done|ok');
  const photo = await until('the photo in the page', () => page.run('window.shot'), 30_000);
  console.log('photo:', photo);
  assert.ok(photo.to > 0 && !photo.exif, JSON.stringify(photo));
  });

  await part('a photo is saved among the phone\'s own', async () => {
    const photo = `(() => { const paper = document.createElement('canvas'); paper.width = 1600; paper.height = 1200; paper.getContext('2d').fillRect(9, 9, 900, 900); return paper.toDataURL('image/jpeg', .9).split(',')[1]; })()`;
    await page.run(`nearoSave.postMessage(JSON.stringify({ name: 'nearo-2026-12-25-10-30.jpg', photo: ${photo} }))`);
    const kept = () => shell('content query --uri content://media/external/images/media --projection _display_name:relative_path:is_pending:width');
    await until('the photo', () => /nearo-2026-12-25-10-30\.jpg, relative_path=Pictures\/Nearo\/, is_pending=0, width=1600/.test(kept()), 15_000).catch(error => { console.log(kept()); throw error; });
    shot('3-saved');
    await page.run(`nearoSave.postMessage(JSON.stringify({ name: 'no-photo.jpg', photo: btoa('hello there') }))`);
    await sleep(3000);
    assert.doesNotMatch(kept(), /no-photo/);
  });
  await part('the gallery opens too', async () => {
  await askForPhoto(false);
  await until('the choice of camera or gallery', () => !onTop(), 20_000);
  await sleep(2500);
  shot('3-gallery');
  shell('input keyevent 4');
  await until('Nearo again', onTop, 10_000);
  await until('the page to hear there is none', () => page.run(`window.shot === 'none'`), 10_000);
  });

  // Three songs, one of them in a folder of its own, and a file that is none.
  const music = { 'One song.mp3': 'one', 'Two song.ogg': 'two!', 'notes.txt': 'no music', 'Deeper/Three song.flac': 'three' };
  for (const [name, text] of Object.entries(music)) {
    const file = join(output, 'song');
    writeFileSync(file, text);
    adb('push', file, '/sdcard/Music/' + name);
  }
  shell('content call --uri content://media --method scan_volume --arg external_primary');
  await part('the page gets all the music in a chosen folder', async () => {
  await askForMusic('audio/*,.nearo-folder');
  await until('the picker', () => !onTop(), 20_000);
  await sleep(2500);
  shot('3-folder');
  await touch('Music');
  await touch('Use this folder');
  await touch('Allow');
  const songs = await until('the songs in the page', () => page.run('window.songs'), 20_000);
  assert.deepEqual(songs, [['One song.mp3', 'one'], ['Three song.flac', 'three'], ['Two song.ogg', 'two!']]);
  });
  await part('and the music files that were chosen', async () => {
  if (!onTop()) { shell('input keyevent 4'); await sleep(1000); }
  await askForMusic('audio/*');
  await until('the picker', () => !onTop(), 20_000);
  await sleep(2500);
  shot('3-files');
  // It opens where the last choice was, in Music.
  await touch('One song.mp3', 900); // held: chooses it, and lets more be chosen
  await touch('Two song.ogg');
  shot('3-files-chosen');
  await touch('Select|Open');
  const songs = await until('the songs in the page', () => page.run('window.songs'), 20_000);
  assert.deepEqual(songs, [['One song.mp3', 'one'], ['Two song.ogg', 'two!']]);
  await askForMusic('audio/*');
  await until('the picker', () => !onTop(), 20_000);
  await sleep(1500);
  await until('Nearo again', () => onTop() || void shell('input keyevent 4'), 15_000); // back out of each folder first
  await until('the page to hear there is none', () => page.run(`window.songs === 'none'`), 10_000);
  });
  if (!onTop()) { shell('input keyevent 4'); await sleep(1000); }
  await part('the page pauses and resumes another music app', async () => {
  adb('install', '-r', player);
  shell('am start-foreground-service -n test.player/.Player');
  const heard = () => (shell('logcat -d -s Player').match(/Player\s*: (\w+)/g) ?? []).map(line => line.split(': ')[1]).join(' ');
  await until('the music', () => heard() === 'playing', 10_000);
  await page.run(`window.music = []; window.own = nearoMusic.onmessage; nearoMusic.onmessage = event => music.push(event.data); nearoMusic.postMessage('ask')`);
  const said = () => page.run(`music.join(' ')`);
  await until('the page to hear of it', async () => await said() === 'playing', 10_000);
  await page.run(`nearoMusic.postMessage('pause')`);
  await until('quiet', async () => heard() === 'playing pause' && await said() === 'playing quiet', 10_000);
  await page.run(`nearoMusic.postMessage('play')`);
  await until('music again', async () => heard() === 'playing pause play' && await said() === 'playing quiet playing', 10_000);
  await page.run(`nearoMusic.postMessage('next')`);
  await until('the next song', () => heard() === 'playing pause play next', 10_000);
  assert.ok(onTop());
  });
  await part('and for a planned rest, with the screen off', async () => {
  // Two rests; in the second the music is already off, so it stays off.
  const heard = () => (shell('logcat -d -s Player').match(/Player\s*: (\w+)/g) ?? []).map(line => line.split(': ')[1]).join(' ');
  shell('logcat -c');
  await page.run(`nearoMusic.postMessage('rests ' + JSON.stringify([[Date.now() + 5000, Date.now() + 13000], [Date.now() + 25000, Date.now() + 30000]]))`);
  shell('input keyevent 223');
  await until('the pause', () => heard() === 'pause', 15_000);
  await until('the music after it', () => heard() === 'pause play', 20_000);
  shell('cmd media_session dispatch pause');
  await until('the second rest', () => (shell('logcat -d -s Nearo').match(/Rest over/g) ?? []).length === 2, 40_000);
  await sleep(2000);
  assert.equal(heard(), 'pause play pause');
  });
  console.log(shell('logcat -d -s Nearo Player'));
  shell('input keyevent 224');
  shell('wm dismiss-keyguard');
  await sleep(1500);
  shell('am force-stop test.player');
  await part('its own music goes on behind other apps and with the screen off, and the phone\'s buttons reach it', async () => {
  const plays = () => new RegExp(`AudioPlaybackConfiguration.*u/pid:${uid}/.*state:started`).test(shell('dumpsys audio'));
  const uid = /uid:(\d+)/.exec(shell('pm list packages -U app.nearo'))[1];
  await page.run(`nearoMusic.onmessage = window.own; document.querySelector('[data-part=music] [data-do=pause]').click()`); // the page listens again
  await until('music', plays, 20_000);
  shell('input keyevent 3');
  await sleep(20_000); // Android freezes other apps after ten
  assert.ok(plays(), 'behind another app');
  assert.match(shell('dumpsys activity services app.nearo'), /ServiceRecord.*Playing[^]*isForeground=true/);
  shell('cmd statusbar expand-notifications');
  await sleep(1500);
  shot('3-playing');
  shell('cmd statusbar collapse');
  shell('input keyevent 223');
  await sleep(15_000);
  assert.ok(plays(), 'with the screen off');
  shell('cmd media_session dispatch pause');
  await until('quiet', () => !plays(), 20_000);
  shell('cmd media_session dispatch play');
  await until('music again', plays, 20_000);
  shell('cmd media_session dispatch pause');
  shell('input keyevent 224');
  shell('wm dismiss-keyguard');
  await sleep(1000);
  shell('am start -n app.nearo/.MainActivity');
  await until('Nearo again', onTop, 10_000);
  await sleep(1000);
  });
  // The emulator's old web view may have none; the phone's is newer.
  console.log('passkeys:', await page.run(`typeof PublicKeyCredential`), 'in', /Current WebView package.*/.exec(shell('dumpsys webviewupdate'))?.[0]);

  await part('Android closing Nearo behind the camera does no harm', async () => {
  await openCamera();
  await sleep(5000); // Android keeps the place of an app only once it is off screen
  page.close();
  shell('kill -9 ' + shell('pidof app.nearo').trim());
  await sleep(1500);
  shell('input keyevent 4');
  await until('Nearo again', onTop, 20_000);
  page = await connect();
  await until('the room again', () => page.run(`location.pathname === ${JSON.stringify(path)} && !document.getElementById('room-view').hidden && document.getElementById('seat0-status').textContent !== ''`));
  });
  if (!onTop()) { // so that the parts after a failure still say something
    shell('am start -n app.nearo/.MainActivity');
    page = await connect();
    await page.run(`location.href = ${JSON.stringify(path)}`);
    await sleep(8000);
  }

  try {
  await part('a locked, sleeping phone still tells that the timer ended', async () => {
  const focusing = () => page.run(`JSON.parse(localStorage.getItem('body-doubling:' + location.pathname)).end > Date.now()`);
  await page.tap('#start'); // the first tap may only bring the buttons back
  if (!await page.run(`!document.getElementById('focus-panel').hidden`)) await page.tap('#start');
  await sleep(700); // the panel slides up
  await page.tap('[data-focus=go]'); // 25/5, as nothing else was chosen
  await until('focus', focusing, 10_000);
  await sleep(1500);
  console.log('screen kept on while focusing:', /KEEP_SCREEN_ON/.test(shell('dumpsys window windows')));
  // With the bell switched off nothing is set, and with it on again there is.
  const alarm = () => /Alarm\{[^}]* app\.nearo\}/.test(shell('dumpsys alarm'));
  const bell = () => page.run(`document.querySelector('[data-running=ring]').click(); JSON.parse(localStorage.getItem('body-doubling:' + location.pathname)).mute`);
  assert.equal(await bell(), true);
  shell('logcat -c');
  shell('input keyevent 223'); // screen off
  await until('the app to know', () => /Timer ends at -1/.test(shell('logcat -d -s Nearo')), 10_000);
  await sleep(2000);
  assert.equal(alarm(), false, 'a focus without a bell');
  shell('input keyevent 224');
  shell('wm dismiss-keyguard');
  await until('Nearo again', onTop, 10_000);
  await sleep(1000);
  assert.equal(await bell(), false);
  shell('input keyevent 223');
  await until('the alarm to be set', alarm, 10_000);
  console.log('next alarm:', shell('dumpsys alarm | grep -A4 "Next alarm clock"').trim());
  shell('dumpsys deviceidle force-idle');
  shell('cmd alarm set-time ' + (Date.now() + 24.9 * 60_000)); // almost the end of the 25 minutes
  await until('the notification', () => /NotificationRecord.*app\.nearo/.test(shell('dumpsys notification --noredact')), 40_000);
  shell('dumpsys deviceidle unforce');
  shell('input keyevent 224');
  await sleep(1500);
  shot('4-locked');
  shell('wm dismiss-keyguard');
  await sleep(1500);
  shell('am start -n app.nearo/.MainActivity');
  await until('the notification to go away', () => !/NotificationRecord.*app\.nearo/.test(shell('dumpsys notification --noredact')), 10_000);
  });
  } finally {
    shell('dumpsys deviceidle unforce');
    shell('cmd alarm set-time ' + (Date.now() + 40 * 60_000)); // stays there: the focus and its break are over
    shell('input keyevent 224');
    shell('wm dismiss-keyguard');
  }

  // The site changes: the open app shows it by itself. The app has a new version: it installs itself.
  page.close();
  await server.stop();
  mkdirSync(join(app.dir, 'public/app'), { recursive: true });
  copyFileSync(second, join(app.dir, 'public/app/nearo.apk'));
  writeFileSync(join(app.dir, 'public/app/version.json'), JSON.stringify({ versionCode: Number(newer) }));
  const next = await startServer({ dir: app.dir, port: 3000, env: { DATABASE_URL: process.env.TEST_DATABASE_URL } });
  server.stop = next.stop;
  const { version } = await (await fetch(next.url + '/api/version')).json();
  page = await connect();
  await until('the new site', () => page.run(`document.querySelector('meta[name=nearo-version]').content === ${JSON.stringify(version)}`), 120_000);
  say('a changed site shows without reinstalling');
  console.log('timer now:', await page.run(`localStorage.getItem('body-doubling:' + location.pathname) + ' at ' + Date.now()`));
  page.close();
  shell('am force-stop app.nearo');
  shell('am start -W -n app.nearo/.MainActivity');
  await sleep(8000);
  console.log('downloaded:', shell('run-as app.nearo ls -l cache').trim());
  assert.equal(appVersion(), built, 'nothing is installed while Nearo is on screen');
  // The first time, Android wants to know whether Nearo may install apps. Xiaomi's phones always refuse a
  // quiet update. Either way Nearo then shows a button.
  shell('input keyevent 3'); // home
  await until('Android to refuse', () => /Update: -1/.test(shell('logcat -d -s Nearo')), 20_000);
  assert.equal(appVersion(), built);
  shell('am force-stop app.nearo'); // the phone may close it meanwhile
  shell('am start -n app.nearo/.MainActivity');
  await sleep(8000);
  shot('5-button');
  shell('appops set app.nearo REQUEST_INSTALL_PACKAGES allow');
  await touch('Update Nearo');
  await until('the installer', () => /topResumedActivity.*packageinstaller/i.test(shell('dumpsys activity activities')), 15_000);
  await sleep(1500);
  shot('5-question');
  await touch('Update');
  await until('the new version', () => appVersion() === newer, 60_000);
  say('a refused update waits behind a button, and installs with a tap');
  await touch('Done'); // otherwise the installer's "App installed" may stand in the way of Nearo later
  adb('install', '-r', '-d', first); // back again, for the quiet way
  shell('run-as app.nearo rm -f shared_prefs/update.xml');
  // Once allowed, updates need no tap.
  shell('am force-stop app.nearo');
  shell('am start -W -n app.nearo/.MainActivity');
  await until('the download', () => /update\.apk/.test(shell('run-as app.nearo ls cache')), 20_000);
  page = await connect();
  await until('the page', () => page.run(`document.readyState === 'complete' && location.pathname.startsWith('/r/') && !document.getElementById('room-view').hidden`));
  await sleep(1500);
  await openCamera();
  await sleep(6000);
  assert.equal(appVersion(), built, 'nothing is installed while the camera is open');
  assert.match(shell('run-as app.nearo ls cache'), /update\.apk/);
  shell('input keyevent 4');
  await until('Nearo again', onTop, 10_000);
  page.close();
  shell('input keyevent 3');
  await until('the new version', () => appVersion() === newer, 40_000);
  say('after that, the app updates itself without a tap');
  await sleep(1500); // Android may still be closing the old one, and would take the new one with it
  for (let once = 0; once < 3 && !onTop(); once++) { shell('am start -W -n app.nearo/.MainActivity'); await sleep(1500); }
  page = await connect();
  await until('the page after the update', () => page.run(`document.readyState === 'complete' && location.pathname !== '/pair'`));
  assert.equal(await page.run(`localStorage.getItem('nearo:album')`), 'kept');
  assert.ok(await page.run(`!!localStorage.getItem('body-doubling:self')`));
  await sleep(4000);
  shot('6-updated');
  say('and kept its storage');
  assert.deepEqual(failures, []);
} catch (error) {
  console.log(error.stack);
  try { console.log(shell('dumpsys package installs | head -12'), shell('logcat -d -s Nearo'), shell('dumpsys activity activities | grep -iE "resumed|app.nearo" | head -20')); } catch {}
  try { shot('failed'); } catch {}
  try { console.log('page:', await page.run(`location.href + ' | ' + document.body.innerText.slice(0, 600)`)); } catch {}
  try { console.log(adb('logcat', '-d').split('\n').filter(line => /nearo|PackageInstaller|AndroidRuntime/i.test(line) && !/ziparchive|AppsFilter/.test(line)).slice(-120).join('\n')); } catch {}
  process.exitCode = 1;
} finally {
  page?.close();
  await Promise.race([server.stop(), sleep(5000)]);
  app.remove();
  process.exit();
}
