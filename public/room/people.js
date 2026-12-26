// The two people. Looks and poses are separate: a look picks the
// hair and colours, a pose turns the same joints.
import { T, shape, soft, brick, group, joinParts, dice } from './shapes.js';
import { hairColours, hoodUp, onHead, shirts, hooded } from '../looks.js';
import { HEAD, beasts, cap, clothes, glasses, hairstyle, headwear, hoodEar, looseCap, scarf } from './wardrobe.js';
import { handTo, hold, soften, track } from './motion.js';

const SKIN = '#fbd3ac';
const TURN = Math.PI * 2;
const PIXEL = 1 / 12.4; // breathing moves by whole pixels, so nothing shimmers
const lighter = (colour, by) => '#' + new T.Color(colour).lerp(new T.Color('#ffffff'), by).getHexString();

// A flat ribbon that can swell and run out to a point. at(t) is its middle and wide(t) half its width, for t from 0 to 1.
// up: the way its flat side faces.
function strand(at, wide, up) {
  const steps = 4, sides = 5, thin = .45, rings = [], out = [];
  for (let k = 0; k <= steps; k++) {
    const t = k / steps, here = at(t), along = at(Math.min(1, t + .02)).sub(at(Math.max(0, t - .02))).normalize();
    const face = up.clone().normalize(), across = new T.Vector3().crossVectors(along, face).normalize();
    face.crossVectors(across, along).normalize();
    const w = wide(t);
    rings.push(Array.from({ length: sides }, (_, i) => here.clone().addScaledVector(across, Math.cos(i / sides * TURN + Math.PI / 2) * w).addScaledVector(face, Math.sin(i / sides * TURN + Math.PI / 2) * w * thin)));
  }
  for (let k = 0; k < steps; k++) for (let i = 0; i < sides; i++) {
    const [a, b, c, d] = [rings[k][i], rings[k][(i + 1) % sides], rings[k + 1][i], rings[k + 1][(i + 1) % sides]];
    for (const v of [a, b, c, b, d, c]) out.push(v.x, v.y, v.z);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(out, 3));
  return g;
}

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
// pose: sit, stretch, focus, rest, eat, phone, laptop, code (the laptop with headphones on), game, guitar, music, knit, nap (on the desk), sleep or drink. On their feet: walk, carry (a bowl), bring (a mug), warm, cook, sip, read, tune, out, gym (dumbbells), yoga, draw, clean, water (the plant), bath, pet or toast; toast also works in a seat.
export const onFeet = pose => ['walk', 'stand', 'carry', 'bring', 'warm', 'cook', 'sip', 'read', 'tune', 'out', 'pet', 'toast', 'gym', 'yoga', 'draw', 'clean', 'water', 'bath'].includes(pose);
// gesture: wave or heart, on top of any pose. mood: happy, surprised or sleepy; none is the usual face.
export function person(slot, look, pose, { atDesk = false, stands = onFeet(pose), gesture = '', mood = '' } = {}) {
  if (pose === 'sleep' || pose === 'bath') look = { ...look, hood: false, extras: look.extras.filter(extra => !['headphones', 'ribbons', 'scarf', 'glasses', ...onHead].includes(extra)) }; // under the nightcap and the blanket, or the towel and the foam
  const listens = pose === 'code' || pose === 'music';
  if (listens) look = { ...look, extras: look.extras.filter(extra => extra !== 'headphones') }; // they are on the ears now
  const [hair, highlight] = hairColours[look.hairColour], top = shirts[look.shirt];
  const [trim, trousers, shoes, inEar] = matching[look.shirt] ?? [lighter(top, .22), '#4a628c', '#8a5238', '#e8a9a9'];
  const pants = look.top === 'overalls' ? '#4f6f9c' : trousers;
  const hoodColour = look.top === 'jacket' ? INNER : top;
  const roll = dice(11 + slot), root = new T.Group();
  const part = (geometry, colour, at, name, to, options) => shape(geometry, colour, at, { to, id: 'p' + slot + name, ...options });

  const jacket = look.top === 'jacket', hasHood = hooded.includes(look.top), hood = hoodUp(look);
  const own = hood ? undefined : onHead.find(name => look.extras.includes(name)), ownHat = ['beanie', 'beret', 'straw'].includes(own);
  const packed = pose === 'out' && !hood && !ownHat; // going out without a hat or a hood: the pose brings a hat
  const onTop = packed ? undefined : own, hat = ownHat || packed || pose === 'sleep' || pose === 'bath';
  const lift = { high: .12, middle: .06 }[look.fringe] ?? 0, raised = { high: .13, middle: .07 }[look.face] ?? 0; // the fringe, and the eyes and mouth
  const hips = group(root, [0, .92, 0]), body = group(hips); // the legs hang on the hips, so they stay still while the body leans
  part(new T.CylinderGeometry(.43, .62, 1.05, 9), top, [0, .5, 0], 'top', body);
  part(new T.CylinderGeometry(.6, .55, .16, 9), trim, [0, 0, 0], 'hem', body);
  if (hasHood) {
    part(new T.TorusGeometry(.38, .14, 5, 9), trim, [0, .98, -.04], 'hood', body).rotation.x = Math.PI / 2 - .12;
    for (const s of [-1, 1]) part(new T.BoxGeometry(.07, .3, .05), look.shirt === 5 || jacket ? '#b7a99c' : '#fff6e4', [s * .13, .76, .5], '', body, { id: 'detail' }).rotation.x = -.17;
  } else clothes(look.top, { part, body, top, trim, white: look.shirt === 5, stands });

  if (look.top === 'hoodie') part(new T.BoxGeometry(.62, .3, .1), trim, [0, .24, .53], 'pocket', body).rotation.x = -.17;

  // head and hair
  const head = group(body, [0, .98, 0]);
  head.scale.setScalar(.88);
  const face = new T.IcosahedronGeometry(.93, 3);
  face.scale(1.02, .9, .94);
  part(face, SKIN, [0, HEAD, 0], 'head', head, { keepNormals: true });
  if (look.hair === 'buzz') for (const s of [-1, 1]) part(new T.IcosahedronGeometry(.17, 0), SKIN, [s * .95, HEAD - .12, 0], 'ear' + s, head); // longer hair covers them
  const lock = (x, y, z, length, width, tiltX, tiltZ, name = 'hair', colour = hair) => {
    const g = new T.ConeGeometry(width, length, 5);
    g.scale(1, 1, .55);
    g.translate(0, -length / 2, 0);
    const mesh = part(g, colour, [x, HEAD + (hat && onTop !== 'beret' ? Math.min(y, .56) : y), z], name, head); // the fringe comes out from under a hat
    mesh.rotation.set(tiltX, 0, tiltZ);
    return mesh;
  };
  const around = (count, from, step, build) => { for (let k = 0; k < count; k++) build(from + k * step, k); };
  if (look.hair === 'buzz') {
    // From the top down: a height, how far round from the nose (in degrees) the skin reaches, then the short sides.
    const rows = [[.63, 0, 0], [.56, 0, 75], [.48, 0, 68], [.4, 0, 61], [.32, 61, 66], [.28, 54, 80], [.2, 51, 89], [.02, 85, 103], [-.12, 112, 110], [-.35, 107, 105]];
    const zone = (x, y, z) => {
      const round = Math.atan2(Math.abs(x), z) * 180 / Math.PI, row = rows.find(([height]) => y >= height + lift);
      return !row || round < row[1] ? 'skin' : round < row[2] ? 'sides' : 'top';
    };
    for (const [name, colour] of [['top', hair], ['sides', faded(look.hairColour)]]) {
      part(cap(.98, 9, 0, roll, (...at) => zone(...at) === name), colour, [0, HEAD + .005, -.028], 'hair', head);
    }
  } else if (look.hair === 'long') {
    part(looseCap(false, roll, 1.03, .07, .38 + lift), hair, [0, HEAD + .03, -.02], 'hair', head);
    if (!hood) {
      [-.68, -.4, -.13, .15, .42, .7].forEach(x => lock(x, .7 + lift, .8 - .55 * x * x, .36, .24, -.45, x * .25));
      const back = new T.CylinderGeometry(.98, .8, 2, 9, 2, false, Math.PI * .5, Math.PI);
      back.scale(1.06, 1.1, .94);
      part(back, hair, [0, HEAD - .85, -.12], 'hairback', head);
    }
    // under a hood the long hair falls in front of the shoulders
    for (const s of [-1, 1]) lock(s * (hood ? .74 : .93), .45, hood ? .5 : .2, 2, .27, -.04, s * -.02, 'lock' + s);
  } else if (look.hair === 'short') {
    part(looseCap(true, roll, 1.03, .07, .38 + lift), hair, [0, HEAD + .03, -.02], 'hair', head);
    if (!hood) {
      [-.62, -.3, .04, .36, .66].forEach((x, i) => lock(x, .76, .72 - .5 * x * x, .36 + (i % 2) * .08, .24, -.45, x * .4 + (i % 2 ? -.18 : .12)));
      lock(.05, 1.36, -.05, .5, .17, 0, .5);
      for (const s of [-1, 1]) lock(s * .93, .35, .22, .72, .22, -.05, s * .08);
    }
  } else if (look.hair !== 'messy') hairstyle(look.hair, { part, lock, head, hair, roll, covered: hood, hat, lift });
  else {
    part(looseCap(true, roll, 1.04, .1, .5 + lift / 2), hair, [0, HEAD + .03, -.02], 'hair', head);
    for (const [x, length, tilt] of [[-.66, .56, .12], [-.06, .46, -.2], [.08, .52, .16], [.68, .6, -.12]]) lock(x, .56 + lift, .86 - .4 * x * x, length * (hood ? .75 : 1), .15, -.12, tilt);
    if (!hood) {
      // loose strands all around, purple ones underneath, and two that stand up
      [-.74, -.5, -.24, .02, .28, .52, .76].forEach((x, i) => lock(x, .86, .74 - .55 * x * x, .42 + (i % 3) * .07, .24, -.6, x * .35 + (i % 2 ? -.3 : .22)));
      around(11, 1.3, (TURN - 2.6) / 10, (a, k) => lock(Math.sin(a) * .84, .28 - (k % 2) * .2, Math.cos(a) * .78, .62, .3, -Math.cos(a) * .42, Math.sin(a) * .42));
      around(7, 1.75, .465, a => lock(Math.sin(a) * .7, -.24, Math.cos(a) * .7, .66, .25, -Math.cos(a) * .2, Math.sin(a) * .2, 'under', UNDER));
      if (!hat) for (const [x, turn] of [[-.1, .9], [.12, -.1]]) part(new T.TorusGeometry(.3, .045, 4, 7, 2.3), hair, [x, HEAD + 1.02, -.05], 'ahoge', head).rotation.z = turn;
    }
  }

  // the hood, on the head or lying on the shoulders, with or without ears
  const flicking = []; // the ears
  const beast = beasts.find(name => look.extras.includes(name));
  const ears = (to, x, y, z, tilt) => {
    for (const s of beast || look.extras.includes('ears') ? [-1, 1] : []) {
      const ear = group(to, [s * x, y, z]);
      ear.rotation.set(tilt, 0, s * -.24);
      if (beast !== 'frog') flicking.push({ ear, s });
      if (beast) { hoodEar(beast, s, { part, ear, colour: hoodColour, inner: inEar }); continue; }
      part(new T.ConeGeometry(.34, .6, 4).rotateY(Math.PI / 4).scale(1, 1, .6), hoodColour, [0, .2, 0], 'catear' + s, ear);
      part(new T.ConeGeometry(.17, .32, 4).rotateY(Math.PI / 4).scale(1, 1, .4), inEar, [0, .15, .13], 'catin' + s, ear);
    }
  };
  if (hood) {
    // a paler edge, or a dark hood runs into dark hair
    part(cap(1.15, 11, 0, roll, (x, y, z) => { const out = (x / .84) ** 2 + ((y + .1) / .82) ** 2; return z > .1 && out >= .9 && out < 1.2; }), trim, [0, HEAD + .02, -.03], 'rim', head);
    part(cap(1.16, 9, 0, roll, (x, y, z) => z <= .1 || (x / .84) ** 2 + ((y + .1) / .82) ** 2 >= 1), hoodColour, [0, HEAD + .02, -.06], 'hoodup', head);
    ears(head, .58, HEAD + .96, .08, 0);
  } else if (hasHood) {
    if (jacket) { // a hood that has slid off: a soft roll, and the point hanging down the back
      part(new T.ConeGeometry(.78, 1, 7).rotateX(Math.PI).scale(1, 1, .46), hoodColour, [0, .5, -.6], 'hooddown', body).rotation.x = .12;
      part(new T.TorusGeometry(.46, .13, 5, 9, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI), lighter(hoodColour, .3), [0, .92, -.36], 'hoodroll', body);
    } else part(new T.IcosahedronGeometry(1, 2).scale(.62, .4, .36), hoodColour, [0, .92, -.46], 'hooddown', body);
    if (!['long', 'pony', 'braids'].includes(look.hair)) ears(body, .42, .86, -.86, -1); // long hair covers them
  }

  if (jacket) { // open, over a pale hoodie whose hood lies thick around the neck
    part(new T.CylinderGeometry(.42, .6, 1.02, 9, 1, true, -.42, .84).scale(1.05, 1, 1.09), INNER, [0, .5, 0], 'inner', body);
    part(new T.TorusGeometry(.52, .19, 6, 11), INNER, [0, .9, -.08], 'collar', body).rotation.x = Math.PI / 2 - .3;
  }
  if (look.extras.includes('headphones')) { // round the neck, nearly black
    for (const s of [-1, 1]) {
      const cup = group(body, [s * .42, .93, .54]);
      cup.rotation.set(Math.PI / 2 - .1, 0, s * -.7);
      part(new T.CylinderGeometry(.2, .2, .2, 10), '#2b272c', [0, 0, 0], 'phones', cup);
      part(new T.CylinderGeometry(.1, .1, .04, 8), '#6f676d', [0, .11, 0], 'phones', cup);
    }
    part(new T.TorusGeometry(.66, .06, 5, 12, Math.PI).rotateX(-Math.PI / 2), '#2b272c', [0, 1.02, .12], 'phones', body).rotation.x = .12;
  }
  if (look.extras.includes('charm')) { // a small cat with a white face
    part(new T.BoxGeometry(.24, .24, .08), '#e9a45c', [.46, .36, .62], '', body, { id: 'detail' });
    part(new T.BoxGeometry(.16, .12, .03), '#fff6e4', [.46, .32, .67], '', body, { id: 'detail' });
    for (const s of [-1, 1]) part(new T.BoxGeometry(.07, .08, .08), '#e9a45c', [.46 + s * .085, .52, .62], '', body, { id: 'detail' });
  }
  if (onTop) headwear(onTop, { part, head, roll });
  if (look.extras.includes('glasses')) glasses(part, head, raised);
  if (look.extras.includes('scarf') && pose !== 'out') scarf(part, body);
  // Ribbons grow from under the hood: thin at the top, a drop at the end. They hang, or lie beside someone in a soft seat.
  const hangs = stands || atDesk;
  const paths = hangs
    ? [[-.3, -.45, .8], [.02, -.88, 1.3], [.36, -.36, .7], [.7, -.62, 1.25]].map(([x, low, size]) => [[x * .5, .55, -.72], [x * .9, .1, -.92], [x * 1.25, low * .5, -.86], [x * 1.5, low, -.8], size])
    : [[-1, .1, 1], [-1, .55, .8], [1, .05, .8], [1, .5, 1]].map(([s, z, size]) => [[s * .3, .55, -.6], [s * .72, .32, -.42], [s * (.84 - z * .1), .1, z * .4 - .1], [s * .84, .02, z], size]);
  const up = new T.Vector3(0, hangs ? .2 : 1, hangs ? -1 : .1), shades = ['#6f5a86', '#8a77a8', '#a598bf', '#9db2ba'];
  const ribbons = !look.extras.includes('ribbons') ? [] : paths.map(([a, b, c, d, size], i) => {
    const ribbon = group(body, a), curve = new T.CatmullRomCurve3([a, b, c, d].map(v => new T.Vector3(...v).sub(new T.Vector3(...a))));
    const widths = [[0, .09], [.35, .11], [.7, .21 * size], [.88, .14 * size], [1, .02]];
    // each a step paler towards the tip
    [[0, .45], [.45, .78], [.78, 1]].forEach(([from, to], k) => part(strand(t => curve.getPoint(from + (to - from) * t), t => track(from + (to - from) * t, widths), up), shades[Math.min(3, k + (i % 2))], [0, 0, 0], 'ribbon' + i, ribbon));
    return { ribbon };
  });

  // where the face pixels go: points on the surface of the head
  const marks = [];
  const mark = (kind, x, y, z = .874 * Math.sqrt(Math.max(0, 1 - (x / .95) ** 2 - (y / .837) ** 2))) => {
    const o = new T.Object3D();
    o.position.set(x, HEAD + y, z);
    head.add(o);
    marks.push([kind, o]);
  };
  for (const s of [-1, 1]) { mark('eye', s * .33, -.09 + raised); mark('cheek', s * .58, -.24 + raised); }
  mark('mouth', 0, -.27 + raised);
  if (look.hair !== 'buzz' && !hood && !hat && !['sleep', 'out', 'bath'].includes(pose)) mark('shine', -.3, .8, .5);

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
    if (jacket) part(new T.BoxGeometry(.4, .08, .6), '#75675f', [0, -.47, .08], 'shoe' + s, l.lower);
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
  let pen;
  if (atDesk) held.position.set(0, .2, .12); // on the desk instead of on their lap
  if (pose === 'sit' || pose === 'stretch') reach(-.35, .12, -.75, -.75);
  if (pose === 'rest') {
    reach(-.75, .22, -.75, -.75);
    part(brick(.72, .5, .3, .6), '#efb552', [0, .42, .78], 'pillow', body).rotation.x = -.1;
  }
  const typing = pose === 'laptop' || pose === 'code';
  if (typing) {
    reach(atDesk ? -.8 : -.55, .15, -.75, -.12);
    prop(new T.BoxGeometry(.98, .07, .6), '#a9bac8', [0, .3, .72], 'laptop');
    const lid = group(held, [0, .33, 1.02]);
    lid.rotation.x = .28;
    shape(new T.BoxGeometry(.98, .66, .06), '#b8c6d4', [0, .33, 0], { to: lid, id: 'p' + slot + 'lid' });
    shape(new T.BoxGeometry(.14, .14, .03), '#fff6e4', [0, .35, .035], { to: lid, id: 'detail' });
  }
  if (pose === 'focus') {
    reach(atDesk ? -.75 : -.55, .12, -.85, -.3);
    for (const s of [-1, 1]) { // lies flat, clear of the chest, so the hands can rest on it
      prop(new T.BoxGeometry(.54, .06, .7), '#a8483f', [s * .26, .3, .9], 'cover');
      prop(new T.BoxGeometry(.48, .07, .62), '#fff6e4', [s * .245, .35, .9], 'page' + s);
    }
  }
  if (pose === 'focus') pen = prop(new T.BoxGeometry(.08, .56, .08), '#efb552', [0, 0, 0], 'pen', { own: true });
  if (pose === 'phone') {
    reach(-.55, .1, -1.35, -.75);
    const cell = group(held, [0, .7, .86]);
    cell.rotation.set(.42, slot ? .3 : -.3, 0); // its screen looks up at their face
    shape(new T.BoxGeometry(.44, .7, .08), '#5b9fd0', [0, 0, .02], { to: cell, id: 'p' + slot + 'phone' });
    shape(new T.BoxGeometry(.38, .62, .04), '#a6e3f4', [0, 0, -.04], { to: cell, id: 'p' + slot + 'screen', flat: true });
    shape(new T.BoxGeometry(.16, .16, .03), '#22304a', [slot ? -.1 : .1, .22, .07], { to: cell, id: 'detail' });
  }
  const bowl = () => { // ramen: noodles and half an egg; more colours than these turn to noise at this size
    const dish = group(held, [0, .3, .78]);
    dish.scale.set(.78, .86, .78);
    dish.rotation.x = .16; // people look down at it, so let them see what is in it
    const add = (geometry, colour, at, name, options) => shape(geometry, colour, at, { to: dish, id: 'p' + slot + name, ...options });
    add(new T.CylinderGeometry(.6, .32, .5, 12), '#c8453a', [0, -.04, 0], 'bowl');
    add(new T.CylinderGeometry(.6, .6, .07, 12), '#c8453a', [0, .2, 0], 'bowl');
    add(new T.CylinderGeometry(.52, .52, .06, 12), '#eeb04e', [0, .22, 0], 'broth', { flat: true });
    add(new T.IcosahedronGeometry(.42, 2).scale(1, .4, 1), '#ffe08a', [-.06, .25, -.02], 'noodle');
    for (const [x, z, size] of [[-.1, .02, .32], [-.1, .02, .19], [-.1, .02, .07]]) add(new T.TorusGeometry(size, .03, 4, 14), '#d9963c', [x, .445 - size * size * .75, z], '', { id: 'detail', flat: true }).rotation.x = Math.PI / 2;
    add(new T.IcosahedronGeometry(.2, 2).scale(1, .5, 1), '#fffaf0', [.24, .38, .2], '', { id: 'detail' });
    add(new T.IcosahedronGeometry(.11, 1).scale(1, .5, 1), '#f59a2e', [.24, .47, .21], '', { id: 'detail', flat: true });
  };
  let lifted, noodles; // the chopsticks, and what hangs from them
  if (pose === 'eat') {
    reach(-.55, .1, -.9, -.6);
    bowl();
    lifted = group(held);
    lifted.scale.setScalar(.82);
    noodles = group(lifted);
    for (const x of [-.09, 0, .09]) shape(new T.CylinderGeometry(.05, .05, .62, 5), '#ffe08a', [x, -.02, x * .3], { to: noodles, id: 'p' + slot + 'noodle' });
    for (const z of [-.05, .07]) shape(new T.CylinderGeometry(.032, .032, 1.15, 5), '#8a3b2a', [-.35, .32, z], { to: lifted, id: 'p' + slot + 'stick' }).rotation.z = 1.25;
  }
  if (pose === 'sleep') { // rolled up in a blanket, only the head looks out
    const cap = group(head, [0, HEAD + .5, -.08]); // pulled down over the hair, its tip hangs to one side
    cap.rotation.set(-.2, 0, .06);
    part(new T.CylinderGeometry(.93, 1, .26, 11), '#f7f0e2', [0, 0, 0], 'brim', cap);
    part(new T.CylinderGeometry(.55, .9, .55, 11), '#5b7fc0', [.05, .36, 0], 'cap', cap);
    part(new T.CylinderGeometry(.3, .55, .55, 9), '#5b7fc0', [.36, .7, .05], 'cap', cap).rotation.z = -.9;
    part(new T.CylinderGeometry(.12, .3, .75, 8), '#5b7fc0', [.88, .55, .12], 'cap', cap).rotation.z = -2.4;
    part(new T.IcosahedronGeometry(.22, 2), '#fff6e4', [1.14, .2, .16], 'bobble', cap);
    part(new T.IcosahedronGeometry(1, 3).scale(.98, .86, .92), '#5f7fb0', [0, .42, .12], 'blanket', body);
    part(brick(.72, .34, .62, .6), '#5f7fb0', [0, .08, .78], 'blanket', body);
    part(new T.TorusGeometry(.56, .2, 7, 12), '#f3ead8', [0, .98, .06], 'fold', body).rotation.x = Math.PI / 2 - .15;
    for (const { upper } of arms) upper.visible = false;
  }
  if (pose === 'out') { // a scarf, a hat unless something is on already, and a suitcase
    if (packed) {
      const hat = group(head, [0, HEAD + .55, -.08]);
      hat.rotation.x = -.12;
      part(new T.CylinderGeometry(.92, 1, .3, 11), '#e9c06a', [0, 0, 0], 'brim', hat);
      part(new T.IcosahedronGeometry(1, 2).scale(.9, .62, .9), '#d9a441', [0, .14, 0], 'hat', hat);
      part(new T.IcosahedronGeometry(.22, 2), '#fff6e4', [0, .82, 0], 'bobble', hat);
    }
    part(new T.CylinderGeometry(.52, .58, .3, 9), '#c8453a', [0, .98, .04], 'scarf', body);
    const bag = group(root, [1.02, .1, -.1]);
    bag.rotation.x = -.22;
    part(new T.BoxGeometry(.86, 1.1, .5), '#b9773f', [0, .62, 0], 'case', bag);
    for (const y of [.35, .9]) part(new T.BoxGeometry(.9, .1, .54), '#6a3f28', [0, y, 0], 'belt', bag);
    for (const x of [-.22, .22]) part(new T.BoxGeometry(.06, .6, .06), '#4b4458', [x, 1.4, 0], 'grip', bag);
    part(new T.BoxGeometry(.5, .09, .09), '#4b4458', [0, 1.7, 0], 'grip', bag);
  }

  if (pose === 'gym' || pose === 'yoga') { // a sweatband, round the hood if that is up
    if (!hat) part(new T.TorusGeometry(hood ? 1.05 : 1.03, .1, 5, 18).rotateX(Math.PI / 2).scale(1, 1.3, hood ? 1.02 : .98), '#e2574c', [0, HEAD + (hood ? .5 : .42), hood ? -.06 : -.02], '', head, { id: 'detail' }).rotation.x = -.18;
    reach(0, .16, -.2, -.1);
  }
  if (pose === 'gym') for (const { lower } of arms) { // dumbbells
    part(new T.CylinderGeometry(.08, .08, .8, 6).rotateZ(Math.PI / 2), '#cfd6de', [0, -.56, .06], 'bar', lower);
    for (const x of [-.38, .38]) part(new T.CylinderGeometry(.3, .3, .22, 8).rotateZ(Math.PI / 2), '#f0b545', [x, -.56, .06], 'weight', lower);
  }
  if (pose === 'yoga') part(new T.BoxGeometry(3, .07, 1.35), '#4fa39a', [0, .04, 0], 'mat', root);
  if (listens) { // over the hair or the hood
    const wide = hood ? 1.17 : 1.04, high = hood ? 1.14 : 1.08, band = pose === 'code' ? '#3a3644' : '#f3ead8', cups = pose === 'code' ? '#2fb5a0' : '#e2574c';
    part(new T.TorusGeometry(1, .075, 5, 16, Math.PI).scale(wide, high, 1), band, [0, HEAD + .02, -.04], 'band', head);
    for (const side of [-1, 1]) {
      part(new T.CylinderGeometry(.33, .33, .2, 10).rotateZ(Math.PI / 2), cups, [side * wide, HEAD - .06, .02], 'cup', head);
      part(new T.CylinderGeometry(.18, .18, .06, 8).rotateZ(Math.PI / 2), band, [side * (wide + .12), HEAD - .06, .02], 'band', head);
    }
  }
  let notes, needles, letters; // floating up, or in the hands
  if (pose === 'music') {
    reach(-.5, .12, -.8, -.7);
    notes = [-1, 1].map(side => {
      const note = group(root, [side * 1.2, 3, .3]);
      part(new T.BoxGeometry(.28, .22, .1), '#ffd95e', [0, 0, 0], '', note, { id: 'detail', flat: true });
      part(new T.BoxGeometry(.09, .6, .1), '#ffd95e', [.11, .28, 0], '', note, { id: 'detail', flat: true });
      part(new T.BoxGeometry(.3, .16, .1), '#ffd95e', [.24, .54, 0], '', note, { id: 'detail', flat: true });
      return note;
    });
  }
  if (pose === 'knit') { // a striped scarf that hangs over the knees, and its ball of yarn
    reach(-.55, .15, -1.1, -.6);
    for (let i = 0; i < 4; i++) part(new T.BoxGeometry(.56, .17, .1), i % 2 ? '#fff6e4' : '#e2574c', [0, .5 - i * .15, .82 + i * .05], 'knit' + i % 2, held).rotation.x = -.3;
    needles = [-1, 1].map(side => {
      const needle = group(held, [side * .2, .62, .84]);
      part(new T.CylinderGeometry(.04, .04, .85, 5), '#8a5a35', [0, .1, 0], 'needle', needle);
      part(new T.BoxGeometry(.12, .12, .12), '#ffd05a', [0, .52, 0], '', needle, { id: 'detail', flat: true });
      return needle;
    });
    part(new T.IcosahedronGeometry(.3, 2), '#e2574c', [slot ? -.72 : .72, .22, .62], 'yarn', body);
  }
  if (pose === 'nap') { // dozes off with a cheek on one hand, the other on a small cushion
    reach(-1.2, .1, -.9, -1.1);
    part(brick(.66, .24, .6, .7), '#8fb7d6', [-.13, .32, .72], 'cushion', held); // between the pens and the books
    letters = group(root);
    for (const [x, y, size] of [[0, 0, .3], [slot ? .5 : -.5, .5, .42]]) for (const [dx, dy, w, tilt] of [[0, .5, 1, 0], [0, 0, 1.25, .8], [0, -.5, 1, 0]]) part(new T.BoxGeometry(size * w, size * .24, .08), '#fff6e4', [x + dx * size, y + dy * size, 0], '', letters, { id: 'detail', flat: true }).rotation.z = tilt;
  }
  let brush, broom, dust, pad, guitar, can, drops, duck; // the things that move
  if (pose === 'draw') { // an easel beside them, so people see the painting and the painter
    reach(-.4, .2, -.9, -.4);
    const easel = group(root, [1.12, 0, .42]);
    easel.rotation.y = -.5;
    for (const x of [-.42, .42]) part(new T.BoxGeometry(.1, 2.5, .1), '#8a5a35', [x, 1.22, 0], 'easel', easel).rotation.z = x * .2;
    part(new T.BoxGeometry(.1, 2.3, .1), '#8a5a35', [0, 1.12, -.42], 'easel', easel).rotation.x = .3;
    part(new T.BoxGeometry(1.3, .1, .22), '#8a5a35', [0, 1.02, .06], 'easel', easel);
    part(new T.BoxGeometry(1.24, 1.12, .08), '#fff6e4', [0, 1.64, .08], 'canvas', easel);
    const paint = (w, h, colour, x, y) => part(new T.BoxGeometry(w, h, .04), colour, [x, y, .14], '', easel, { id: 'detail', flat: true });
    paint(1.02, .5, '#8cc7e8', 0, 1.88); paint(1.02, .42, '#6fae5e', 0, 1.42); paint(.24, .24, '#ffd05a', .28, 1.94); paint(.34, .36, '#e2574c', -.22, 1.6);
    const palette = group(held, [-.44, .42, .74]);
    palette.rotation.set(.55, 0, .15);
    part(new T.CylinderGeometry(.36, .36, .07, 10).scale(1, 1, .8), '#d9a566', [0, 0, 0], 'palette', palette);
    for (const [x, z, colour] of [[-.16, -.06, '#e2574c'], [.06, -.14, '#ffd05a'], [.16, .08, '#5b9fd0']]) part(new T.BoxGeometry(.13, .06, .13), colour, [x, .05, z], '', palette, { id: 'detail', flat: true });
    brush = part(new T.BoxGeometry(.07, .07, .5), '#efb552', [0, 0, 0], 'brush', root, { own: true });
  }
  if (pose === 'clean') {
    reach(-.6, .1, -.8, -.4);
    broom = group(root);
    part(new T.CylinderGeometry(.055, .055, 2, 6), '#c79a6a', [0, 1.35, 0], 'stick', broom);
    part(new T.BoxGeometry(.5, .16, .24), '#e2574c', [0, .5, 0], 'band', broom);
    part(new T.CylinderGeometry(.24, .44, .46, 6).scale(1, 1, .5), '#efc25e', [0, .23, 0], 'bristle', broom);
    dust = group(root);
    for (const [x, y, z, r] of [[0, .12, 0, .16], [.26, .2, .08, .12], [-.22, .22, .1, .1]]) part(new T.IcosahedronGeometry(r, 1), '#e9dcc6', [x, y, z], 'dust', dust, { flat: true });
  }
  if (pose === 'game') { // a small console; red and blue ends tell it from a phone
    reach(-.55, .12, -1.2, -.6);
    pad = group(held, [0, .52, .84]);
    part(new T.BoxGeometry(.66, .44, .1), '#3a3644', [0, 0, 0], 'console', pad);
    part(new T.BoxGeometry(.54, .33, .04), '#a6e3f4', [0, 0, -.06], 'screen', pad, { flat: true });
    for (const [x, colour] of [[-.43, '#e2574c'], [.43, '#4aa3d8']]) part(new T.BoxGeometry(.22, .46, .13), colour, [x, 0, 0], 'grip' + (x < 0), pad);
  }
  if (pose === 'guitar') {
    reach(-.5, .2, -1, -.5);
    guitar = group(held, [-.06, .3, .74]);
    guitar.rotation.set(-.12, 0, .3);
    const wood = (r, x) => part(new T.CylinderGeometry(r, r, .24 - x * .1, 12).rotateX(Math.PI / 2), '#d98a3d', [x, 0, 0], 'guitar', guitar);
    wood(.43, -.26); wood(.33, .2);
    part(new T.CylinderGeometry(.13, .13, .04, 8).rotateX(Math.PI / 2), '#4a2f25', [.02, 0, .15], '', guitar, { id: 'detail', flat: true });
    part(new T.BoxGeometry(1, .13, .1), '#6a3f28', [.86, 0, .08], 'neck', guitar);
    part(new T.BoxGeometry(.28, .24, .1), '#4a2f25', [1.44, 0, .06], 'neck', guitar);
  }
  if (pose === 'water') {
    reach(-.6, .15, -.7, -.3);
    can = group(root);
    can.rotation.set(0, .9, 0, 'YXZ'); // sideways, or the spout can't be seen
    part(new T.CylinderGeometry(.3, .36, .52, 9), '#4aa3b8', [0, 0, 0], 'can', can);
    part(new T.TorusGeometry(.26, .05, 5, 10), '#3a8296', [0, .32, -.08], 'can', can).rotation.y = Math.PI / 2;
    part(new T.CylinderGeometry(.06, .09, .72, 6), '#4aa3b8', [0, .12, .5], 'can', can).rotation.x = .95;
    part(new T.CylinderGeometry(.17, .1, .12, 8), '#a5dbe3', [0, .35, .82], 'rose', can).rotation.x = .95;
    drops = group(root);
    const pot = group(root, [.72, 0, 1.3]); // a small plant of their own, so nobody turns their back
    part(new T.CylinderGeometry(.34, .25, .46, 8), '#c97a50', [0, .23, 0], 'pot', pot);
    part(new T.CylinderGeometry(.05, .05, .5, 5), '#5f9a4c', [0, .6, 0], 'stem', pot).rotation.z = -.2;
    for (const x of [-1, 1]) part(new T.IcosahedronGeometry(.22, 1).scale(1.1, .4, .7), '#77b058', [.05 + x * .2, .84 + x * .04, 0], 'stem', pot).rotation.z = x * .5;
    for (let i = 0; i < 6; i++) part(new T.BoxGeometry(.08, .17, .08), '#9fdcf5', [(i % 3 - 1) * .15, -i * .17, (i % 2) * .16], '', drops, { id: 'detail', flat: true });
  }
  if (pose === 'bath') { // a wooden tub full of foam: only the head looks out, with a towel on it
    for (const { upper } of [...arms, ...legs]) upper.visible = false;
    part(new T.CylinderGeometry(1.2, 1.04, 1.16, 14), '#b9773f', [0, .6, 0], 'tub', root);
    for (const y of [.3, .92]) part(new T.CylinderGeometry(1.12 + y * .12, 1.1 + y * .12, .13, 14), '#e0b45c', [0, y, 0], 'hoop', root);
    for (const [x, y, z, r] of [[0, 1.2, .5, .5], [-.62, 1.16, .35, .42], [.62, 1.16, .4, .38], [-.55, 1.16, -.4, .44], [.5, 1.16, -.45, .46], [0, 1.14, -.6, .42]]) part(new T.IcosahedronGeometry(r, 2).scale(1, .72, 1), '#f4fbff', [x, y, z], 'foam', root);
    const towel = group(head, [0, HEAD + .8, -.05]);
    towel.rotation.x = -.1;
    part(brick(.66, .16, .5, .4), '#e2574c', [0, .06, 0], 'towel', towel);
    part(brick(.6, .14, .44, .4), '#fff6e4', [0, .2, 0], 'towel2', towel);
    duck = group(root, [.7, 1.42, .82]);
    part(new T.IcosahedronGeometry(.23, 1).scale(1, .75, 1.15), '#ffd24a', [0, 0, 0], 'duck', duck);
    part(new T.IcosahedronGeometry(.16, 1), '#ffd24a', [0, .24, .1], 'duck', duck);
    part(new T.BoxGeometry(.13, .07, .12), '#f0813a', [0, .21, .27], '', duck, { id: 'detail' });
  }
  if (['walk', 'stand', 'bring', 'pet'].includes(pose)) reach(0, .16, -.2, -.1);
  if (pose === 'carry') { reach(-.55, .1, -.9, -.6); bowl(); }
  if (pose === 'warm') reach(-1.15, .1, -.35, -.2);
  if (pose === 'tune') { reach(0, .16, -.2, -.1); arms[1].upper.rotation.set(-1.3, 0, -.1); arms[1].lower.rotation.x = -.3; }
  if (pose === 'read') {
    reach(-.55, .12, -1, -.4);
    // Leans back towards the face: the pages are for whoever reads, others see the cover.
    const book = group(held, [0, .6, .94]);
    book.rotation.x = -1.15;
    for (const s of [-1, 1]) {
      const half = group(book);
      half.rotation.z = s * .3;
      shape(new T.BoxGeometry(.5, .06, .7), '#d9573f', [s * .24, 0, 0], { to: half, id: 'p' + slot + 'cover' + s });
      shape(new T.BoxGeometry(.44, .12, .66), '#fff6e4', [s * .22, .09, -.06], { to: half, id: 'p' + slot + 'page' + s });
    }
  }
  const drinking = pose === 'drink' || pose === 'sip';
  const clinks = pose === 'toast' || pose === 'bring';
  let mug;
  if (drinking || clinks) {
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

  let spark; // where two mugs meet
  if (pose === 'toast' && !slot) {
    spark = group(root);
    for (let i = 0; i < 6; i++) shape(new T.BoxGeometry(.1, .1, .1), i % 2 ? '#fff6e4' : '#ffd95e', [Math.cos(i * TURN / 6) * .3, .42 + Math.sin(i * TURN / 6) * .2, Math.sin(i * TURN / 6) * .3], { to: spark, id: 'p' + slot + 'spark', flat: true });
    spark.visible = false;
  }
  let love;
  if (gesture === 'heart') {
    if (['phone', 'drink', 'sip', 'read', 'game', 'guitar', 'knit'].includes(pose)) held.visible = false;
    love = group(body, [0, 1.02, .95]);
    ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'].forEach((row, y) => [...row].forEach((c, x) => c === '#' && shape(new T.BoxGeometry(.105, .105, .1), y < 2 && x === 1 ? '#ff9a92' : '#e5484d', [(x - 3) * .1, (2.5 - y) * .1, 0], { to: love, id: 'p' + slot + 'love', flat: true })));
  }

  const low = ['focus', 'phone', 'laptop', 'code', 'read', 'game', 'knit', 'clean', 'water'].includes(pose);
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

  // A point seen from `root`, as the leaning body sees it.
  const inBody = at => {
    hips.updateMatrix(); body.updateMatrix();
    return point.set(...at).applyMatrix4(leaned.multiplyMatrices(hips.matrix, body.matrix).invert()).toArray();
  };

  // s: seconds. tick: goes up by one with every picture, for typing and chewing. few: only breathing and what they are busy with.
  // phase: how far through a step or a drink; rise: from 0 sitting to 1 standing. glance: which way the other one is.
  // meet: the point [x, y, z] from `root` where a hand or a mug goes. together: both are resting on the sofa. from: joints to come from, see view.js.
  // Gives back 2 while something moves quickly, 1 when this moment should be seen, else 0.
  function move({ s = 0, tick = 0, few = false, phase = 0, rise = null, glance = 0, together = false, meet = null } = {}) {
    const inward = slot ? -1 : 1; // towards the middle of the sofa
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
    for (const [i, { ribbon }] of ribbons.entries()) ribbon.rotation.z = Math.round(Math.sin(mine * TURN / 4 - i * .7) * 2) * .06;

    if (pose === 'sit' || pose === 'stretch') { // looks at the other one; now and then swings the feet or stretches
      hy = glance * hold(now, 2.2, 5.6, moving);
      hz = (slot ? .14 : -.14) + hy * -.12;
      hx = -.34;
      body.rotation.y = hy * .25;
      const kick = Math.round(Math.sin(s * TURN / 1.6) * 2) / 2 * hold(seldom, 12, 13.6, moving);
      if (!stands) legs.forEach((l, i) => { l.lower.rotation.x = (atDesk ? 1.4 : i ? .7 : 0) + (i ? -kick : kick) * .3; }); // one foot up
      const up = pose === 'stretch' ? hold(s % 6, 1.6, 3.6, moving, .4) : hold(seldom, 17, 18.3, moving, .4);
      hand(0, [.56 + up * .74, .02 + up * 1.23, .5 - up * .4], .2 + up * .3); // leans on both hands; stretching goes up and out, because straight up the short arms end in the hair
      hand(1, [-.56 - up * .74, .02 + up * 1.23, .5 - up * .4], .2 + up * .3);
      body.rotation.x = .1 - .1 * up; // further back the hood would go into the seat's
      hx -= .04 * up;
      if (up > .7) shut = true;
    }
    if (pose === 'stand') { // stops on a walk and looks round
      const look = hold(s % 7, 1.2, 3.4, moving, .5) - hold(s % 7, 4, 6, moving, .5);
      hx = -.3; hy = look * .4; hz = look * -.06;
      body.rotation.y = look * .12;
    }
    if (pose === 'rest') { // hugs the pillow; two on the sofa put their heads together
      hand(0, [.34, .34, 1.08]); hand(1, [-.34, .56, 1.08]);
      if (together) {
        root.position.x = -inward * .3;
        body.rotation.z = -inward * .18;
        hz = -inward * (slot ? .1 : .05); hy = inward * .06; hx = -.1;
      } else { hz = .2; hx = -.04; body.rotation.x = .04; }
      const peek = slot ? 0 : hold(now, 3.4, 5.4, moving);
      hy += peek * .4;
      shut = peek <= .5;
    }
    if (pose === 'focus') { // writes, stops to think, writes on
      const think = hold(now, 4.6, 6.7, moving), writes = think ? 0 : 1, x = -.4 + s % 2 / 2 * .28 * writes, z = .8 + tick % 2 * .05 * writes;
      body.rotation.x = .07 - think * .07;
      hx = -.2 - think * .08; hy = (slot ? .1 : -.1) + think * (slot ? -.2 : .3); hz = think * -.08;
      handOn(0, [.44, .5, .66], .9);
      if (think) hand(1, [-.42 + think * .1, .5 + think * .42, .75 - think * .15], 1); else handOn(1, [x, .55, z - .06], .8);
      pen.position.set(...(think ? [-.36, .5 + think * .4, .8] : [x + .02, .64, z + .1]));
      pen.rotation.set(-.35, 0, .3);
      eyes.low = think < .5 && !mood;
    }
    if (typing) { // types, reads what is there with a hand at the chin
      const reads = hold(now, 3.6, pose === 'code' ? 4.6 : 6, moving), key = reads > .2 ? -1 : tick % 2;
      body.rotation.x = .14 - reads * .12;
      hx = -.2 + (pose === 'code' && reads < .1 ? Math.floor(tick / 3) % 2 * .06 : 0); hz = reads * .1; // with music on, the head nods along
      handOn(0, [.22, .24 + (key === 1 ? .1 : 0), .54], .7);
      if (reads > .1) hand(1, [-.42 + reads * .2, .44 + reads * .42, .66 - reads * .02], .9); else handOn(1, [-.22, .24 + (key === 0 ? .1 : 0), .54], .7);
    }
    if (pose === 'sleep') { hx = .02; hz = inward * .3; body.rotation.z = inward * -.04; shut = true; }
    if (pose === 'out') { // ready to go, one foot ahead and a hand on the suitcase
      hips.position.y = .9;
      legs[0].upper.rotation.x = -.38; legs[0].lower.rotation.x = .08;
      legs[1].upper.rotation.x = .3; legs[1].lower.rotation.x = .3;
      body.rotation.x = .06;
      hy = -.25 + .4 * hold(now, 3, 5.2, moving); // looks round once more
      hand(0, [.98, .62, -.36], .2); hand(1, [-.5, .3, .42], .5);
    }
    if (pose === 'eat') { // lifts some noodles, eats them, then chews
      const time = s % 8, lift = hold(time, .4, 2.6, moving), chews = time > 3 && time < 6.4, y = .5 + lift * .56;
      lifted.position.set(-.1, y, 1 - lift * .02);
      noodles.scale.y = .5 + lift * .5;
      noodles.position.y = (1 - noodles.scale.y) * .3;
      body.rotation.x = .06 + lift * .04;
      hx = -.1 + (chews ? tick % 2 * .05 : 0); hz = chews ? .08 : 0;
      hand(0, [.42, .24, .74], .7); hand(1, [-.62, y + .36, .78], .9);
      if (lift > .5 || chews && time < 5) eyes.mood = 'happy';
    }
    if (pose === 'phone') { // sunk into the seat, scrolls, sometimes laughs
      const laugh = hold(now, 4.4, 6, moving, .2) > .5;
      body.rotation.x = -.14; hips.position.z = .12;
      hx = .04; hz = .06;
      if (laugh) { eyes.mood = 'happy'; head.position.y -= tick % 2 * PIXEL; }
      held.position.y = deskHeld[1] + .06;
      hand(0, [.27, .5, .84]); hand(1, [-.27, .5 + (tick % 5 ? 0 : .1), .84]);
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
    if (pose === 'pet') { // bends the knees and strokes the animal
      const time = phase * 4.6, there = hold(time, .15, 4, moving, .45), x0 = meet?.[0] ?? 1, seen = meet?.[3] ?? 1, i = Math.hypot(x0 - seen * .47, (meet?.[2] ?? 1)) < 1.4 ? (seen > 0 ? 0 : 1) : x0 > 0 ? 0 : 1, side = i ? -1 : 1;
      const strokes = Math.round(Math.sin(Math.max(0, time - .6) * TURN / 1.1) * 2) / 2;
      if (there) quick = 2;
      hips.position.y = .92 - .04 * there; // knees a little bent
      legs.forEach(l => { l.upper.rotation.x = -.3 * there; l.lower.rotation.x = .55 * there; });
      body.rotation.set(.06 * there, (x0 - side * .47) * .7 * there, 0);
      hy = (x0 - side * .47) * -.45 * there; hz = Math.sign(x0) * .14 * there; hx = -.2;
      hand(1 - i, [side * -.5, .16, .42], .5);
      const [x, y, z] = meet ?? [side * .3, 1.6, 1.1], [a, b, c] = inBody([x + strokes * .08, y + (1 - Math.abs(strokes)) * .06, z + strokes * .12]);
      hand(i, [side * .6 + (a - side * .6) * there, -.05 + (b + .05) * there, .2 + (c - .2) * there], .3);
      if (there > .5) eyes.mood = 'happy';
    }
    if (clinks) { // holds out the mug, clinks it, drinks and is happy
      const time = pose === 'toast' ? phase * 5.4 : 0, to = meet ?? [.4, 1.6, 1.2], i = to[0] > 0 ? 0 : 1, side = i ? -1 : 1;
      const out = hold(time, .35, 1.75, moving, .4), touch = hold(time, .95, 1.12, moving, .13), lift = hold(time, 2.4, 3.5, moving);
      hy = Math.max(-.28, Math.min(.28, Math.atan2(to[0], to[2]))) * (1 - lift) * (pose === 'toast' ? 1 : 0);
      hx = -.24 - lift * .06;
      body.rotation.x = .1 * out - .06 * lift;
      const at = inBody(to), far = Math.hypot(at[0], at[2]) || 1, stop = 1 - (.34 - touch * .17) / far, rest = [side * .3, .46, .74];
      const [x, y, z] = rest.map((v, axis) => v + ((axis === 1 ? at[1] : at[axis] * stop) - v) * out + ([0, .92, .8][axis] - v) * lift);
      mug.position.set(x, y, z);
      mug.rotation.x = -.55 * lift;
      hand(i, [x + side * .2, y - .02, z - .1], .6);
      hand(1 - i, [side * -(.42 - lift * .2), .24 + lift * .66, .56 + lift * .2], .6);
      if (time > .9 && time < 2.2 || time > 3.7) eyes.mood = 'happy';
      if (lift > .7) shut = true;
      if (spark) { spark.visible = time > 1.05 && time < 1.55; spark.position.set(...to); spark.scale.setScalar(time < 1.3 ? .8 : 1.25); }
    }
    if (pose === 'gym') { // two slow lifts, up and out, then a breath
      const time = s % 12, lift = Math.max(hold(time, .5, 2, moving, .45), hold(time, 3.6, 5.1, moving, .45)), curl = Math.max(hold(time, .1, 2.6, moving, .4), hold(time, 3.2, 5.7, moving, .4));
      const x = .66 + curl * .16 + lift * .42, y = -.02 + curl * .72 + lift * .66, z = .16 + curl * .34 - lift * .34;
      hand(0, [x, y, z], .15); hand(1, [-x, y, z], .15);
      legs.forEach((l, i) => { l.upper.rotation.z = (i ? -1 : 1) * .16; });
      hips.position.y = .9 - (curl - lift) * .05;
      hx = -.2 - lift * .08;
      if (lift > .5) eyes.mood = 'happy';
    }
    if (pose === 'yoga') { // feet wide, arms out, bends to one side and then the other
      const time = s % 14, left = hold(time, 1, 5, moving, .8), right = hold(time, 8, 12, moving, .8), lean = left - right, bent = Math.abs(lean);
      legs.forEach((l, i) => { l.upper.rotation.z = (i ? -1 : 1) * .5; });
      hips.position.y = .84;
      hips.rotation.z = lean * -.1; body.rotation.z = lean * -.42;
      hand(0, [1.36, .84 + (lean < 0 ? bent * .42 : 0), .1], .1); hand(1, [-1.36, .84 + (lean > 0 ? bent * .42 : 0), .1], .1);
      hz = lean * -.1; hx = -.14;
      if (bent > .5) shut = true;
    }
    if (pose === 'music') { // eyes shut, sways from side to side, taps a foot
      const sway = hold(s % 6, 0, 2.7, moving, .4) * 2 - 1;
      body.rotation.z = sway * .08; hz = sway * .14; hx = -.24;
      hand(0, [.3, .3, .72], .6); hand(1, [-.3, .3, .72], .6);
      if (!stands) legs[0].lower.rotation.x = (atDesk ? 1.4 : .5) - (tick % 4 < 2 ? .16 : 0);
      shut = s % 12 < 10; eyes.mood = 'happy';
      notes.forEach((note, i) => { const t = (s / 3 + i * .5) % 1; note.position.set((i ? 1 : -1) * 1.25 + sway * .1, 2.7 + Math.round(t * 8) * .12, .3); note.visible = t < .85; });
    }
    if (pose === 'knit') { // the needles take turns; now and then holds it up to look
      const shows = hold(s % 18, 13, 16, moving), click = tick % 2;
      needles.forEach((needle, i) => { needle.position.set((i ? 1 : -1) * .2, .62 + (click === i ? .08 : 0) * (1 - shows), .84); needle.rotation.z = (i ? -1 : 1) * (-.75 + (click === i ? .16 : 0)); });
      held.position.set(deskHeld[0], deskHeld[1] + shows * .3, deskHeld[2]);
      hand(0, [.4, .58 + shows * .3 + (click ? .06 : 0) * (1 - shows), .72], .8); hand(1, [-.4, .58 + shows * .3 + (click ? 0 : .06) * (1 - shows), .72], .8);
      hx = -.16 - shows * .06; hz = shows * .1;
      if (shows > .5) { eyes.low = false; eyes.mood = 'happy'; }
    }
    if (pose === 'nap') { // breathes slowly; two letters float up
      body.rotation.x = .3; hx = -.1; hz = -.5; hy = .3; shut = true;
      handOn(0, [.5, .62, .62], .9); handOn(1, [.05, .3, .8], .9);
      const t = s / 4 % 1;
      letters.position.set(slot ? 1.05 : -.95, 3 + Math.round(t * 6) * .1, .7); letters.visible = t < .8;
    }
    if (pose === 'draw') { // a few strokes, then steps back to look
      const look = hold(s % 12, 6, 9, moving), paints = 1 - look, x = 1 + (tick % 3 - 1) * .16 * paints - look * .2, y = 1.62 + (tick % 2 ? .1 : -.06) * paints - look * .5;
      hy = .5 - look * .15; hx = -.16; hz = look * -.12;
      body.rotation.y = .25;
      hand(1, [-.44, .34, .62], .7);
      const at = [x, y, .62 + look * .1];
      hand(0, inBody([at[0] - .14, at[1] - .04, at[2] - .02]), .5);
      brush.position.set(at[0], at[1] + .03, at[2] + .02);
      brush.rotation.set(-.3, -2.5, 0);
      if (look > .5) eyes.mood = 'happy';
    }
    if (pose === 'clean') { // three strokes, then rests on the broom
      const time = s % 10, rests = hold(time, 6.2, 9.2, moving, .5), way = [[0, 0], [.5, 1], [1.2, 1], [1.7, 0], [2.4, 0], [2.9, 1], [3.6, 1], [4.1, 0], [4.8, 0], [5.3, 1], [6, 1], [6.5, 0]];
      const swing = (track(time, way, moving) * 2 - 1) * (1 - rests), foot = [swing * .55 - rests * .1, 0, .98 - rests * .15];
      broom.position.set(...foot);
      broom.rotation.set(-.34 + rests * .24, 0, swing * .24);
      const grip = h => { broom.updateMatrix(); return inBody(new T.Vector3(0, h, 0).applyMatrix4(broom.matrix).toArray()); };
      body.rotation.set(.12 * (1 - rests), swing * -.2, 0);
      hand(0, grip(1.95), .5); hand(1, grip(1.5), .5);
      hy = swing * .18; hx = -.12 - rests * .12;
      dust.visible = swing > .5; dust.position.set(foot[0] + .55, 0, foot[2] + .1);
      if (rests > .5) { eyes.low = false; eyes.mood = 'happy'; }
    }
    if (pose === 'game') { // presses away, leans into a turn, wins now and then
      const turn = hold(s % 10, 2, 3.4, moving) - hold(s % 10, 4.6, 5.8, moving), wins = hold(s % 20, 15, 17, moving), press = tick % 2 * .05 * (1 - wins);
      body.rotation.set(.1 - wins * .08, 0, turn * -.12);
      pad.position.set(0, .52 + wins * .34, .84);
      pad.rotation.set(.75 - wins * .3, 0, turn * -.3);
      hand(0, [.46, .46 + wins * .34 + press, .74], .8); hand(1, [-.46, .46 + wins * .34 + .05 - press, .74], .8);
      hz = turn * -.1; hx = -.2 - wins * .1;
      if (wins > .5) { eyes.low = false; eyes.mood = 'happy'; }
    }
    if (pose === 'guitar') { // strums, sways with the beat, changes the chord
      const beat = tick % 4, chord = hold(s % 8, 4, 7.6, moving) * .22, sway = hold(s % 4, 0, 1.7, moving, .3) - .5;
      hand(1, [-.36, .5 - (beat % 2) * .3, .98], 1.1);
      hand(0, [.62 + chord, .52 + chord * .3, .82], .7);
      body.rotation.z = sway * .07;
      hz = sway * .16; hx = -.18; hy = .12;
      if (s % 16 > 8) { shut = shut || s % 16 < 12; eyes.mood = 'happy'; }
    }
    if (pose === 'water') { // tips the can, then straightens up
      const time = s % 9, pours = hold(time, 1, 6, moving, .5);
      const at = [0, 1.3 + pours * .16, .78];
      can.position.set(...at);
      can.rotation.x = pours * .62;
      hand(1, inBody([at[0], at[1] + .3, at[2] - .16]), .5);
      hand(0, inBody([at[0] + .3, at[1] - .06, at[2] - .1]), .6);
      drops.visible = pours > .9;
      drops.position.set(at[0] + .72, at[1] - .3 - tick % 3 * .06, at[2] + .54);
      body.rotation.x = .1 + pours * .08; hx = -.12;
      if (pours < .5) { eyes.low = false; eyes.mood = 'happy'; }
    }
    if (pose === 'bath') { // sinks a little deeper, eyes shut, while the duck bobs
      hips.position.y = .5 - hold(s % 16, 8, 14, moving, .8) * .12;
      hx = -.2; hz = hold(s % 16, 3, 7, moving, .6) * .12;
      if (s % 16 > 8 && s % 16 < 14.8) shut = true;
      eyes.mood = 'happy';
      duck.position.y = 1.42 + (Math.floor(s / 1.2) % 2) * PIXEL;
      duck.rotation.y = .5 + hold(s % 12, 4, 9, moving, .8) * .9;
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
    if (['walk', 'carry', 'bring'].includes(pose) && rise === null) {
      // six pictures for two steps: lowest when a foot lands, highest when the legs pass
      const at = Math.round(phase * 6) / 6, step = Math.sin(at * TURN), pass = Math.cos(at * TURN);
      legs.forEach((l, i) => {
        const back = i ? -step : step, swings = Math.max(0, i ? -pass : pass);
        l.upper.position.y = 0;
        l.upper.rotation.x = -back * .6 - swings * .35;
        l.lower.rotation.x = .06 + swings * 1.04;
        if (pose === 'walk' || pose === 'bring' && i) {
          arms[i].upper.rotation.set(back * .75, 0, (i ? -1 : 1) * .16);
          arms[i].lower.rotation.set(-.3 - Math.max(0, -back) * .5, 0, 0);
        }
      });
      if (pose === 'bring') { mug.position.set(.3, .46, .74); hand(0, [.48, .44, .64], .6); }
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
    if (gesture === 'wave' && pose !== 'sleep') { // the arm people see first, wide enough to stay clear of the big head
      const i = 1 - slot % 2, side = slot ? 1 : -1;
      hand(i, [side * 1.42, 1.34 + Math.round(Math.sin(s * TURN * 1.3)) * .12, .3], .1);
      hx = -.2; hz = side * .16; body.rotation.z = side * .1;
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
