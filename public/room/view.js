// Draws the live 3D room as pixels: people, camera, light and faces. room.js decides when.
import { T, scene, material, group, discard, giveBack } from './shapes.js';
import { flicker, front, furnish, light, outdoor, plant, pot, radioModels } from './furniture.js';
import { person, onFeet } from './people.js';
import { animals } from './animals.js';
export { setClock } from './clock.js';
import { Pixels, patch, FACE } from './pixels.js';
import { Before, boxOf, parts } from './dirty.js';
import { atDesk, camera, facing as faceOf, overHead, seats, spotFor, spots, tiles, CAT, FULL, SHEET, TAU, TILE } from './places.js';

// Drawn on a canvas off the page and copied to the ordinary one people see, so
// showing it never depends on how a phone combines 3D canvases with the page.
export const canvas = document.createElement('canvas');
const renderer = new T.WebGLRenderer({ canvas, antialias: false, alpha: true });
renderer.outputColorSpace = T.LinearSRGBColorSpace;
renderer.setPixelRatio(1);
renderer.setClearColor(0, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
let shaderError = '';
renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
  shaderError = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment)].filter(Boolean).join(' ').slice(0, 200) || 'link';
};
const walls = { value: new T.Vector4(1, 1, 0, 0) }, detail = { value: 4 };
const shared = { uShow: walls, uK: detail };
patch(material, shared);
const plain = { colour: material.clone(), info: material.clone() };
patch(plain.colour, shared, 1);
patch(plain.info, shared, 2);
const pixels = new Pixels(renderer);
const paint = pixels.paint.uniforms, view3 = new T.OrthographicCamera(-1, 1, 1, -1, .1, 80);

// ---- who sits where
// Someone standing right at the fire would darken half the room, so the fire's light goes past them.
const seeThrough = new T.MeshDistanceMaterial({ colorWrite: false, depthWrite: false });
const sitting = seats.map((seat, i) => ({ spot: Object.assign(group(scene), { userData: { person: true } }), at: spots[spotFor(i)].at, key: '', who: null }));

// who: { look, pose } for a person, { cat: one of the animals in animals.js, asleep, plans, style } for an animal, or null for an empty chair.
// where: { at, turn, phase, rise } while they are on their way, else their usual spot for that pose.
// blend: true to move over from the pose they are in now.
export function seat(index, who, where, blend = false) {
  const place = sitting[index], name = spotFor(index, who), key = name + JSON.stringify(who), { at, turn } = where ?? spots[name];
  place.at = at;
  place.turn = turn;
  place.phase = where?.phase;
  place.rise = where?.rise;
  place.name = where?.standing ? null : name;
  place.slow = who?.pose === 'drink'; // a drink that lasts: a sip now and then
  place.spot.rotation.y = turn;
  if (place.key === key) return false;
  const before = place.who;
  if (place.who) { discard(place.who.root); giveBack('p' + index); giveBack('c' + index); }
  place.key = key;
  place.is = who;
  place.pose = who?.pose;
  place.who = !who ? null : who.cat ? animals[who.cat](index, who.asleep, who.plans, who.style) : person(index, who.look, who.pose, { ...who, atDesk: atDesk(name) });
  if (place.who) {
    if (blend && before?.joints && place.who.joints) place.who.comeFrom(before);
    if (who.stands ?? onFeet(who.pose)) {
      place.who.root.position.set(0, 0, 0);
      place.who.root.traverse(o => { if (o.isMesh) o.customDistanceMaterial = seeThrough; });
    }
    else place.who.root.position.set(0, who.cat ? .1 : spots[name].top - .8, who.cat ? CAT : spots[name].forward);
    place.spot.add(place.who.root);
    if (place.who.hair) paint.uHair.value[index].setFromColor(new T.Color(place.who.hair));
    paint.uFringe.value[index] = place.who.fringe === false ? 0 : 1;
  }
  return true;
}

