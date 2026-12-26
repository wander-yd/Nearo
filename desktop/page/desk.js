// The page inside the desktop program. The program owns the window, the menu, the mouse
// and the connection to Nearo; it talks to this page in short text messages:
//   in:  "turn <angle>", "scene <json>", "react <seat> <wave|heart|drink|surprised>", "opacity <0 to 1>",
//        "tilt <20, 35 or 50>", "tiles <a look as json, or the seat of someone without one>"
//   out: "size <width> <height>" in room pixels, "mask <columns> <rows> <bits>" where something is drawn,
//        "heads <x> <y> <x> <y>" just above both heads in room pixels, "picture <key> <base64>" for power saving
//        (a PNG with the heads of all its sides written behind it), "ready",
//        "tiles <names> <base64>": someone doing each thing, for the panel, as one strip of square pictures
// A scene: { time, lampOn, decor, seats: [{ look, state, kind, emoji } (see poseOf in status.js) or { pet: true, mine, asleep, plans }] }. A look, and
// mine (your animal, as pets.js keeps it), is null until someone picks one. weather may be missing.
import { camera, DIAGONAL, FULL, overHead, project, seats as usual, spotFor, spots, STEP, TILE, tiles } from '/room/places.js';
import { cleanLook } from '/looks.js';
import { cleanPet, styleOf } from '/pets.js';
import { cleanDecor } from '/decor.js';
import { poseOf } from '/status.js';
import { onFeet } from '/room/people.js';

const { look, saver, key } = desk, duo = look === 'duo';
const wrap = document.getElementById('room'), canvas = wrap.querySelector('canvas');
const tell = text => (window.chrome?.webview ? window.chrome.webview.postMessage(text) : (window.told ??= []).push(text));
let asked = desk.scene, room = null, view = null;

function scene() {
  const now = new Date(), { time, weather, lampOn, decor, seats } = JSON.parse(asked);
  const looks = seats.map((who, i) => cleanLook(who.look) ?? usual[i].look);
  const animal = (who, i) => { // as the site picks it
    const pet = cleanPet(who.mine) ?? { animal: looks[1 - i].hair === 'long' ? 'capybara' : 'cat', styles: {} };
    return { cat: pet.animal, style: styleOf(pet), asleep: who.asleep, plans: who.plans };
  };
  const person = (who, i) => {
    const does = poseOf(who.state, who, who);
    if (saver) does.free = false; // only one picture
    if (duo) Object.assign(does, { free: false, pose: does.pose === 'cook' ? 'eat' : onFeet(does.pose) && !['read', 'bath'].includes(does.pose) ? 'sit' : does.pose }); // no floor, no fire, no door
    return { ...does, look: looks[i] };
  };
  return {
    time, lampOn, decor: cleanDecor(decor), weather: ['rain', 'snow'].includes(weather) ? weather : 'clear', clock: now.getHours() * 60 + Math.floor(now.getMinutes() / 5) * 5,
    seats: seats.map((who, i) => who.pet
      ? animal(who, i)
      : person(who, i)),
  };
}

// "Only the two of you" share one thing to sit at, so that they stay small: the desk when everyone works there, else the sofa.
// Whoever takes a bath has a tub of their own, and the other one an armchair beside it.
const works = who => ['focus', 'laptop', 'code', 'nap'].includes(who?.pose);
const bathes = who => who?.pose === 'bath';
let table = false, tubs = false;
desk.spot = (index, who) => tubs ? (bathes(who) ? null : 'chair') : who?.cat ? (table ? 'deskCat' : index ? 'sofaRight' : 'sofaLeft') : table ? null : index ? 'sofaRight' : 'sofaLeft';
const size = { cabin: [232, 226], floor: [232, 226], duo: [146, 136] }[look];
async function arrange(seats) {
  let [width, height] = size;
  if (!duo && desk.tilt === 50) height = 262; // the walls reach further up and down
  if (duo) {
    tubs = seats.some(bathes);
    table = !tubs && seats.every(who => who.cat || works(who)) && seats.some(works); // an animal keeps close
    const at = { desk: [5, 5.75], sofa: [5, 4.6], chair: [bathes(seats[0]) ? 6.3 : 3.7, 4.6] };
    if (room || view) {
      const { pieces } = await import('/room/furniture.js');
      pieces.desk.visible = table; pieces.sofa.visible = !table && !tubs; pieces.chair.visible = tubs && !seats.every(bathes);
      pieces.desk.position.set(at.desk[0] - 5, 0, at.desk[1] - 9.25);
      pieces.sofa.position.set(at.sofa[0] - 6.2, 0, at.sofa[1] - 1.28);
      pieces.chair.rotation.y = -Math.PI / 2; // it faces the fire in the cabin
      pieces.chair.position.set(at.chair[0] + 6.07, 0, at.chair[1] - 1.42);
    }
    Object.assign(spots.chair, { at: [at.chair[0], 0, at.chair[1]], turn: 0 });
    for (const [name, x] of [['fitLeft', -1.3], ['fitRight', 1.3]]) Object.assign(spots[name], { at: [5 + x, 0, 5], turn: 0 }); // where a bath is taken
    for (const [name, x] of [['deskLeft', -1.05], ['deskRight', 1.05], ['deskCat', seats[0].cat ? -1.05 : 1.05]]) spots[name].at = [at.desk[0] + x, spots[name].at[1], at.desk[1] - 1.35];
    for (const [name, x] of [['sofaLeft', -1.05], ['sofaRight', 1.05]]) spots[name].at = [at.sofa[0] + x, 0, at.sofa[1]];
  }
  if (FULL.width === width && FULL.height === height && told) return;
  told = true;
  Object.assign(FULL, { width, height });
  tell(`size ${width} ${height}`);
}
let told = false;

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
// Where the bubble goes. The room moves two empty elements along with the heads.
let lastHeads = '';
function tellHeads() {
  if (document.hidden) return;
  const at = [0, 1].flatMap(i => {
    const box = document.getElementById(`seat${i}-scene`).getBoundingClientRect();
    return [box.left / innerWidth * FULL.width, box.top / innerHeight * FULL.height];
  }).map(Math.round).join(' ');
  if (at !== lastHeads) tell('heads ' + (lastHeads = at));
}

