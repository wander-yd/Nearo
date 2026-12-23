// The two people and the cat. Looks and poses are separate: a look picks the
// hair and colours, a pose turns the same joints.
import { T, shape, soft, group, joinParts, dice } from './shapes.js';
import { shirts } from './places.js';

const SKIN = '#fbd3ac';
const HEAD = .86; // height of the middle of the head above the neck
const TURN = Math.PI * 2, brass = '#efb552';
const PIXEL = 1 / 12.4; // breathing moves by whole pixels, so nothing shimmers
const lighter = (colour, by) => '#' + new T.Color(colour).lerp(new T.Color('#ffffff'), by).getHexString();

// The cap of hair: a rough ball with an opening for the face. pixels.js draws the fringe edge.
function hairCap(short, roll) {
  const ball = new T.IcosahedronGeometry(1.03, 3), p = ball.attributes.position, out = [], rough = {};
  const jitter = (...v) => (rough[v.map(n => n.toFixed(3)).join()] ??= 1 + roll() * .07);
  for (let i = 0; i < p.count; i += 3) {
    const middle = axis => (p.getComponent(i, axis) + p.getComponent(i + 1, axis) + p.getComponent(i + 2, axis)) / 3;
    const x = middle(0), y = middle(1), front = middle(2) > .12;
    if (front && y < (short ? .48 + .06 * Math.sin(x * 9) : .5) && Math.abs(x) < .93) continue;
    if (!front && y < (short ? -.45 : -.6)) continue;
    for (let j = i; j < i + 3; j++) {
      const k = jitter(p.getX(j), p.getY(j), p.getZ(j));
      out.push(p.getX(j) * k * 1.03, p.getY(j) * k * .95, p.getZ(j) * k);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(out, 3));
  return g;
}

// slot is the seat (0 or 1). look: { hair: 'short' | 'long', shirt: 0-3 }, hairColours: [base, highlight].
// pose: sit, focus, rest, eat, phone or laptop.
export function person(slot, look, hairColours, pose, atDesk = false) {
  const [hair, highlight] = hairColours, top = shirts[look.shirt], trim = lighter(top, .22);
  const pants = look.hair === 'short' ? '#4a628c' : '#e9d9b8', shoes = '#8a5238';
  const roll = dice(11 + slot), root = new T.Group();
  const part = (geometry, colour, at, name, to, options) => shape(geometry, colour, at, { to, id: 'p' + slot + name, ...options });

  const body = group(root, [0, .92, 0]);
  part(new T.CylinderGeometry(.43, .62, 1.05, 9), top, [0, .5, 0], 'top', body);
  part(new T.CylinderGeometry(.6, .55, .16, 9), trim, [0, 0, 0], 'hem', body);
  part(new T.TorusGeometry(.38, .14, 5, 9), trim, [0, .98, -.04], 'hood', body).rotation.x = Math.PI / 2 - .12;
  for (const s of [-1, 1]) part(new T.BoxGeometry(.07, .3, .05), '#fff6e4', [s * .13, .76, .5], '', body, { id: 'detail' }).rotation.x = -.17;

  // head and hair
  const head = group(body, [0, .98, 0]);
  head.scale.setScalar(.88);
  const face = new T.IcosahedronGeometry(.93, 3);
  face.scale(1.02, .9, .94);
  part(face, SKIN, [0, HEAD, 0], 'head', head, { keepNormals: true });
  for (const s of [-1, 1]) part(new T.IcosahedronGeometry(.17, 0), SKIN, [s * .95, HEAD - .12, 0], 'ear' + s, head);
  const short = look.hair === 'short';
  part(hairCap(short, roll), hair, [0, HEAD + .03, -.02], 'hair', head);
  const lock = (x, y, z, length, width, tiltX, tiltZ, name = 'hair') => {
    const g = new T.ConeGeometry(width, length, 5);
    g.scale(1, 1, .55);
    g.translate(0, -length / 2, 0);
    const mesh = part(g, hair, [x, HEAD + y, z], name, head);
    mesh.rotation.set(tiltX, 0, tiltZ);
  };
  if (short) {
    [-.62, -.3, .04, .36, .66].forEach((x, i) => lock(x, .76, .72 - .5 * x * x, .36 + (i % 2) * .08, .24, -.45, x * .4 + (i % 2 ? -.18 : .12)));
    lock(.05, 1.36, -.05, .5, .17, 0, .5);
    for (const s of [-1, 1]) lock(s * .93, .35, .22, .72, .22, -.05, s * .08);
  } else {
    [-.68, -.4, -.13, .15, .42, .7].forEach(x => lock(x, .8, .76 - .55 * x * x, .36, .24, -.45, x * .25));
    const back = new T.CylinderGeometry(.98, .8, 2, 9, 2, false, Math.PI * .5, Math.PI);
    back.scale(1.06, 1, .75);
    part(back, hair, [0, HEAD - .75, -.12], 'hairback', head);
    for (const s of [-1, 1]) lock(s * .93, .45, .2, 2, .27, -.04, s * -.02, 'lock' + s);
  }

  // where the face pixels go: points on the surface of the head
  const marks = [];
  const mark = (kind, x, y, z = .874 * Math.sqrt(Math.max(0, 1 - (x / .95) ** 2 - (y / .837) ** 2))) => {
    const o = new T.Object3D();
    o.position.set(x, HEAD + y, z);
    head.add(o);
    marks.push([kind, o]);
  };
  for (const s of [-1, 1]) { mark('eye', s * .35, -.04); mark('cheek', s * .58, -.24); }
  mark('mouth', 0, -.27);
  mark('shine', -.3, .8, .5);

  // arms and legs, each with a second joint
  const limb = (x, y) => { const upper = group(body, [x, y, 0]); return { upper, lower: group(upper) }; };
  const arms = [1, -1].map(s => {
    const a = limb(s * .47, .84);
    a.lower.position.y = -.45;
    part(new T.CylinderGeometry(.17, .19, .5, 6), top, [0, -.22, 0], 'arm' + s, a.upper);
    part(new T.CylinderGeometry(.19, .21, .4, 6), top, [0, -.17, 0], 'arm' + s, a.lower);
    part(new T.IcosahedronGeometry(.18, 1), SKIN, [0, -.45, 0], 'hand' + s, a.lower);
    return a;
  });
  for (const s of [1, -1]) {
    const l = limb(s * .27, 0);
    l.lower.position.y = -.42;
    part(new T.CylinderGeometry(.24, .22, .48, 6), pants, [0, -.2, 0], 'leg' + s, l.upper);
    part(new T.CylinderGeometry(.21, .2, .38, 6), pants, [0, -.13, 0], 'leg' + s, l.lower);
    part(new T.BoxGeometry(.38, .22, .56), shoes, [0, -.39, .08], 'shoe' + s, l.lower);
    l.upper.rotation.x = -1.45;
    l.lower.rotation.x = 1.4;
  }
  const reach = (upper, out, lower, inward) => arms.forEach((a, i) => {
    const s = i ? -1 : 1;
    a.upper.rotation.set(upper, 0, s * out);
    a.lower.rotation.set(lower, 0, s * inward);
  });

  // what they hold
  const held = group(body), prop = (geometry, colour, at, name, options) => shape(geometry, colour, at, { to: held, id: 'p' + slot + name, ...options });
  let spoon;
  if (atDesk) held.position.set(0, .2, .12); // on the desk instead of on their lap
  if (pose === 'sit') reach(-.35, .12, -.75, -.75);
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
  if (pose === 'phone') {
    reach(-.55, .1, -1.35, -.75);
    prop(new T.BoxGeometry(.36, .58, .07), '#7fc4dc', [0, .6, .86], 'phone').rotation.x = -.35;
  }
  if (pose === 'eat') {
    reach(-.55, .1, -.9, -.6);
    prop(new T.CylinderGeometry(.42, .24, .32, 9), '#c85a4a', [.05, .36, .78], 'bowl');
    prop(new T.IcosahedronGeometry(.36, 1).scale(1, .5, 1), '#fff6e4', [.05, .5, .78], 'rice');
    spoon = prop(new T.BoxGeometry(.06, .5, .06), '#c79a6a', [-.17, .72, .9], 'spoon', { own: true });
    spoon.rotation.z = .5;
  }

  const low = ['focus', 'phone', 'laptop'].includes(pose);
  const eyes = { shut: false, low };
  // t runs from 0 to 1 over one breath
  function move(t) {
    const b = Math.sin(t * TURN);
    head.rotation.set(pose === 'rest' ? -.2 : low ? -.16 : -.26, 0, pose === 'rest' ? .1 : 0);
    head.position.y = .98 - (b > 0 ? 0 : PIXEL * .99);
    if (pose === 'laptop') {
      const k = Math.round(Math.sin(t * 12 * Math.PI)) * .09;
      arms[0].lower.rotation.x = -.75 + k;
      arms[1].lower.rotation.x = -.75 - k;
    }
    if (pose === 'eat') {
      const up = Math.max(0, b);
      arms[1].upper.rotation.x = -.55 - up * .6;
      arms[1].lower.rotation.x = -.9 - up * .7;
      spoon.position.y = .72 + up * .45;
    }
    eyes.shut = pose === 'rest' || pose === 'eat' || (t > .45 && t < .5);
  }
  move(0);
  joinParts(root);
  return { root, move, head, headAt: [0, HEAD, 0], marks, eyes, hair, highlight };
}

// The cat keeps you company while your friend is away: a grey and white one that
// always carries a slice of toast with sauce. It sleeps while you focus.
export function cat(slot, asleep) {
  const grey = '#8f8580', white = '#f6efe6', root = new T.Group(), body = group(root, [0, .8, .1]);
  const part = (geometry, colour, at, name, to = body, options) => shape(geometry, colour, at, { to, id: 'c' + slot + name, ...options });
  const ball = (x, y, z) => new T.IcosahedronGeometry(1, 2).scale(x, y, z);
  part(ball(.62, .46, .8), white, [0, .4, -.1], 'body');
  part(ball(.5, .42, .5), grey, [.16, .46, -.4], 'body');
  for (const s of [-1, 1]) part(ball(.17, .13, .24), white, [s * .28, .12, .68], 'paw' + s);
  // the toast, held by two straps
  for (const z of [-.42, .12]) part(new T.BoxGeometry(1.22, .5, .1), '#6a4636', [0, .56, z], 'strap');
  part(new T.BoxGeometry(1.12, .24, 1.0), '#d9954f', [0, .95, -.16], 'toast');
  part(new T.BoxGeometry(1.0, .04, .88), '#f0c98a', [0, 1.08, -.16], 'crumb');
  part(new T.BoxGeometry(.8, .06, .66), '#7a3420', [0, 1.11, -.16], 'sauce');
  part(new T.BoxGeometry(.16, .2, .05), '#7a3420', [.2, 1.0, .36], 'sauce');
  part(ball(.15, .11, .13), '#fbe9c4', [.18, 1.18, -.26], 'butter');

  const head = group(body, [0, asleep ? .5 : .66, .78]);
  part(ball(.54, .43, .44), white, [0, 0, 0], 'head', head);
  for (const s of [-1, 1]) {
    part(ball(.3, .25, .32), grey, [s * .27, .2, .08], 'patch', head);
    part(new T.ConeGeometry(.18, .32, 4), grey, [s * .32, .46, 0], 'ear', head).rotation.z = s * -.2;
    part(new T.ConeGeometry(.09, .18, 4), '#e0a09a', [s * .31, .43, .1], 'inner', head).rotation.z = s * -.2;
    part(new T.BoxGeometry(.17, asleep ? .05 : .1, .05), '#2e1a20', [s * .22, .04, .43], '', head, { id: 'detail' });
  }
  part(new T.BoxGeometry(.08, .06, .05), '#b8695c', [0, -.05, .45], '', head, { id: 'detail' });
  part(ball(.12, .12, .12), brass, [0, -.42, .3], 'bell', head);
  const tail = group(body, [0, .35, -.8]);
  part(new T.CylinderGeometry(.13, .11, .8, 6), grey, [0, .4, 0], 'tail', tail);
  if (asleep) { tail.rotation.set(-.2, 0, -1.4); tail.position.set(-.35, .15, -.5); }
  function move(t) {
    const b = Math.sin(t * TURN);
    head.position.y = (asleep ? .5 : .66) - (b > 0 ? 0 : PIXEL * .99);
    if (!asleep) tail.rotation.z = Math.round(b * 2) * .14;
  }
  move(0);
  joinParts(root);
  return { root, move };
}