// The pot hangs over the fire while someone cooks.
export const showPot = on => { pot.visible = on; yard?.yardPot(on); };
// Someone's coat and shoes by the door.
export const showOutdoor = (index, on) => { outdoor[index].visible = on; };
// Whether they put their umbrella up when it rains or snows in the yard.
export const showUmbrella = (index, on) => { sitting[index].umbrella = on; };

// The radio on the cabinet, one of `radios` in places.js.
export const showRadio = chosen => { for (const [name, model] of Object.entries(radioModels)) model.visible = name === chosen; };

// The sofa, the rug, the walls and the season: see ../decor.js.
let furnished = '';
export function showDecor(decor) {
  if (JSON.stringify(decor) === furnished) return;
  furnished = JSON.stringify(decor);
  furnish(decor);
}

// The fire, and the rain and snow in the window: one step for each beat.
export function burn(beat) {
  paint.beat.value = beat % 5040;
  flicker(beat);
  yard?.fall(beat);
}

// The yard, once someone has been there.
let yard = null, weather = 'clear';
export async function showYard(on) {
  if (on && !yard) {
    yard = await import('./yard.js');
    yard.yardWeather(weather);
    yard.yardPot(pot.visible);
  }
  yard?.showYard(on);
}
// A point in the room, seen from someone's own root.
function from(place, [x, y, z]) {
  const c = Math.cos(place.turn), s = Math.sin(place.turn), dx = x - place.at[0], dz = z - place.at[2], { position: p } = place.who.root;
  return [dx * c - dz * s - p.x, y - place.at[1] - p.y, dx * s + dz * c - p.z];
}
const middleOf = ({ at, turn, who }) => [at[0] + Math.sin(turn) * who.root.position.z, at[1] + who.root.position.y, at[2] + Math.cos(turn) * who.root.position.z];
function mugsMeet(place, other) {
  const [a, b] = [middleOf(place), middleOf(other)];
  // a little nearer to whoever looks at the room, so two big heads do not hide it
  return from(place, [(a[0] + b[0]) / 2 + Math.cos(seenFrom) * .55, (a[1] + b[1]) / 2 + 1.35, (a[2] + b[2]) / 2 + Math.sin(seenFrom) * .55]);
}
// The top of an animal's head, where a hand strokes it.
const around3 = new T.Box3(), centre = new T.Vector3();
function topOf(animal, place) {
  if (!animal.who.head) return null;
  if (!animal.top || animal.top.of !== animal.who) {
    animal.spot.updateMatrixWorld(true);
    around3.setFromObject(animal.who.head).getCenter(centre);
    animal.top = { of: animal.who, at: [centre.x, Math.min(around3.max.y, centre.y + .42), centre.z] };
  }
  const [x, y, z] = animal.top.at;
  const far = Math.hypot(place.at[0] - x, place.at[2] - z), near = k => (place.at[k] - animal.top.at[k]) / far * .08; // the side that is nearer to the hand
  const { turn } = place, side = Math.cos(seenFrom) * Math.cos(turn) - Math.sin(seenFrom) * Math.sin(turn); // which hand is nearer to whoever looks
  return [...from(place, [x + near(0) + Math.cos(seenFrom) * .15, y, z + near(2) + Math.sin(seenFrom) * .15]), Math.sign(side)];
}
// Moves everyone to second s. tick and few: see move() in people.js.
// Gives back 2 while someone moves quickly, 1 when this moment should be seen, else 0.
export function moveAll(s, tick = 0, few = false) {
  const together = ['sofaLeft', 'sofaRight'].every((name, i) => sitting[i].name === name && sitting[i].pose === 'rest');
  return Math.max(...sitting.map((place, i) => {
    const { who, phase, rise, slow, at, turn } = place;
    if (!who) return 0;
    const other = sitting[i ^ 1]; // the one beside them
    let glance = 0;
    if (other.who) { // half way round to the other one, so the face stays in sight
      const away = Math.atan2(other.at[0] - at[0], other.at[2] - at[2]) - turn;
      glance = Math.max(-.38, Math.min(.38, (away - Math.round(away / TAU) * TAU) / 2));
    }
    // which way whoever looks at the room is, for the animals
    const you = Math.PI / 2 - seenFrom - turn;
    const meet = place.pose === 'toast' && other.who ? mugsMeet(place, other) : place.pose === 'pet' && other.who ? topOf(other, place) : null;
    return who.move({ s, meet, you: you - Math.round(you / TAU) * TAU, tick, few, together, glance, rise, phase: phase ?? (slow ? Math.min(1, (s + i * 10) % 24 / 4) : 0) });
  }));
}
// Lets the animal in this seat do something now, see pets.js.
export const play = (index, name, still) => sitting[index].who?.play?.(name, still);
export function breathe(beat) { burn(beat); moveAll(beat / 4, beat); }
// What everyone looks like now, to tell whether a new picture would differ.
export const posture = () => sitting.map(({ who }) => {
  if (!who) return '';
  let sum = who.head.position.y;
  for (const { quaternion: q, position: p } of who.joints ?? []) sum = sum * 1.1 + q.x + q.y * 2 + q.z * 3 + p.y * 5 + p.z * 7;
  return [sum.toFixed(4), who.eyes?.shut, who.eyes?.mood].join();
}).join('|');

