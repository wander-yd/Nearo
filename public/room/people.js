// The two people and the cat. Looks and poses are separate: a look picks the
// hair and colours, a pose turns the same joints.
import { T, shape, soft, group, joinParts, dice } from './shapes.js';
import { hairColours, shirts } from '../looks.js';
import { handTo, hold, soften, track } from './motion.js';
import { blinks, flick, gaze, petHeart, petTurns, swing } from './pets.js';

const SKIN = '#fbd3ac';
const HEAD = .86; // height of the middle of the head above the neck
const TURN = Math.PI * 2, brass = '#efb552';
const PIXEL = 1 / 12.4; // breathing moves by whole pixels, so nothing shimmers
const lighter = (colour, by) => '#' + new T.Color(colour).lerp(new T.Color('#ffffff'), by).getHexString();

// Part of a ball around the head: only the triangles whose middle passes `keep`. rough makes it uneven.
function cap(size, detail, rough, roll, keep) {
  const ball = new T.IcosahedronGeometry(size, detail), p = ball.attributes.position, out = [], known = {};
  const jitter = (...v) => (known[v.map(n => n.toFixed(3)).join()] ??= 1 + roll() * rough);
  for (let i = 0; i < p.count; i += 3) {
    const middle = axis => (p.getComponent(i, axis) + p.getComponent(i + 1, axis) + p.getComponent(i + 2, axis)) / 3;
    if (!keep(middle(0), middle(1), middle(2))) continue;
    for (let j = i; j < i + 3; j++) {
      const k = jitter(p.getX(j), p.getY(j), p.getZ(j));
      out.push(p.getX(j) * k * 1.03, p.getY(j) * k * .95, p.getZ(j) * k);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(out, 3));
  return g;
}
// Loose hair, with an opening for the face. pixels.js draws the fringe edge.
const looseCap = (short, roll, size = 1.03, rough = .07) => cap(size, 3, rough, roll, (x, y, z) => (z > .12
  ? y >= (short ? .48 + .06 * Math.sin(x * 9) : .5) || Math.abs(x) >= .93
  : y >= (short ? -.45 : -.6)));

// Clothes that go with each shirt colour: [trim, trousers, shoes, inside of the cat ears].
const matching = {
  4: ['#54515f', '#4a4857', '#e8e2d8', '#c98b8b'],
  5: ['#cdbfb4', '#8b8494', '#c9a27a', '#e8a9a9'],
  6: ['#5a4f54', '#40373b', '#b8a898', '#c98b8b'],
};
const INNER = '#ddd2cb', UNDER = '#7b6698';
// The short sides of a buzz cut let the skin through.
const faded = index => (index === 0 ? '#5a5260' : '#' + new T.Color(hairColours[index][0]).lerp(new T.Color(SKIN), .28).getHexString());

// slot is the seat (0 or 1). look: see looks.js.
// pose: sit, stretch, focus, rest, eat, phone, laptop or drink. On their feet: walk, carry, warm, cook, sip, read or tune.
export const onFeet = pose => ['walk', 'carry', 'warm', 'cook', 'sip', 'read', 'tune'].includes(pose);
// gesture: wave or heart, on top of any pose. mood: happy, surprised or sleepy; none is the usual face.
export function person(slot, look, pose, { atDesk = false, stands = onFeet(pose), gesture = '', mood = '' } = {}) {
  const [hair, highlight] = hairColours[look.hairColour], top = shirts[look.shirt];
  const [trim, pants, shoes, inEar] = matching[look.shirt] ?? [lighter(top, .22), '#4a628c', '#8a5238', '#e8a9a9'];
  const hoodColour = look.top === 'jacket' ? INNER : top;
  const roll = dice(11 + slot), root = new T.Group();
  const part = (geometry, colour, at, name, to, options) => shape(geometry, colour, at, { to, id: 'p' + slot + name, ...options });

  const hips = group(root, [0, .92, 0]), body = group(hips); // the legs hang on the hips, so they stay still while the body leans
  part(new T.CylinderGeometry(.43, .62, 1.05, 9), top, [0, .5, 0], 'top', body);
  part(new T.CylinderGeometry(.6, .55, .16, 9), trim, [0, 0, 0], 'hem', body);
  part(new T.TorusGeometry(.38, .14, 5, 9), trim, [0, .98, -.04], 'hood', body).rotation.x = Math.PI / 2 - .12;
  for (const s of [-1, 1]) part(new T.BoxGeometry(.07, .3, .05), look.shirt === 5 || look.top === 'jacket' ? '#b7a99c' : '#fff6e4', [s * .13, .76, .5], '', body, { id: 'detail' }).rotation.x = -.17;

  if (look.top !== 'jacket') part(new T.BoxGeometry(.62, .3, .1), trim, [0, .24, .53], 'pocket', body).rotation.x = -.17;

  // head and hair
  const head = group(body, [0, .98, 0]);
  head.scale.setScalar(.88);
  const face = new T.IcosahedronGeometry(.93, 3);
  face.scale(1.02, .9, .94);
  part(face, SKIN, [0, HEAD, 0], 'head', head, { keepNormals: true });
  for (const s of [-1, 1]) part(new T.IcosahedronGeometry(.17, 0), SKIN, [s * .95, HEAD - .12, 0], 'ear' + s, head);
  const lock = (x, y, z, length, width, tiltX, tiltZ, name = 'hair', colour = hair) => {
    const g = new T.ConeGeometry(width, length, 5);
    g.scale(1, 1, .55);
    g.translate(0, -length / 2, 0);
    const mesh = part(g, colour, [x, HEAD + y, z], name, head);
    mesh.rotation.set(tiltX, 0, tiltZ);
    return mesh;
  };
  const around = (count, from, step, build) => { for (let k = 0; k < count; k++) build(from + k * step, k); };
  if (look.hair === 'buzz') {
    // From the top down: a height, how far round from the nose (in degrees) the skin reaches, then the short sides.
    const rows = [[.73, 0, 0], [.66, 0, 75], [.58, 0, 68], [.5, 0, 61], [.42, 61, 66], [.28, 54, 80], [.2, 51, 89], [.02, 85, 103], [-.12, 112, 110], [-.35, 107, 105]];
    const zone = (x, y, z) => {
      const round = Math.atan2(Math.abs(x), z) * 180 / Math.PI, row = rows.find(([height]) => y >= height);
      return !row || round < row[1] ? 'skin' : round < row[2] ? 'sides' : 'top';
    };
    for (const [name, colour] of [['top', hair], ['sides', faded(look.hairColour)]]) {
      part(cap(.98, 9, 0, roll, (...at) => zone(...at) === name), colour, [0, HEAD + .005, -.028], 'hair', head);
    }
  } else if (look.hair === 'long') {
    part(looseCap(false, roll), hair, [0, HEAD + .03, -.02], 'hair', head);
    if (!look.hood) {
      [-.68, -.4, -.13, .15, .42, .7].forEach(x => lock(x, .8, .76 - .55 * x * x, .36, .24, -.45, x * .25));
      const back = new T.CylinderGeometry(.98, .8, 2, 9, 2, false, Math.PI * .5, Math.PI);
      back.scale(1.06, 1.1, .94);
      part(back, hair, [0, HEAD - .85, -.12], 'hairback', head);
    }
    // under a hood the long hair falls in front of the shoulders
    for (const s of [-1, 1]) lock(s * (look.hood ? .74 : .93), .45, look.hood ? .5 : .2, 2, .27, -.04, s * -.02, 'lock' + s);
  } else if (look.hair === 'short') {
    part(looseCap(true, roll), hair, [0, HEAD + .03, -.02], 'hair', head);
    if (!look.hood) {
      [-.62, -.3, .04, .36, .66].forEach((x, i) => lock(x, .76, .72 - .5 * x * x, .36 + (i % 2) * .08, .24, -.45, x * .4 + (i % 2 ? -.18 : .12)));
      lock(.05, 1.36, -.05, .5, .17, 0, .5);
      for (const s of [-1, 1]) lock(s * .93, .35, .22, .72, .22, -.05, s * .08);
    }
  } else {
    part(looseCap(true, roll, 1.04, .1), hair, [0, HEAD + .03, -.02], 'hair', head);
    for (const [x, length, tilt] of [[-.66, .56, .12], [-.06, .46, -.2], [.08, .52, .16], [.68, .6, -.12]]) lock(x, .56, .86 - .4 * x * x, length * (look.hood ? .75 : 1), .15, -.12, tilt);
    if (!look.hood) {
      // loose strands all around, purple ones underneath, and two that stand up
      [-.74, -.5, -.24, .02, .28, .52, .76].forEach((x, i) => lock(x, .86, .74 - .55 * x * x, .42 + (i % 3) * .07, .24, -.6, x * .35 + (i % 2 ? -.3 : .22)));
      around(11, 1.3, (TURN - 2.6) / 10, (a, k) => lock(Math.sin(a) * .84, .28 - (k % 2) * .2, Math.cos(a) * .78, .62, .3, -Math.cos(a) * .42, Math.sin(a) * .42));
      around(7, 1.75, .465, a => lock(Math.sin(a) * .7, -.24, Math.cos(a) * .7, .66, .25, -Math.cos(a) * .2, Math.sin(a) * .2, 'under', UNDER));
      for (const [x, turn] of [[-.1, .9], [.12, -.1]]) part(new T.TorusGeometry(.3, .045, 4, 7, 2.3), hair, [x, HEAD + 1.02, -.05], 'ahoge', head).rotation.z = turn;
    }
  }

  // the hood, on the head or lying on the shoulders, with or without cat ears
  const flicking = []; // the cat ears
  const ears = (to, x, y, z, tilt) => {
    for (const s of look.extras.includes('ears') ? [-1, 1] : []) {
      const ear = group(to, [s * x, y, z]);
      ear.rotation.set(tilt, 0, s * -.24);
      flicking.push({ ear, s });
      part(new T.ConeGeometry(.34, .6, 4).rotateY(Math.PI / 4).scale(1, 1, .6), hoodColour, [0, .2, 0], 'catear' + s, ear);
      part(new T.ConeGeometry(.17, .32, 4).rotateY(Math.PI / 4).scale(1, 1, .4), inEar, [0, .15, .13], 'catin' + s, ear);
    }
  };
  if (look.hood) {
    // a paler edge, or a dark hood runs into dark hair
    part(cap(1.15, 11, 0, roll, (x, y, z) => { const out = (x / .84) ** 2 + ((y + .1) / .82) ** 2; return z > .1 && out >= .9 && out < 1.2; }), trim, [0, HEAD + .02, -.03], 'rim', head);
    part(cap(1.16, 9, 0, roll, (x, y, z) => z <= .1 || (x / .84) ** 2 + ((y + .1) / .82) ** 2 >= 1), hoodColour, [0, HEAD + .02, -.06], 'hoodup', head);
    ears(head, .58, HEAD + .96, .08, 0);
  } else {
    part(new T.IcosahedronGeometry(1, 2).scale(.62, .4, .36), hoodColour, [0, .92, -.46], 'hooddown', body);
    if (look.hair !== 'long') ears(body, .42, .86, -.86, -1); // long hair covers them
  }

  if (look.top === 'jacket') { // open, over a pale hoodie
    part(new T.CylinderGeometry(.42, .6, 1.02, 9, 1, true, -.42, .84).scale(1.05, 1, 1.09), INNER, [0, .5, 0], 'inner', body);
    part(new T.TorusGeometry(.47, .12, 5, 10), INNER, [0, .98, -.02], 'collar', body).rotation.x = Math.PI / 2 - .2;
  }
  if (look.extras.includes('headphones')) { // round the neck
    for (const s of [-1, 1]) part(new T.CylinderGeometry(.21, .21, .2, 9), '#77707c', [s * .36, .86, .42], 'phones', body).rotation.set(Math.PI / 2, 0, s * -.5);
    part(new T.TorusGeometry(.5, .07, 5, 10, Math.PI), '#77707c', [0, 1.02, .1], 'phones', body).rotation.x = -Math.PI / 2;
  }
  if (look.extras.includes('charm')) { // a small cat
    part(new T.BoxGeometry(.2, .18, .08), '#e9a45c', [.42, .42, .46], '', body, { id: 'detail' });
    for (const s of [-1, 1]) part(new T.BoxGeometry(.07, .08, .08), '#e9a45c', [.42 + s * .07, .55, .46], '', body, { id: 'detail' });
  }
  const ribbons = !look.extras.includes('ribbons') ? [] : [[-.5, 1.5, '#8a77a8', .42], [-.2, 1.9, '#a598bf', .16], [.18, 1.7, '#7b6698', -.14], [.5, 1.45, '#9db2ba', -.42]].map(([x, length, colour, turn], i) => {
    const ribbon = group(body, [x * .7, .95, -.3]);
    ribbon.rotation.set(-.25, 0, -turn * 2.9);
    part(new T.CylinderGeometry(.05, .09, length * .5, 5), colour, [0, -length * .25, 0], 'ribbon' + i, ribbon);
    part(new T.IcosahedronGeometry(1, 1).scale(.2, length * .34, .09), colour, [0, -length * .66, 0], 'ribbon' + i, ribbon);
    return { ribbon, rest: ribbon.rotation.z };
  });

  // where the face pixels go: points on the surface of the head
  const marks = [];
  const mark = (kind, x, y, z = .874 * Math.sqrt(Math.max(0, 1 - (x / .95) ** 2 - (y / .837) ** 2))) => {
    const o = new T.Object3D();
    o.position.set(x, HEAD + y, z);
    head.add(o);
    marks.push([kind, o]);
  };
  for (const s of [-1, 1]) { mark('eye', s * .33, -.09); mark('cheek', s * .58, -.24); }
  mark('mouth', 0, -.27);
  if (look.hair !== 'buzz' && !look.hood) mark('shine', -.3, .8, .5);

  // arms and legs, each with a second joint
  const limb = (to, x, y) => { const upper = group(to, [x, y, 0]); return { upper, lower: group(upper) }; };
  const arms = [1, -1].map(s => {
    const a = limb(body, s * .47, .84);
    a.lower.position.y = -.45;
    part(new T.CylinderGeometry(.17, .19, .5, 6), top, [0, -.22, 0], 'arm' + s, a.upper);
    part(new T.CylinderGeometry(.19, .21, .4, 6), top, [0, -.17, 0], 'arm' + s, a.lower);
    part(new T.CylinderGeometry(.215, .215, .1, 7), trim, [0, -.33, 0], 'cuff' + s, a.lower);
    part(new T.IcosahedronGeometry(.2, 1), SKIN, [0, -.48, 0], 'hand' + s, a.lower);
    return a;
  });
  const legs = [1, -1].map(s => {
    const l = limb(hips, s * .27, stands ? 0 : .1); // sitting, the thighs lie on top of the seat
    l.lower.position.y = -.42;
    part(new T.CylinderGeometry(.24, .22, .48, 6), pants, [0, -.2, 0], 'leg' + s, l.upper);
    part(new T.CylinderGeometry(.21, .2, .38, 6), pants, [0, -.13, 0], 'leg' + s, l.lower);
    part(new T.BoxGeometry(.38, .22, .56), shoes, [0, -.39, .08], 'shoe' + s, l.lower);
    if (!stands) { l.upper.rotation.x = -1.45; l.lower.rotation.x = atDesk ? 1.4 : .5; } // feet out over the front edge, or down from a stool
    return l;
  });
  const reach = (upper, out, lower, inward) => arms.forEach((a, i) => {
    const s = i ? -1 : 1;
    a.upper.rotation.set(upper, 0, s * out);
    a.lower.rotation.set(lower, 0, s * inward);
  });

  // what they hold
  const held = group(atDesk ? hips : body), prop = (geometry, colour, at, name, options) => shape(geometry, colour, at, { to: held, id: 'p' + slot + name, ...options });
  let spoon, pen;
  if (atDesk) held.position.set(0, .2, .12); // on the desk instead of on their lap
  if (pose === 'sit' || pose === 'stretch') reach(-.35, .12, -.75, -.75);
  if (pose === 'rest') {
    reach(-.75, .22, -.75, -.75);
    const p = soft(-.5, -.16, -.4, 1, .32, .85, '#efb552', .12, { to: held, id: 'p' + slot + 'pillow' });
    p.rotation.x = Math.PI / 2 - .1;
    p.position.set(0, .4, .62);
  }
  if (pose === 'laptop') {
    reach(atDesk ? -.8 : -.55, .15, -.75, -.12);
    prop(new T.BoxGeometry(.98, .07, .6), '#a9bac8', [0, .3, .72], 'laptop');
    const lid = group(held, [0, .33, 1.02]);
    lid.rotation.x = .28;
    shape(new T.BoxGeometry(.98, .66, .06), '#b8c6d4', [0, .33, 0], { to: lid, id: 'p' + slot + 'lid' });
    shape(new T.BoxGeometry(.14, .14, .03), '#fff6e4', [0, .35, .035], { to: lid, id: 'detail' });
  }
  if (pose === 'focus') {
    reach(atDesk ? -.75 : -.55, .12, -.85, -.3);
    for (const s of [-1, 1]) {
      prop(new T.BoxGeometry(.52, .07, .74), '#a8483f', [s * .25, .36, .78], 'cover').rotation.set(.35, 0, s * .22);
      prop(new T.BoxGeometry(.46, .07, .66), '#fff6e4', [s * .24, .42, .78], 'page' + s).rotation.set(.35, 0, s * .22);
    }
  }
  if (pose === 'focus') pen = prop(new T.BoxGeometry(.06, .42, .06), '#efb552', [0, 0, 0], 'pen', { own: true });
  if (pose === 'phone') {
    reach(-.55, .1, -1.35, -.75);
    prop(new T.BoxGeometry(.36, .58, .07), '#7fc4dc', [0, .6, .86], 'phone').rotation.x = -.35;
  }
  const bowl = () => {
    prop(new T.CylinderGeometry(.42, .24, .32, 9), '#c85a4a', [.05, .36, .78], 'bowl');
    prop(new T.IcosahedronGeometry(.36, 1).scale(1, .5, 1), '#fff6e4', [.05, .5, .78], 'rice');
  };
  if (pose === 'eat') {
    reach(-.55, .1, -.9, -.6);
    bowl();
    spoon = prop(new T.BoxGeometry(.06, .5, .06), '#c79a6a', [-.17, .72, .9], 'spoon', { own: true });
    spoon.rotation.z = .5;
  }

  if (pose === 'walk') reach(0, .16, -.2, -.1);
  if (pose === 'carry') { reach(-.55, .1, -.9, -.6); bowl(); }
  if (pose === 'warm') reach(-1.15, .1, -.35, -.2);
  if (pose === 'tune') { reach(0, .16, -.2, -.1); arms[1].upper.rotation.set(-1.3, 0, -.1); arms[1].lower.rotation.x = -.3; }
  if (pose === 'read') {
    reach(-.55, .12, -1, -.4);
    for (const s of [-1, 1]) {
      prop(new T.BoxGeometry(.44, .07, .6), '#4f7f9a', [s * .21, .56, .76], 'cover').rotation.set(.6, 0, s * .22);
      prop(new T.BoxGeometry(.38, .07, .52), '#fff6e4', [s * .2, .62, .77], 'page' + s).rotation.set(.6, 0, s * .22);
    }
  }
  const drinking = pose === 'drink' || pose === 'sip';
  let mug;
  if (drinking) {
    held.position.set(0, 0, 0);
    mug = prop(new T.CylinderGeometry(.23, .19, .38, 8), slot ? '#c85a4a' : '#5f8fa8', [0, 1.2, 1.02], 'mug', { own: true });
  }
  let ladle;
  if (pose === 'cook') {
    reach(-.2, .3, -1.5, -.9); // one hand on the hip, the other stirs
    arms[1].upper.rotation.set(-1.5, 0, 0);
    arms[1].lower.rotation.set(-.15, 0, 0);
    ladle = group(held, [-.45, .66, 1.1]);
    shape(new T.CylinderGeometry(.045, .045, 1, 5), '#c79a6a', [0, 0, 0], { to: ladle, id: 'p' + slot + 'ladle' }).rotation.x = -.8;
  }

  let love;
  if (gesture === 'heart') {
    if (['phone', 'drink', 'sip', 'read'].includes(pose)) held.visible = false;
    love = group(body, [0, 1.02, .95]);
    ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'].forEach((row, y) => [...row].forEach((c, x) => c === '#' && shape(new T.BoxGeometry(.105, .105, .1), y < 2 && x === 1 ? '#ff9a92' : '#e5484d', [(x - 3) * .1, (2.5 - y) * .1, 0], { to: love, id: 'p' + slot + 'love', flat: true })));
  }

  const low = ['focus', 'phone', 'laptop', 'read'].includes(pose);
  const eyes = { shut: false, low: low && !mood, mood };
  const joints = [hips, body, head, ...arms.flatMap(a => [a.upper, a.lower]), ...legs.flatMap(l => [l.upper, l.lower])];
  const deskHeld = held.position.toArray(), point = new T.Vector3(), leaned = new T.Matrix4();
  const hand = (i, at, out = .6) => handTo(arms[i], i ? -1 : 1, at, out);
  // the same for something that does not lean with the body
  const handOn = (i, [x, y, z], out) => {
    point.set(x, y, z).add(held.position);
    if (atDesk) { body.updateMatrix(); point.applyMatrix4(leaned.copy(body.matrix).invert()); }
    hand(i, point.toArray(), out);
  };

  // s: seconds. tick: goes up by one with every picture, for typing and chewing. few: only breathing and what they are busy with.
  // phase: how far through a step or a drink; rise: from 0 sitting to 1 standing. glance: which way the other one is.
  // together: both are resting on the sofa. from: joints to come from, see view.js.
  // Gives back 2 while something moves quickly, 1 when this moment should be seen, else 0.
  function move({ s = 0, tick = 0, few = false, phase = 0, rise = null, glance = 0, together = false } = {}) {
    let quick = 0, hx = low ? -.12 : -.22, hy = 0, hz = 0, shut = false;
    const moving = () => { quick = 2; }, mine = s + slot * 1.7;
    const now = few ? 0 : s % 24; // one small thing every 24 seconds
    const seldom = few ? 0 : (s + slot * 24) % 48;
    hips.position.set(0, .92, 0); hips.rotation.set(0, 0, 0);
    body.rotation.set(0, 0, 0);
    root.position.x = 0;
    eyes.mood = mood;
    eyes.low = low && !mood;
    // the chest fills, the head follows a moment later
    const breath = later => Math.sin((mine - later) * TURN / 4) > .1;
    body.scale.set(breath(0) ? 1.035 : 1, 1, breath(0) ? 1.05 : 1);
    head.position.y = .98 - (breath(.35) ? 0 : PIXEL * .99);
    const blink = (s + slot * 2) % 5;
    if (blink >= 1 && blink < 1.25) { shut = true; if (blink < 1.13) quick = 1; }
    const flick = (s + 14 + slot * 4) % 24;
    if (!few && flick < .52) moving();
    for (const { ear, s: side } of flicking) ear.rotation.z = side * -.24 - (!few && side > 0 && (flick < .13 || flick > .26 && flick < .39) ? .38 : 0);
    for (const [i, { ribbon, rest }] of ribbons.entries()) ribbon.rotation.z = rest + Math.round(Math.sin(mine * TURN / 4 - i * .7) * 2) * .06;

    if (pose === 'sit' || pose === 'stretch') { // looks at the other one; now and then swings the feet or stretches
      hy = glance * hold(now, 2.2, 5.6, moving);
      hz = hy * -.12;
      body.rotation.y = hy * .25;
      const kick = Math.round(Math.sin(s * TURN / 1.6) * 2) / 2 * hold(seldom, 12, 13.6, moving);
      if (!stands) legs.forEach((l, i) => { l.lower.rotation.x = (atDesk ? 1.4 : .5) + (i ? -kick : kick) * .3; });
      const up = pose === 'stretch' ? hold(s % 6, 1.6, 3.6, moving, .4) : hold(seldom, 17, 18.3, moving, .4);
      hand(0, [.2 + up * .5, .16 + up * 1.4, .52 - up * .5], .5);
      hand(1, [-.12 - up * .58, .16 + up * 1.4, .56 - up * .5], .5);
      body.rotation.x = -.16 * up;
      hx -= .1 * up;
      if (up > .7) shut = true;
    }
    if (pose === 'rest') { // hugs the pillow; two on the sofa put their heads together
      const inward = slot ? -1 : 1;
      hand(0, [.22, .5, .85]); hand(1, [-.22, .5, .85]);
      if (together) {
        root.position.x = -inward * .3;
        body.rotation.z = -inward * .18;
        hz = -inward * (slot ? .1 : .05); hy = inward * .06; hx = -.18;
      } else { hz = .14; body.rotation.z = .05; }
      const peek = slot ? 0 : hold(now, 3.4, 5.4, moving);
      hy += peek * .4;
      shut = peek <= .5;
    }
    if (pose === 'focus') { // writes, stops to think, writes on
      const think = hold(now, 4.6, 6.7, moving), writes = think ? 0 : 1, x = -.42 + s % 2 / 2 * .4 * writes, z = .8 + tick % 2 * .05 * writes;
      body.rotation.x = .07 - think * .07;
      hx = -.2 - think * .08; hy = (slot ? .1 : -.1) + think * (slot ? -.2 : .3); hz = think * -.08;
      handOn(0, [.42, .22, .5], .9);
      if (think) hand(1, [-.42 + think * .1, .4 + think * .52, .75 - think * .15], 1); else handOn(1, [x, .26, z - .24], .8);
      pen.position.set(...(think ? [-.36, .3 + think * .55, .73] : [x, .46, z - .12]));
      pen.rotation.set(.4, 0, -.5);
      eyes.low = think < .5 && !mood;
    }
    if (pose === 'laptop') { // types, reads what is there with a hand at the chin
      const reads = hold(now, 3.6, 6, moving), key = reads > .2 ? -1 : tick % 2;
      body.rotation.x = .14 - reads * .12;
      hx = -.2; hz = reads * .1;
      handOn(0, [.22, .24 + (key === 1 ? .1 : 0), .54], .7);
      if (reads > .1) hand(1, [-.42 + reads * .2, .44 + reads * .42, .66 - reads * .02], .9); else handOn(1, [-.22, .24 + (key === 0 ? .1 : 0), .54], .7);
    }
    if (pose === 'eat') { // bends to the bowl, then chews with the head up
      const time = s % 8, bite = hold(time, .3, .9, moving), chews = time > 1.6 && time < 5.6;
      held.position.y = deskHeld[1] + bite * .16;
      body.rotation.x = bite * .16;
      hx = -.2 + bite * .12 + (chews ? tick % 2 * .05 : 0); hz = chews ? .08 : 0;
      const x = -.2, y = .62 + bite * .36, z = .86 + bite * .02;
      hand(0, [.34, .34 + bite * .16, .72], .7);
      hand(1, [x - .14, y, z - .08], .8);
      spoon.position.set(x + .02, y + .08 - bite * .32, z + .04);
      spoon.rotation.z = .5 - bite;
      if (bite > .6) shut = true;
      if (chews && time < 4.2) eyes.mood = 'happy';
    }
    if (pose === 'phone') { // sunk into the seat, scrolls, sometimes laughs
      const laugh = hold(now, 4.4, 6, moving, .2) > .5;
      body.rotation.x = -.14; hips.position.z = .12;
      hx = .04; hz = .06;
      if (laugh) { eyes.mood = 'happy'; head.position.y -= tick % 2 * PIXEL; }
      held.position.y = deskHeld[1] + .06;
      hand(0, [.25, .36, .78]); hand(1, [-.25, .36 + (tick % 5 ? 0 : .1), .78]);
    }
    if (drinking) { // two sips with both hands on the mug, then a happy breath
      const time = phase * 4, lift = Math.max(hold(time, .4, 1.1, moving), hold(time, 2.1, 2.7, moving)), warm = time > 3.1 && time < 3.95;
      const y = .42 + lift * .5, z = .74 + lift * .06;
      mug.position.set(0, y, z); mug.rotation.x = -.55 * lift;
      hand(0, [.23, y - .02, z - .04], .7); hand(1, [-.23, y - .02, z - .04], .7);
      body.rotation.x = -.06 * lift; hx = -.2 - lift * .08;
      if (lift > .7) shut = true;
      if (warm) eyes.mood = 'happy';
    }
    if (pose === 'cook') { // stirs round and round, then tastes
      const taste = hold(now, 4.8, 6.4, moving), a = tick * TURN / 5, stirs = 1 - taste;
      hx = -.1; body.rotation.x = .1 * stirs;
      hand(0, [.5, .14, .2], 1.4);
      const x = -.45 + Math.cos(a) * .16 * stirs + taste * .2, y = .66 + taste * .4, z = 1.02 + Math.sin(a) * .1 * stirs - taste * .15;
      ladle.position.set(x, y, z);
      hand(1, [x - .02, y + .02, z - .28], .7);
      if (taste > .7) eyes.mood = 'happy';
    }
    if ((pose === 'walk' || pose === 'carry') && rise === null) {
      // six pictures for two steps: lowest when a foot lands, highest when the legs pass
      const at = Math.round(phase * 6) / 6, step = Math.sin(at * TURN), pass = Math.cos(at * TURN);
      legs.forEach((l, i) => {
        const back = i ? -step : step, swings = Math.max(0, i ? -pass : pass);
        l.upper.position.y = 0;
        l.upper.rotation.x = -back * .6 - swings * .35;
        l.lower.rotation.x = .06 + swings * 1.04;
        if (pose === 'walk') {
          arms[i].upper.rotation.set(back * .75, 0, (i ? -1 : 1) * .16);
          arms[i].lower.rotation.set(-.3 - Math.max(0, -back) * .5, 0, 0);
        }
      });
      if (pose === 'carry') { hand(0, [.36, .36, .74], .7); hand(1, [-.3, .36, .74], .7); }
      hips.position.y = .94 - Math.abs(step) * .15;
      hips.rotation.z = pass * .05; // over the foot that stands
      body.rotation.set(.09, step * .16, 0);
      hx = -.24; hy = -step * .14; hz = -pass * .03;
      quick = 2;
    }
    if (rise !== null) { // getting up: bow, push off, stand. The other way round is sitting down
      const bow = track(rise, [[0, 0], [.35, 1], [.6, .75], [1, 0]]), up = track(rise, [[.35, 0], [.85, 1]]);
      const push = track(rise, [[0, 0], [.3, 1], [.55, 1], [.8, 0]]);
      body.rotation.x = bow * .5;
      hx = -.22 - bow * .25;
      legs.forEach((l, i) => {
        l.upper.position.y = .1 * (1 - up);
        l.upper.rotation.x = -1.45 * (1 - up) - (i ? 0 : Math.sin(up * Math.PI) * .25); // one foot goes first
        l.lower.rotation.x = 1.35 * (1 - up);
      });
      for (const i of [0, 1]) hand(i, pose === 'carry' ? [i ? -.3 : .36, .36, .74] : [(i ? -1 : 1) * (.34 + push * .26), .14 - push * .02 - up * .06, .45 - push * .3 - up * .25], .5);
      if (rise > .1 && rise < .4) shut = true;
      quick = 2;
    }
    if (gesture === 'wave') { // the arm people see first
      const i = 1 - slot, side = slot ? 1 : -1;
      hand(i, [side * (.75 + Math.round(Math.sin(s * TURN * 1.3)) * .16), 1.45, .3], .2);
      hz = side * -.08; body.rotation.z = side * -.05;
      quick = 2;
    }
    if (love) { reach(-1.05, .02, -.75, -.5); love.scale.setScalar(tick % 4 < 2 ? 1.15 : 1); }
    head.rotation.set(hx, hy, hz);
    eyes.shut = shut && !eyes.mood;

    if (blend) { // from the pose before this one
      blend.start ??= s;
      const k = s < blend.start ? 1 : soften(Math.min(1, (s - blend.start) / .35)); // the clock starts again at midnight
      joints.forEach((joint, i) => {
        joint.quaternion.slerpQuaternions(blend.joints[i].quaternion, turned.copy(joint.quaternion), k);
        joint.position.lerpVectors(blend.joints[i].position, point.copy(joint.position), k);
      });
      if (k === 1) blend = null;
      quick = 2;
    }
    return quick;
  }
  let blend = null;
  const turned = new T.Quaternion();
  const comeFrom = other => { blend = { joints: other.joints.map(({ quaternion, position }) => ({ quaternion: quaternion.clone(), position: position.clone() })) }; };
  move();
  joinParts(root);
  return { root, move, joints, comeFrom, head, headAt: [0, HEAD, 0], marks, eyes, hair, highlight, fringe: look.hair !== 'buzz' };
}

// Things the animals wear and pack.
const brick = (x, y, z, square = .62) => {
  const g = new T.IcosahedronGeometry(1, 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...[p.getX(i) , p.getY(i), p.getZ(i)].map((v, k) => Math.sign(v) * Math.abs(v) ** square * [x, y, z][k]));
  return g;
};
function nightcap(part, cap) {
  part(new T.CylinderGeometry(.4, .46, .17, 9), '#f7f0e2', [0, 0, 0], 'brim', cap);
  part(new T.ConeGeometry(.37, .62, 9), '#4f6fa8', [0, .34, 0], 'cap', cap);
  const tip = part(new T.ConeGeometry(.2, .6, 7), '#4f6fa8', [.27, .52, .1], 'cap', cap);
  tip.rotation.z = -2.1;
  part(new T.IcosahedronGeometry(.15, 2), '#fff6e4', [.54, .36, .14], 'bobble', cap);
}
function suitcase(part, bag) {
  part(new T.BoxGeometry(1.0, .74, .36), '#b9773f', [0, .4, 0], 'case', bag);
  for (const x of [-.27, .27]) part(new T.BoxGeometry(.1, .78, .42), '#6a3f28', [x, .4, 0], 'belt', bag);
  part(new T.BoxGeometry(.32, .1, .1), '#6a3f28', [0, .88, 0], 'grip', bag);
}

// The cat keeps you company while your friend is away: a grey and white one that
// always carries a slice of toast with sauce. It sleeps while you focus.
// plans: what the friend said they would do before they left: sleep or out.
export function cat(slot, asleep, plans = '') {
  const grey = '#8f8580', white = '#f6efe6', root = new T.Group(), body = group(root, [0, .8, .26]);
  const seat = group(root, [0, .8, .26]); // what stays on the seat when it stretches
  const part = (geometry, colour, at, name, to = body, options) => shape(geometry, colour, at, { to, id: 'c' + slot + name, ...options });
  const ball = (x, y, z) => new T.IcosahedronGeometry(1, 2).scale(x, y, z);
  // a loaf: one long back, chest in front, haunches wider than the shoulders, paws folded under the chest
  part(ball(.56, .44, .5), white, [0, .42, .2], 'body');
  part(ball(.66, .5, .62), white, [0, .44, -.32], 'body');
  for (const s of [-1, 1]) {
    part(ball(.24, .3, .4), grey, [s * .5, .34, -.36], 'haunch' + s);
  }
  const paws = group(seat), legs = group(seat); // the legs only show in a stretch
  for (const s of [-1, 1]) {
    part(ball(.17, .1, .2), white, [s * .19, .1, .72], 'paw' + s, paws);
    part(ball(.13, .12, .36), white, [s * .19, .13, .74], 'paw' + s, legs);
    part(new T.CylinderGeometry(.15, .17, .5, 7), grey, [s * .42, .25, -.48], 'haunch' + s, legs);
  }
  legs.visible = false;
  // the toast, held by two straps
  const pack = group(body, [0, .84, -.2]);
  pack.scale.set(.84, .95, .84);
  for (const z of [-.24, .24]) part(new T.BoxGeometry(1.34, .56, .1), '#6a4636', [0, -.3, z], 'strap', pack);
  const slice = group(pack); // wobbles
  part(new T.BoxGeometry(1.12, .24, 1.0), '#d9954f', [0, .09, 0], 'toast', slice);
  part(new T.BoxGeometry(1.0, .04, .88), '#f0c98a', [0, .22, 0], 'crumb', slice);
  part(new T.BoxGeometry(.8, .06, .66), '#7a3420', [0, .25, 0], 'sauce', slice);
  part(new T.BoxGeometry(.16, .2, .05), '#7a3420', [.2, .14, .52], 'sauce', slice);
  part(ball(.15, .11, .13), '#fbe9c4', [.18, .32, -.1], 'butter', slice);

  const REST = asleep ? .46 : .74, head = group(body, [0, REST, .74]);
  // the face looks up and a little towards the first view of the room, or only the top of the head would show
  const AHEAD = slot ? .55 : -.55;
  const face = group(head);
  face.rotation.x = asleep ? -.2 : -.34;
  face.scale.setScalar(1.1);
  const ears = [], eyes = { open: group(face), shut: group(face), happy: group(face) };
  // one wide skull with cheeks and a small muzzle; grey only over the brow and ears, so the face stays white
  part(ball(.56, .42, .43), white, [0, 0, 0], 'head', face);
  part(ball(.2, .13, .12), white, [0, -.14, .38], 'head', face);
  for (const s of [-1, 1]) {
    part(ball(.2, .16, .2), white, [s * .32, -.12, .2], 'head', face);
    part(ball(.31, .24, .36), grey, [s * .29, .19, -.02], 'patch', face);
    const ear = group(face, [s * .314, .286, 0]);
    ears.push({ ear, s, rest: s * -.26 });
    part(new T.ConeGeometry(.2, .36, 4), grey, [0, .18, -.02], 'ear' + s, ear);
    part(new T.ConeGeometry(.1, .2, 4), '#e0a09a', [0, .15, .11], 'inner' + s, ear);
    part(new T.BoxGeometry(.15, .15, .05), '#2e1a20', [s * .25, .02, .43], '', eyes.open, { id: 'detail' });
    part(new T.BoxGeometry(.19, .05, .05), '#2e1a20', [s * .25, .02, .43], '', eyes.shut, { id: 'detail' });
    for (const [x, y] of [[-.09, -.03], [0, .045], [.09, -.03]]) part(new T.BoxGeometry(.09, .075, .05), '#2e1a20', [s * .25 + x, .02 + y, .43], '', eyes.happy, { id: 'detail' });
  }
  const mouth = group(face, [0, -.13, .5]); // only in a yawn
  part(new T.BoxGeometry(.2, .24, .05), '#7c2f35', [0, -.12, 0], '', mouth, { id: 'detail' });
  part(new T.BoxGeometry(.12, .09, .05), '#e58a86', [0, -.18, .02], '', mouth, { id: 'detail' });
  part(new T.BoxGeometry(.1, .06, .05), '#b8695c', [0, -.09, .51], '', face, { id: 'detail' });
  part(ball(.12, .12, .12), brass, [0, -.4, .34], 'bell', head);
  if (plans === 'sleep') { // nightcap, pillow and a blanket under the toast
    part(brick(.86, .36, .74, .7), '#5f7fb0', [0, .38, -.24], 'blanket');
    part(brick(.88, .37, .13, .7), '#f0e6d2', [0, .38, .3], 'hem');
    part(brick(.8, .16, .5, .7), '#f3ead8', [0, .05, .85], 'pillow');
    nightcap(part, group(head, [0, .4, -.04]));
  }
  if (plans === 'out') { // cap, scarf and a suitcase, ready to go
    part(new T.CylinderGeometry(.36, .43, .16, 9), '#c8453a', [0, .43, 0], 'hat', head);
    part(ball(.37, .22, .37), '#c8453a', [0, .52, 0], 'hat', head);
    part(ball(.09, .09, .09), '#f7efe0', [0, .76, 0], 'bobble', head);
    part(new T.CylinderGeometry(.44, .5, .2, 9), '#4f8a6a', [0, .34, .62], 'scarf');
    for (const s of [-1, 1]) {
      const ear = group(head, [s * .302, .5, .02]);
      ears.push({ ear, s, rest: s * -.35 });
      part(new T.ConeGeometry(.17, .34, 4), grey, [0, .17, 0], 'ear', ear);
    }
    suitcase(part, group(seat, [-1.38, -.05, .5], Math.PI / 4 - .3));
  }
  // The tail stands between the toast and the back of the seat, and bends to the side only above the toast. Asleep it
  // lies along the cat's side. Keep it in front of z = -.93, where the back of the sofa begins.
  const side = slot ? 1 : -1, tail = group(body, asleep ? [0, .42, -.72] : [0, .5, -.76]);
  const bend = new T.CatmullRomCurve3((asleep
    ? [[0, 0, 0], [.42, -.14, .02], [.62, -.24, .4], [.62, -.26, .85], [.42, -.27, 1.22]]
    : [[.1, 0, 0], [.16, .4, 0], [.1, .72, 0], [.22, .95, .04], [.44, .98, .1]]).map(([x, y, z]) => new T.Vector3(side * x, y, z)));
  const piece = (from, to) => new T.CatmullRomCurve3([0, .2, .4, .6, .8, 1].map((k) => bend.getPoint(from + (to - from) * k)));
  part(new T.TubeGeometry(piece(0, .76), 10, .13, 7), grey, null, 'tail', tail);
  part(new T.TubeGeometry(piece(.74, 1), 5, .142, 7), '#6f6562', null, 'tail', tail);
  part(ball(.142, .142, .142), '#6f6562', bend.getPoint(1).toArray(), 'tail', tail);
  const turns = petTurns('cat', slot, asleep), heart = petHeart(slot, seat);
  const FRONT = [.1, .6]; // it stretches around its chest: [height, forward]
  // you: which way whoever looks at the room is, as a turn of the body.
  function move({ s = 0, few = false, you = 0 } = {}) {
    let quick = 0;
    const moving = () => { quick = 2; }, [act, into] = turns.at(s, few), during = name => (act === name ? into : -1);
    const b = Math.sin(s * TURN / 6);
    const yawn = act === 'yawn' ? hold(into, .2, 2.1, moving) : 0, happy = act === 'happy';
    const reach = act === 'stretch' ? hold(into, .2, 2.9, moving, .5) : 0; // chest down, back up, paws out
    const blink = !asleep && blinks(s, slot);
    if (blink || happy || act === 'ear') moving();

    body.rotation.x = .27 * reach;
    body.position.set(0, .8 + FRONT[0] - FRONT[0] * Math.cos(body.rotation.x) + FRONT[1] * Math.sin(body.rotation.x), .26 + FRONT[1] - FRONT[0] * Math.sin(body.rotation.x) - FRONT[1] * Math.cos(body.rotation.x));
    paws.position.z = .4 * reach; // off the edge of the seat
    legs.visible = reach > .1;
    legs.position.z = .12 * reach;

    head.position.y = REST - (b > 0 ? 0 : PIXEL * .99);
    const nuzzle = happy ? hold(into, 0, 2.1, moving) : 0, tilt = act === 'look' ? hold(into, 2, 3.6, moving) : 0;
    const to = Math.max(-1, Math.min(1, you));
    head.rotation.set(-.3 * yawn - .3 * reach - .06 * nuzzle, act === 'look' ? gaze(into, AHEAD, -AHEAD * .7, you, moving) : AHEAD + (Math.abs(you) < 2.4 && !asleep ? to - AHEAD : 0) * nuzzle, (slot ? -1 : 1) * (.2 * tilt + (asleep ? .06 : .16) * nuzzle));
    for (const { ear, s: side, rest } of ears) ear.rotation.z = rest - (side > 0 && act === 'ear' ? .45 * flick(into) : 0) - side * .25 * yawn - side * .12 * nuzzle;
    mouth.visible = yawn > .15;
    mouth.scale.y = Math.max(.2, yawn);
    if (!asleep) tail.rotation.z = happy ? (Math.floor(into * 4) % 2 ? .14 : -.14) : Math.round(b * 2) * .07;
    if (into > 0) {
      slice.rotation.z = swing(during('stretch') - .5, .16) || swing(during('stretch') - 2.9, .22) || swing(during('happy') - .1, .1);
      if (slice.rotation.z) moving();
    } else slice.rotation.z = 0;

    const closed = asleep || blink || yawn > .5 || reach > .6 || during('look') > 2.4 && during('look') < 3.1; // a slow blink is how a cat smiles
    eyes.happy.visible = happy && !asleep;
    eyes.shut.visible = closed && !eyes.happy.visible;
    eyes.open.visible = !closed && !happy;
    heart(during('happy'), you, [0, REST + .1, .74], .62);
    return quick;
  }
  move();
  joinParts(root);
  return { root, move, head, play: turns.play };
}

// The capybara keeps the other person company, with a yuzu on its head. What makes it one: a blunt brick of a
// head, eyes and small round ears high up, a dark nose end, a barrel body and no tail.
export function capybara(slot, asleep, plans = '') {
  const fur = '#c08c60', dark = '#94623f', nose = '#7a4c36', root = new T.Group(), body = group(root, [0, .8, .1]);
  const part = (geometry, colour, at, name, to = body, options) => shape(geometry, colour, at, { to, id: 'c' + slot + name, ...options });
  const ball = (x, y, z) => new T.IcosahedronGeometry(1, 2).scale(x, y, z);
  if (asleep) part(brick(.74, .5, .92, .8), fur, [0, .48, -.2], 'body');
  else {
    part(brick(.76, .62, .66, .8), fur, [0, .6, -.32], 'body');
    part(brick(.66, .66, .56, .8), fur, [0, .68, -.04], 'body');
  }
  for (const s of [-1, 1]) {
    part(ball(.21, .13, .26), dark, [s * .34, .11, asleep ? .72 : .6], 'paw' + s);
    if (!asleep) part(new T.CylinderGeometry(.2, .2, .55, 7), fur, [s * .34, .36, .44], 'leg' + s);
  }
  const high = asleep ? .52 : 1.42, head = group(body, [0, high, asleep ? .66 : .3]);
  part(brick(.5, .42, .5), fur, [0, 0, 0], 'head', head);
  part(brick(.42, .33, .34), fur, [0, -.08, .5], 'head', head);
  if (!asleep) part(ball(.5, .5, .5), fur, [0, -.24, -.3], 'head', head); // neck
  part(brick(.36, .24, .12), nose, [0, -.02, .8], 'nose', head);
  const ears = [], eyes = { open: group(head), shut: group(head) };
  // hidden inside the muzzle until it chews or yawns
  const mouth = group(head), jaw = group(head);
  part(brick(.3, .15, .3), '#7c2f35', [0, -.24, .52], 'mouth', mouth);
  part(brick(.33, .1, .32), '#a9764e', [0, -.27, .52], 'jaw', jaw);
  const sprig = group(head, [.1, -.3, .86]); // what it chews on
  part(new T.BoxGeometry(.07, .07, .5), '#6f9a4a', [0, 0, .25], '', sprig, { id: 'detail' });
  part(ball(.15, .05, .16), '#86b257', [.1, .03, .5], 'sprig', sprig);
  part(ball(.13, .05, .14), '#6f9a4a', [-.09, .03, .36], 'sprig', sprig);
  sprig.rotation.set(-.35, .6, 0);
  for (const s of [-1, 1]) {
    const ear = group(head, [s * .4, .32, -.2]);
    ears.push({ ear, s });
    part(ball(.13, .14, .1), dark, [0, .1, 0], 'ear' + s, ear);
    part(new T.BoxGeometry(.14, .1, .24), '#2e1a20', [s * .42, .2, .4], '', eyes.open, { id: 'detail' });
    part(new T.BoxGeometry(.1, .02, .3), '#2e1a20', [s * .42, .2, .4], '', eyes.shut, { id: 'detail' });
  }
  const yuzu = group(head, [0, plans === 'sleep' ? .16 : plans ? .3 : 0, 0]); // on top of whatever it wears
  if (plans !== 'sleep') {
    part(ball(.27, .23, .27), '#f4b731', [0, .62, .02], 'yuzu', yuzu);
    part(new T.BoxGeometry(.2, .06, .12), '#6f9a4a', [.08, .86, .02], 'leaf', yuzu);
  }
  if (plans === 'sleep') { // nightcap, pillow and blanket; the yuzu sleeps beside it
    part(brick(.84, .5, .8, .75), '#5f7fb0', [0, .5, -.36], 'blanket');
    part(brick(.86, .51, .12, .75), '#f0e6d2', [0, .5, .32], 'hem');
    part(brick(.86, .16, .5, .7), '#f3ead8', [0, .05, .95], 'pillow');
    nightcap(part, group(head, [0, .42, -.08]));
    part(ball(.24, .21, .24), '#f4b731', [.98, .2, .55], 'yuzu');
    part(new T.BoxGeometry(.18, .06, .12), '#6f9a4a', [1.03, .42, .55], 'leaf');
  }
  if (plans === 'out') {
    part(new T.CylinderGeometry(.38, .44, .16, 9), '#c8453a', [0, .42, .02], 'hat', head);
    part(ball(.38, .24, .38), '#c8453a', [0, .52, .02], 'hat', head);
    part(new T.CylinderGeometry(.68, .74, .26, 9), '#4f8a6a', [0, 1.0, .02], 'scarf');
    suitcase(part, group(body, [-1.38, -.05, .5], Math.PI / 4 - .3));
  }
  const turns = petTurns('capybara', slot, asleep), heart = petHeart(slot, body);
  function move({ s = 0, few = false, you = 0 } = {}) {
    let quick = 0;
    const moving = () => { quick = 2; }, [act, into] = turns.at(s, few), during = name => (act === name ? into : -1);
    const yawn = act === 'yawn' ? hold(into, .2, 2.1, moving) : 0, happy = act === 'happy', blink = !asleep && blinks(s, slot);
    const nuzzle = happy ? hold(into, 0, 2.1, moving) : 0, tilt = act === 'look' ? hold(into, 2, 3.6, moving) : 0;
    if (blink || happy || act === 'ear' || act === 'chew') moving();
    const bite = act === 'chew' && into > .5 && into < 5.8 ? Math.floor(into * 4) % 4 : 0; // down, to one side, up, to the other

    head.position.y = high - (Math.sin(s * TURN / 6) > 0 ? 0 : PIXEL * .99);
    const to = Math.max(-1, Math.min(1, you));
    head.rotation.set(-.32 * yawn + (asleep ? 0 : .05 * nuzzle), act === 'look' ? gaze(into, 0, slot ? -.5 : .5, you, moving) : Math.abs(you) < 2.4 && !asleep ? to * nuzzle : 0, (slot ? -1 : 1) * (.12 * tilt + (asleep ? .04 : .1) * nuzzle));
    jaw.position.set([0, .06, 0, -.06][bite], -.24 * yawn - [0, .13, .07, .13][bite], 0);
    mouth.position.y = -.12 * yawn;
    sprig.visible = act === 'chew' && into < 5.2;
    sprig.scale.z = 1 - Math.floor(Math.max(0, into - .5) / 1.2) * .22; // a little shorter with every few bites
    sprig.rotation.x = -.35 + (bite % 2 ? .12 : 0);
    for (const { ear, s: side } of ears) ear.rotation.z = side > 0 && act === 'ear' ? -.6 * flick(into) : side * -.3 * nuzzle;
    yuzu.rotation.z = swing(during('chew') - .5, .2) || swing(during('look') - 1.2, .2) || swing(during('ear') - .1, .16) || swing(during('yawn') - 2.2, .22) || swing(during('happy') - .1, .24);
    yuzu.position.x = -yuzu.rotation.z * .4; // rolls around its lowest point
    if (yuzu.rotation.z) moving();

    const closed = asleep || blink || yawn > .5 || happy;
    eyes.shut.visible = closed;
    eyes.open.visible = !closed;
    heart(during('happy'), you, [0, high + .1, asleep ? .66 : .5], .62);
    return quick;
  }
  move();
  joinParts(root);
  return { root, move, head, play: turns.play };
}