let maskTimer = 0;
const maskSoon = () => { clearTimeout(maskTimer); maskTimer = setTimeout(mask, 250); };

// ---- power saving: draws the room once from all 40 sides and hands the sheet to the program,
// which keeps it and then closes this page.
async function drawAllSides() {
  const s = scene(), ANGLES = 40, ACROSS = 8;
  view = await import('/room/view.js');
  await arrange(s.seats);
  if (!view.start()) throw new Error('no 3D: ' + view.report);
  const { width: w, height: h } = FULL, all = document.createElement('canvas'), ink = all.getContext('2d');
  all.width = w * ACROSS; all.height = h * ANGLES / ACROSS;
  view.setLight(s.time, s.lampOn); view.setWeather(s.weather); view.setClock(s.clock); view.showDecor(s.decor);
  s.seats.forEach((who, i) => { view.seat(i, who.pose === 'read' ? { ...who, stands: false } : who); view.showOutdoor(i, !duo && who.plans !== 'out' && who.pose !== 'out'); });
  view.showPot(!duo && s.seats.some(who => who.pose === 'cook'));
  view.breathe(0);
  const heads = [];
  for (let n = 0; n < ANGLES; n++) {
    view.draw({ angle: DIAGONAL + n * STEP, near: false, width: w, height: h });
    ink.drawImage(view.canvas, n % ACROSS * w, Math.floor(n / ACROSS) * h);
    const from = camera(DIAGONAL + n * STEP);
    s.seats.forEach((who, i) => { const [x, y] = project(from, overHead(spots[spotFor(i, who)], who)); heads.push(Math.round(w / 2 + x), Math.round(h / 2 - y)); });
  }
  tell(`picture ${key} ${btoa(atob(all.toDataURL('image/png').split(',')[1]) + 'heads ' + heads.join(' '))}`);
}

// ---- the small pictures on the panel. They need the whole cabin with everything in its place, so this page
// opens itself once more, unseen, and that one draws them.
async function drawTiles() {
  const asked = JSON.parse(desk.tiles), worn = cleanLook(asked) ?? usual[asked === 1 ? 1 : 0].look, names = Object.keys(tiles);
  view = await import('/room/view.js');
  if (!view.start()) throw new Error('no 3D: ' + view.report);
  const strip = document.createElement('canvas'), ink = strip.getContext('2d');
  strip.width = TILE.width * names.length; strip.height = TILE.height;
  ink.imageSmoothingEnabled = false;
  names.forEach((name, i) => ink.drawImage(view.tile(worn, name), i * TILE.width, 0, TILE.width, TILE.height));
  const text = `tiles ${names} ${strip.toDataURL('image/png').split(',')[1]}`;
  if (parent === window) tell(text); else parent.postMessage(text, location.origin);
}
function askTiles(worn) {
  const other = document.createElement('iframe');
  other.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
  other.src = '/index.html?look=cabin&tiles=' + encodeURIComponent(worn);
  const done = event => {
    if (event && event.source !== other.contentWindow) return;
    if (event) tell(event.data);
    removeEventListener('message', done);
    clearTimeout(late);
    other.remove();
  }, late = setTimeout(done, 60000);
  addEventListener('message', done);
  document.body.append(other);
}

// ---- messages from the program
async function hear(text) {
  if (!room) return;
  const [what, value, kind] = text.split(' ');
  if (what === 'opacity') document.documentElement.style.opacity = value;
  if (what === 'turn') room.turn(Number(value));
  if (what === 'tilt') {
    desk.tilt = { 20: 20, 50: 50 }[value];
    await arrange(scene().seats);
    room.turn(0);
  }
  if (what === 'react') { if (kind === 'drink') room.drink(Number(value)); else room.react(Number(value), kind); }
  if (what === 'tiles') return askTiles(text.slice(6));
  if (what === 'scene') {
    asked = text.slice(6);
    const next = scene();
    await arrange(next.seats);
    room.show(next);
  }
  maskSoon();
}
window.hear = hear;
window.chrome?.webview?.addEventListener('message', event => hear(event.data));

if (desk.tiles) {
  await drawTiles();
} else if (saver) {
  await drawAllSides();
} else {
  const { createRoom } = await import('/room/room.js');
  room = createRoom(wrap, { mode: 'step', near: false, dressing: null }, { name: 'desk' });
  const first = scene();
  await arrange(first.seats);
  room.show(first);
  setInterval(() => room.show(scene()), 60000);
  addEventListener('resize', maskSoon);
  setInterval(mask, 5000);
  setInterval(tellHeads, 400);
  setTimeout(mask, 1500);
  maskSoon();
}
if (!desk.tiles) tell('ready');