// ---- face pixels: small stamps placed where the 3D head is
const point = new T.Vector3(), middle = new T.Vector3(), facing = new T.Vector3(), toward = new T.Vector3(), right = new T.Vector3(), up = new T.Vector3();
const SHINE = [[-4, 1], [-3, 0], [-2, 0], [-1, 0], [-1, -1], [0, -1], [1, -1], [2, -1], [3, -1], [-3, 1], [-2, 1], [0, 0], [1, 0]];
const INK = 0x2e1a20, LID = 0xc98a68, IRIS = 0x6b4038, LIP = 0xa5423c, BLUSH = 0xf0907e;
function stampFace(slot, w, h, size) {
  const data = pixels.face, { who } = sitting[slot], at = { eye: [], cheek: [] };
  for (let y = 0; y < FACE; y++) data.fill(0, (y * FACE * seats.length + slot * FACE) * 4, (y * FACE * seats.length + slot * FACE + FACE) * 4);
  if (!who?.marks) { paint.uFace.value.set([0, 0, 0, 0], slot * 4); return; }
  middle.set(...who.headAt).applyMatrix4(who.head.matrixWorld);
  for (const [kind, o] of who.marks) {
    o.getWorldPosition(point);
    const seen = facing.copy(point).sub(middle).normalize().dot(toward); // 1 faces us, below 0 is turned away
    point.project(view3);
    const p = { x: Math.floor((point.x + 1) / 2 * w), y: Math.floor((point.y + 1) / 2 * h), seen };
    if (Array.isArray(at[kind])) at[kind].push(p); else at[kind] = p;
  }
  const { mouth, shine } = at, ox = mouth.x - FACE / 2, oy = mouth.y - FACE / 2;
  paint.uOrg.value.set([ox, oy], slot * 2);
  const [e0, e1] = at.eye;
  if (Math.min(e0.seen, e1.seen) > .18 && Math.abs(e0.y - e1.y) < 3 * size) e0.y = e1.y = Math.round((e0.y + e1.y) / 2);
  const eyes = at.eye.filter(e => e.seen > .12);
  paint.uFace.value.set([mouth.x, mouth.y, Math.max(...(eyes.length ? eyes : at.eye).map(e => e.y)), mouth.seen > -.12 ? 1 : 0], slot * 4);
  // One pixel at (i, j) from p, larger in the close view. j counts downwards.
  const dot = (p, i, j, colour, strength) => {
    for (let b = Math.round(j * size); b < Math.round((j + 1) * size); b++) for (let a = Math.round(i * size); a < Math.round((i + 1) * size); a++) {
      const x = p.x + a - ox, y = p.y - b - oy;
      if (x < 0 || y < 0 || x >= FACE || y >= FACE) continue;
      data.set([colour >> 16, colour >> 8 & 255, colour & 255, strength], (y * FACE * seats.length + slot * FACE + x) * 4);
    }
  };
  if (shine?.seen > .2) for (const [i, j] of SHINE) dot(shine, i, j, parseInt(who.highlight.slice(1), 16), 200);
  for (const cheek of at.cheek) if (cheek.seen > .18) {
    for (const i of [-1, 0, 1]) dot(cheek, i, 0, BLUSH, 70);
    for (const i of [-1, 0]) dot(cheek, i, 1, BLUSH, 45);
  }
  const { mood } = who.eyes;
  if (mood === 'happy') { // a smile, and more colour in the cheeks
    if (mouth.seen > .1) for (const [i, j] of [[-2, 0], [-1, 1], [0, 1], [1, 0]]) if (mouth.seen > .45 || i > -2) dot(mouth, i, j, LIP, 90);
    for (const cheek of at.cheek) if (cheek.seen > .18) for (const i of [-1, 0, 1]) dot(cheek, i, 0, BLUSH, 95);
  } else if (mood === 'surprised') {
    if (mouth.seen > .1) for (const [i, j] of [[-1, 0], [0, 0], [-1, 1], [0, 1]]) dot(mouth, i, j, j ? LIP : INK, 90);
  } else {
    if (mouth.seen > .1) dot(mouth, 0, 0, LIP, 75);
    if (mouth.seen > .4) dot(mouth, -1, 0, LIP, 75);
  }
  for (const e of eyes) {
    const thin = e.seen < .42;
    if (mood === 'happy') { for (const [i, j] of [[-2, 1], [-1, 0], [0, -1], [1, 0], [2, 1]]) dot(e, i, j, INK, 100); continue; }
    if (mood === 'sleepy') { for (const i of [-1, 0, 1]) { dot(e, i, 0, INK, 100); dot(e, i, 1, INK, 100); dot(e, i, 2, IRIS, 100); } dot(e, -2, 0, INK, 100); dot(e, 2, 0, INK, 100); continue; }
    if (mood === 'surprised') for (const i of [-1, 0, 1]) dot(e, i, -5 - (i === 0 ? 1 : 0), INK, 80);
    if (who.eyes.shut) { for (const [i, j] of [[-2, 0], [-1, 1], [0, 1], [1, 1], [2, 0]]) dot(e, i, j, INK, 100); continue; }
    for (const i of thin ? [0, 1] : [-1, 0, 1]) for (let j = who.eyes.low ? 0 : -2; j < 3; j++) dot(e, i, j, j === 2 ? IRIS : INK, 100);
    if (who.eyes.low) for (const i of thin ? [0, 1] : [-1, 0, 1]) dot(e, i, -1, LID, 100); // a lowered lid, or the forehead looks taller
    else for (const j of [-2, -1]) dot(e, thin ? 0 : -1, j, 0xfff6e4, 100);
  }
}

