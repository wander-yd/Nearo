// Nearo's own room with the camera next to it. The camera's picture is sent from this
// page to itself, so one device does the work of both: packing its own picture and
// unpacking the other person's. Nothing leaves the device and nothing is recorded.
import { createRoom, seats } from '../public/room/room.js';

const $ = id => document.getElementById(id), video = document.querySelector('video'), scene = $('scene');
const fast = location.search.startsWith('?fast'), LONG = fast ? 12 : 300, SKIP = fast ? 4 : 90; // seconds; the start of each part is left out
const parts = [
  { name: '只有小屋' },
  { name: '小屋＋小畫面', key: 'small', width: 320, height: 240, fps: 15, kbps: 250 },
  { name: '小屋＋大畫面', key: 'large', width: 640, height: 480, fps: 24, kbps: 800 },
];
const phone = window.phone;
$('hint').textContent = phone ? '先拔掉充電線，亮度和平常一樣。測的時候不要離開這個畫面。' : '先拔掉充電線。測的時候讓這個視窗留在最前面。';

const room = createRoom(scene, { mode: 'step', near: false, saving: false, dressing: null }, { name: 'test' });
room.show({ time: 'evening', weather: 'clear', clock: 1200, light: 1, lampOn: true, seats: [{ look: seats[0].look, pose: 'sit', free: true }, { look: seats[1].look, pose: 'laptop' }] });

let link = null;
async function open({ width, height, fps, kbps }) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width, height, frameRate: fps, facingMode: 'user' } });
  const from = new RTCPeerConnection(), to = new RTCPeerConnection();
  link = { stream, from, to };
  from.onicecandidate = event => to.addIceCandidate(event.candidate).catch(() => {});
  to.onicecandidate = event => from.addIceCandidate(event.candidate).catch(() => {});
  to.ontrack = event => { video.srcObject = new MediaStream([event.track]); };
  from.addTransceiver(stream.getVideoTracks()[0], { direction: 'sendonly', sendEncodings: [{ maxBitrate: kbps * 1000, maxFramerate: fps }] });
  await from.setLocalDescription();
  await to.setRemoteDescription(from.localDescription);
  await to.setLocalDescription();
  await from.setRemoteDescription(to.localDescription);
}
function close() {
  if (!link) return;
  for (const track of link.stream.getTracks()) track.stop();
  link.from.close(); link.to.close();
  link = null;
  video.srcObject = null;
}
async function counts() {
  const found = { drawn: Number(scene.dataset.drawn || 0), at: performance.now() };
  if (!link) return found;
  for (const row of (await link.from.getStats()).values()) if (row.type === 'outbound-rtp') Object.assign(found, { sent: row.bytesSent, size: row.frameWidth + '×' + row.frameHeight, how: row.encoderImplementation });
  for (const row of (await link.to.getStats()).values()) if (row.type === 'inbound-rtp') found.shown = row.framesDecoded;
  return found;
}
const battery = navigator.getBattery?.().catch(() => null);
async function device() {
  if (phone) return JSON.parse(phone.now());
  const power = await battery;
  return power ? { level: Math.round(power.level * 100), plugged: power.charging } : {};
}
const wait = seconds => new Promise(done => setTimeout(done, seconds * 1000));
const mean = (rows, key) => { const values = rows.map(row => row[key]).filter(Number.isFinite); return values.length ? values.reduce((a, b) => a + b) / values.length : NaN; };
const left = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');

let away = false;
document.addEventListener('visibilitychange', () => { if (document.hidden) away = true; });

async function run() {
  $('card').hidden = true;
  away = false;
  const lines = [], total = parts.length * LONG;
  let plugged = false;
  try { // ask first, so nobody has to come back for the question
    (await navigator.mediaDevices.getUserMedia({ video: true })).getTracks().forEach(track => track.stop());
  } catch (error) { return finish('鏡頭打不開：' + error.name); }
  for (const [index, part] of parts.entries()) {
    document.title = 'Nearo test|' + (part.key ?? 'room');
    video.hidden = !part.key;
    video.className = part.key ?? '';
    scene.classList.toggle('low', part.key === 'large');
    if (part.key) try { await open(part); } catch (error) { return finish(part.name + '打不開：' + error.name, lines); }
    const rows = [], start = performance.now();
    let first = null;
    const before = await device();
    for (let t = 0; t < LONG; t = (performance.now() - start) / 1000) {
      $('now').textContent = `${part.name}　還有 ${left(total - index * LONG - t)}`;
      if (t >= SKIP) { first ??= await counts(); rows.push(await device()); }
      await wait(fast ? 1 : 5);
    }
    const last = await counts(), after = await device(), seconds = (last.at - first.at) / 1000;
    plugged ||= before.plugged || after.plugged;
    close();
    const facts = [`小屋每秒 ${((last.drawn - first.drawn) / seconds).toFixed(1)} 張`];
    if (part.key) facts.push(`鏡頭每秒 ${((last.shown - first.shown) / seconds).toFixed(1)} 張`, last.size, `${((last.sent - first.sent) * 8 / seconds / 1000).toFixed(0)} kbps`, last.how ?? '');
    if (phone) facts.push(`電流 ${mean(rows, 'current').toFixed(0)}`, `電壓 ${mean(rows, 'volts').toFixed(2)}`, `溫度 ${before.heat}→${after.heat}°C`, `過熱等級 ${Math.max(...rows.map(row => row.warning))}`, `剩餘記憶體 ${mean(rows, 'free').toFixed(0)} MB`);
    if (after.level != null) facts.push(`電量 ${before.level}→${after.level}%`);
    lines.push(part.name + '：' + facts.filter(Boolean).join('，'));
  }
  if (plugged) lines.push('注意：有接充電線');
  if (away) lines.push('注意：中途離開過畫面');
  finish('測完了', lines);
}
function finish(title, lines = []) {
  close();
  video.hidden = true;
  const text = [title, ...lines, scene.dataset.kind === 'live' ? '3D 小屋' : '圖片小屋', navigator.userAgent].join('\n');
  document.title = 'Nearo test|done|' + lines.join(' / ') + (lines.length ? '' : title); // the laptop's script reads it from here
  document.querySelector('h1').textContent = title;
  $('hint').textContent = phone ? '按下面的按鈕，把結果傳到 Nearo 這個對話。' : '可以關掉了，結果已經存好。';
  $('out').textContent = text;
  $('out').hidden = false;
  $('go').hidden = !phone;
  $('go').textContent = '傳結果';
  $('go').onclick = () => phone.share(text);
  $('card').hidden = false;
  phone?.done(text);
}
$('go').onclick = run;
if (fast) setTimeout(run, 4000);
