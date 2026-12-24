// The page inside the desktop program. The program (main.cpp) owns the window, the
// menu and the mouse; it talks to this page in short text messages:
//   in:  "turn <angle>", "state <name>", "opacity <0 to 1>"
//   out: "size <width> <height>" in room pixels, "mask <columns> <rows> <bits>" where something is drawn,
//        "picture <look> <state> <time> <base64>" for power saving, "ready"
import { DIAGONAL, FULL, STEP, spots } from '/room/places.js';
import { presets } from '/looks.js';

const { look, saver } = desk;
const wrap = document.getElementById('room'), canvas = wrap.querySelector('canvas');
const tell = text => (window.chrome?.webview ? window.chrome.webview.postMessage(text) : (window.told ??= []).push(text));
let state = desk.state, room = null, view = null;

// Pretend statuses until this is connected to Nearo.
const me = presets.black, friend = presets.white;
const states = {
  focus: [{ look: me, pose: 'focus' }, { look: friend, pose: 'laptop' }],
  rest: [{ look: me, pose: 'rest' }, { look: friend, pose: 'phone' }],
  mixed: [{ look: me, pose: 'focus' }, { look: friend, pose: 'eat' }],
  away: [{ look: me, pose: 'focus' }, { cat: 'cat', asleep: false }],
  free: [{ look: me, pose: 'sit', free: true }, { look: friend, pose: 'sit', free: true }],
};
if (look === 'duo') states.free = [{ look: me, pose: 'rest' }, { look: friend, pose: 'phone' }];

function scene() {
  const now = new Date(), hour = now.getHours(), time = hour >= 7 && hour < 17 ? 'day' : hour >= 17 && hour < 19 ? 'evening' : 'night';
  return { time, clock: hour * 60 + Math.floor(now.getMinutes() / 5) * 5, lampOn: time !== 'day', seats: states[state] };
}

// "Only the two of you": the desk, the sofa, or both side by side.
const size = { cabin: [232, 226], floor: [232, 226], duo: [146, 136] }[look];
async function arrange() {
  let [width, height] = size;
  if (look === 'duo') {
    const both = state === 'mixed', sofa = both || state === 'rest' || state === 'free', table = both || !sofa;
    if (both) { width = 240; height = 190; }
    const at = { desk: [both ? 2.55 : 5, 5.75], sofa: [both ? 7.4 : 5, 4.6] };
    if (room || view) {
      const { pieces } = await import('/room/furniture.js');
      pieces.desk.visible = table; pieces.sofa.visible = sofa;
      pieces.desk.position.set(at.desk[0] - 5, 0, at.desk[1] - 9.25);
      pieces.sofa.position.set(at.sofa[0] - 6.2, 0, at.sofa[1] - 1.28);
    }
    for (const [name, x] of [['deskLeft', -1.05], ['deskRight', 1.05], ['deskCat', 1.05]]) spots[name].at = [at.desk[0] + x, spots[name].at[1], at.desk[1] - 1.35];
    for (const [name, x] of [['sofaLeft', -1.05], ['sofaRight', 1.05]]) spots[name].at = [at.sofa[0] + x, 0, at.sofa[1]];
  }
  Object.assign(FULL, { width, height });
  tell(`size ${width} ${height}`);
}

// Where the program should catch the mouse; everywhere else it goes through to what is behind.
const small = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
let lastMask = '';
function mask() {
  if (!canvas.width || document.hidden) return;
  const w = 48, h = 48, box = canvas.getBoundingClientRect(), W = innerWidth, H = innerHeight;
  small.canvas.width = w; small.canvas.height = h;
  small.drawImage(canvas, box.left / W * w, box.top / H * h, box.width / W * w, box.height / H * h);
  const data = small.getImageData(0, 0, w, h).data;
  let bits = '';
  for (let i = 3; i < data.length; i += 4) bits += data[i] > 40 ? 1 : 0;
  if (bits !== lastMask) tell(`mask ${w} ${h} ${lastMask = bits}`);
}
let maskTimer = 0;
const maskSoon = () => { clearTimeout(maskTimer); maskTimer = setTimeout(mask, 250); };

// ---- power saving: draws the room once from all 40 sides and hands the sheet to the program,
// which keeps it and then closes this page.
async function drawAllSides() {
  const s = scene(), ANGLES = 40, ACROSS = 8;
  view = await import('/room/view.js');
  await arrange();
  if (!view.start()) throw new Error('no 3D: ' + view.report);
  const { width: w, height: h } = FULL, all = document.createElement('canvas'), ink = all.getContext('2d');
  all.width = w * ACROSS; all.height = h * ANGLES / ACROSS;
  view.setLight(s.time, s.lampOn); view.setClock(s.clock);
  s.seats.forEach((who, i) => { view.seat(i, who); view.showOutdoor(i, look !== 'duo'); });
  view.showPot(false);
  view.breathe(0);
  for (let n = 0; n < ANGLES; n++) {
    view.draw({ angle: DIAGONAL + n * STEP, near: false, width: w, height: h });
    ink.drawImage(view.canvas, n % ACROSS * w, Math.floor(n / ACROSS) * h);
  }
  tell(`picture ${look} ${state} ${s.time} ${all.toDataURL('image/png').split(',')[1]}`);
}

// ---- messages from the program
async function hear(text) {
  if (!room) return;
  const [what, value] = text.split(' ');
  if (what === 'opacity') document.documentElement.style.opacity = value;
  if (what === 'turn') {
    room.turn(Number(value));
    maskSoon();
  }
  if (what === 'state' && states[value]) {
    state = value;
    await arrange();
    room.show(scene());
    if (state === 'free' && look !== 'duo') setTimeout(() => room.visit(0, 'sip'), 6000);
    maskSoon();
  }
}
window.hear = hear;
window.chrome?.webview?.addEventListener('message', event => hear(event.data));

if (saver) {
  await drawAllSides();
} else {
  const { createRoom } = await import('/room/room.js');
  room = createRoom(wrap, { mode: 'step', near: false, saving: false, dressing: null }, { name: 'desk' });
  await arrange();
  room.show(scene());
  setInterval(() => room.show(scene()), 60000);
  addEventListener('resize', maskSoon);
  setInterval(mask, 5000);
  setTimeout(mask, 1500);
  maskSoon();
}
tell('ready');