// Whole-pixel positions, so a person keeps a clean shape at every angle.
function snap(place, unit) {
  const { spot } = place;
  spot.position.set(...place.at);
  const x = point.copy(spot.position).dot(right) * unit, y = point.dot(up) * unit;
  spot.position.addScaledVector(right, (Math.round(x) - x) / unit).addScaledVector(up, (Math.round(y) - y) / unit);
}

// ---- what changed since the last picture
const before = new Before();
let drawnAs = '', stamps = [];
// The window, where rain and snow fall without anything moving.
let pane = null;
function windowBox() {
  if (pane) return pane;
  pane = new T.Box3();
  scene.traverse(({ geometry, matrixWorld }) => {
    const tags = geometry?.attributes.aTag, at = geometry?.attributes.position;
    for (let i = 0; i < (tags?.count ?? 0); i++) if (tags.getX(i) >= 246 && tags.getX(i) <= 248) pane.expandByPoint(point.fromBufferAttribute(at, i).applyMatrix4(matrixWorld));
  });
  return pane;
}
// Eyes, mouths and fringes are drawn on the head without moving it.
function changedFaces(w, h) {
  const now = sitting.map((_, i) => {
    let rows = '';
    for (let y = 0; y < FACE; y++) rows += String.fromCharCode(...pixels.face.subarray((y * FACE * seats.length + i * FACE) * 4, (y * FACE * seats.length + i * FACE + FACE) * 4));
    return [paint.uFace.value.slice(i * 4, i * 4 + 4), paint.uOrg.value.slice(i * 2, i * 2 + 2), rows].join();
  });
  const changed = sitting.filter(({ who }, i) => who?.marks && now[i] !== stamps[i]);
  stamps = now;
  return changed.map(({ who }) => boxOf(around3.setFromObject(who.head), null, view3, w, h));
}

// ---- one picture. lift: see camera() in places.js. width and height are the space in room pixels.
// part: true when only people, animals, the fire and the weather went on since the last picture. Then only what
// differs is drawn again. Anything else, such as light, colours or the season, needs the whole picture.
let level = 0, seenFrom = Math.PI / 4;
export function draw({ angle, near, around, lift, width, height, rough = false, shadows = true, part = false }) {
  const most = near || around ? [420, 320] : [SHEET.width, SHEET.height + 36]; // no more than the room needs: every pixel costs work and memory
  const w = Math.max(2, Math.min(most[0], Math.floor(width))), h = Math.max(2, Math.min(most[1], Math.floor(height)));
  pixels.resize(w, h);
  seenFrom = angle;
  const from = camera(angle, near, around, lift), { target, toward: t, right: r, up: u, unit, zoom } = from;
  toward.set(...t); right.set(...r); up.set(...u);
  view3.position.set(...target).addScaledVector(toward, 34.6);
  view3.lookAt(...target);
  const cx = Math.floor(w / 2), cy = Math.floor(h / 2);
  Object.assign(view3, { left: -cx / unit, right: (w - cx) / unit, bottom: -cy / unit, top: (h - cy) / unit });
  view3.updateProjectionMatrix();
  view3.updateMatrixWorld(true);
  // A wall is there or not: dissolving one seen nearly from its edge leaves a jagged strip.
  const shown = v => Number(v > .05), c = Math.cos(angle), s = Math.sin(angle);
  walls.value.set(shown(c), shown(s), shown(-c), shown(-s));
  front.position.set(5 + 7.6 * Math.cos(angle + .2), 5.5, 5 + 7.6 * Math.sin(angle + .2));
  if (yard) sitting.forEach((place, i) => {
    const { who, is } = place;
    yard.shelter(i, place.spot, who && place.umbrella !== false ? overHead({ at: [0, 0, 0], turn: 0 }, is)[1] - (is.cat ? -.15 : .35) : 0, place, who?.root.position.z ?? 0, !place.name || is?.cat);
  });
  sitting.forEach(place => snap(place, unit));
  scene.updateMatrixWorld(true);
  sitting.forEach((place, i) => stampFace(i, w, h, zoom));
  pixels.tFace.needsUpdate = true;
  paint.uS.value = zoom;
  if (shadows) renderer.shadowMap.needsUpdate = true;
  detail.value = level === 2 || rough ? 2 : 4;
  const as = JSON.stringify([from, w, h, detail.value, level]), boxes = [...before.since(scene, view3, w, h), ...changedFaces(w, h)];
  const falls = paint.weather.value > 0, outside = yard?.isOutside();
  if (falls && !outside) boxes.push(boxOf(windowBox(), null, view3, w, h));
  // The shadows people cast can reach across the room, and in the yard it rains everywhere.
  pixels.draw(scene, view3, detail.value, level === 2 && plain, part && !shadows && !(falls && outside) && as === drawnAs && parts(boxes, w, h) || undefined);
  drawnAs = as;
}

// One person or animal alone on a clear background, in daylight, for a small picture on a button.
// It borrows the first seat, the light and the canvas: the caller puts the room back.
export const PORTRAIT = 150;
export function portrait(who) {
  const out = yard?.isOutside();
  if (out) yard.showYard(false);
  const others = scene.children.filter(o => !o.isLight && o !== sitting[0].spot && o.visible);
  const spot = spotFor(0, who);
  seat(0, who);
  sitting[0].who.move(); // eyes open
  setLight('day', true);
  for (const o of others) o.visible = false;
  draw({ angle: Math.PI / 2 - spots[spot].turn + .35, around: spot, width: PORTRAIT, height: PORTRAIT });
  for (const o of others) o.visible = true;
  if (out) yard.showYard(true);
  const picture = Object.assign(document.createElement('canvas'), { width: PORTRAIT, height: PORTRAIT });
  picture.getContext('2d').drawImage(canvas, 0, 0);
  return picture;
}

// A small picture of someone in this look doing one thing, by day. The seats and the light
// have to be set again afterwards.
export function tile(look, name) {
  const { pose, mood, gesture, from, time = 'day', middle: [x, height, y] = [0, 1.85, 0] } = tiles[name], spot = spotFor(0, { pose });
  const before = weather, out = yard?.isOutside();
  if (out) yard.showYard(false); // these always show the cabin
  setLight(time, true);
  setWeather('clear');
  showPot(pose === 'cook');
  const leaves = plant.visible;
  if (spot.startsWith('fit')) plant.visible = false; // it stands in front of them
  seat(1, null);
  showOutdoor(0, pose !== 'out');
  seat(0, { look, pose, mood, gesture, stands: spots[spot].standing ?? false });
  sitting[0].who?.move({ s: { eat: 1, gym: 1.1, clean: 8 }[pose] ?? 0, phase: .25 }); // open eyes, not halfway through a blink; noodles and dumbbells up
  draw({ angle: from ?? faceOf(spot), around: [spots[spot].at[0] + x, height, spots[spot].at[2] + y], ...TILE });
  plant.visible = leaves;
  if (out) { yard.showYard(true); setWeather(before); }
  const copy = Object.assign(document.createElement('canvas'), { width: TILE.width * 4, height: TILE.height * 4 }), ink = copy.getContext('2d');
  ink.imageSmoothingEnabled = false;
  ink.drawImage(canvas, 0, 0, copy.width, copy.height);
  return copy;
}

export function setLight(time, lampOn) {
  light(time, lampOn);
  paint.time.value = ['night', 'evening', 'day'].indexOf(time);
  paint.lampOn.value = lampOn;
}

// 'clear', 'rain' or 'snow', as seen through the window
export const setWeather = now => {
  if (now !== weather) yard?.yardWeather(now);
  weather = now;
  paint.weather.value = Math.max(0, ['clear', 'rain', 'snow'].indexOf(now));
};

// ---- finds a way of drawing that really shows a picture on this device:
// 0 everything, 1 without cast shadows, 2 plain passes. False when none does.
export const report = [];
export function start(from = 0, rough = false) {
  const gl = renderer.getContext();
  for (level = from; level < 3; level++) {
    renderer.shadowMap.enabled = level === 0;
    for (const m of [material, plain.colour, plain.info]) m.needsUpdate = true;
    while (gl.getError()) { /* clear old errors */ }
    shaderError = '';
    draw({ angle: Math.PI / 4, near: false, width: FULL.width, height: FULL.height, rough });
    const { code } = pixels.check(), error = gl.getError();
    // The copy on an ordinary canvas is what counts, so look at that.
    const copy = document.createElement('canvas').getContext('2d');
    copy.drawImage(canvas, (canvas.width >> 1) - 12, (canvas.height >> 1) - 12, 24, 24, 0, 0, 24, 24);
    const seen = new Set(new Uint32Array(copy.getImageData(0, 0, 24, 24).data.buffer));
    report.push(level + ':' + code + (seen.size > 3 ? 1 : 0) + (error ? ' e' + error.toString(16) : '') + (shaderError ? ' ' + shaderError : ''));
    if (seen.size > 3) return true;
  }
  return false;
}

// Milliseconds one full picture really takes, reading a pixel back so the graphics chip has to finish.
export function measure(rough = false) {
  const before = performance.now();
  draw({ angle: Math.PI / 4, near: false, width: FULL.width, height: FULL.height, rough });
  pixels.check();
  return performance.now() - before;
}

// Lets go of the memory of the other way of drawing, after someone changed the detail.
export const forget = () => { drawnAs = ''; pixels.forget(); };
canvas.addEventListener('webglcontextrestored', () => { drawnAs = ''; }); // the last picture is lost
