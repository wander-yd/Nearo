// What people can wear besides the first hoodie: hairstyles, clothes, ears on the hood, and things on
// the head and around the neck. people.js puts them on. Its part(shape, colour, at, name, to) makes one piece.
import { T, group } from './shapes.js';

export const HEAD = .86; // height of the middle of the head above the neck
const TURN = Math.PI * 2, INK = '#2e1a20', CREAM = '#fff6e4', TIE = '#c8453a', DENIM = '#4f6f9c';
const ball = (x, y, z) => new T.IcosahedronGeometry(1, 2).scale(x, y, z);

// Part of a ball around the head: only the triangles whose middle passes `keep`. rough makes it uneven.
export function cap(size, detail, rough, roll, keep) {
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
// Loose hair, with an opening for the face that closes towards the ears, so no skin shows at the
// temples from the side. The opening starts low, just above the eyes: the camera looks down on people,
// so a higher one shows a big forehead. pixels.js draws the fringe edge.
const temple = (x, z, line) => line - Math.max(0, Math.atan2(Math.abs(x), z) - .8) * 1.45;
export const looseCap = (short, roll, size = 1.03, rough = .07, line = .38) => cap(size, 3, rough, roll, (x, y, z) => (z > .12
  ? y >= Math.min(short ? line - .02 + .06 * Math.sin(x * 9) : line, temple(x, z, line))
  : y >= (short ? -.45 : -.6)));

// ---- hair. lock(x, y, z, length, width, tiltX, tiltZ, name): one pointed strand on the head.
// lift: how much higher the fringe ends than usual. covered: under a hood only the front shows, and long ends fall over the shoulders. hat: something sits on top.
export function hairstyle(kind, { part, lock, head, hair, roll, covered, hat, lift = 0 }) {
  const puff = (x, y, z, size, name = 'hair', colour = hair) => part(ball(...size), colour, [x, HEAD + y, z], name, head);
  const back = (height, low) => part(new T.CylinderGeometry(.98, low, height, 9, 2, false, Math.PI * .5, Math.PI).scale(1.06, 1.05, .94), hair, [0, HEAD - height / 2 + .15, -.1], 'hairback', head);
  const sides = (length, width) => { for (const s of [-1, 1]) lock(s * .95, .28, .26, length, width, -.04, s * .02, 'lock' + s); };

  if (kind === 'curly') {
    part(looseCap(false, roll, covered ? 1.03 : 1.04, covered ? .04 : .1, .38 + lift), hair, [0, HEAD + .05, -.05], 'hair', head);
    if (covered) { for (const x of [-.42, -.14, .14, .42]) puff(x, .5 + lift, .74 - .5 * x * x, [.18, .17, .12]); return; }
    for (let i = 0; i < 16; i++) { const a = 1 + i * (TURN - 2) / 15; puff(Math.sin(a) * .98, [.05, -.35, hat ? .2 : .4][i % 3], Math.cos(a) * .92, [.36, .34, .36]); }
    if (hat) return;
    for (let i = 0; i < 9; i++) { const a = i * TURN / 9; puff(Math.sin(a) * .62, .86 + i % 2 * .1, Math.cos(a) * .55 - .08, [.36, .32, .36]); }
    puff(0, 1.05, -.05, [.42, .3, .42]);
    return;
  }
  part(looseCap(false, roll, 1.03, .04, .38 + lift), hair, [0, HEAD + .03, -.02], 'hair', head);
  if (covered) {
    if (kind === 'twin') for (const s of [-1, 1]) lock(s * .74, .45, .5, 1.9, .25, -.04, s * -.02, 'lock' + s);
    if (kind === 'braids') for (const s of [-1, 1]) for (let i = 0; i < 5; i++) puff(s * (.76 - i * .02), -.42 - i * .27, .52 + i * .01, [.22, .19, .2], 'braid' + s + i);
  } else (kind === 'bob' ? [-.3, .04, .36] : [-.62, -.3, .04, .36, .66]).forEach((x, i) => lock(x, .68 + lift, .78 - .52 * x * x, .34, .24, -.45, x * .3 + (i % 2 ? -.12 : .08)));
  if (kind === 'braids') for (const s of [-1, 1]) puff(s * .7, covered ? -1.66 : -1.36, covered ? .58 : .5, [.13, .09, .13], 'tie', TIE);
  if (covered) return;

  if (kind === 'bob') {
    back(1.15, 1.04);
    for (const s of [-1, 1]) part(new T.BoxGeometry(.3, 1.2, .62), hair, [s * .98, HEAD - .28, .08], 'lock' + s, head).rotation.z = s * .06;
  }
  if (kind === 'pony') { // lower when a hat needs the room
    const down = hat ? .45 : 0;
    back(.6, .8);
    sides(.95, .18);
    puff(0, .72 - down, -1.02, [.2, .2, .2], 'tie', TIE);
    puff(0, .5 - down, -1.32, [.36, .42, .32], 'tail');
    puff(.05, -.05 - down, -1.36, [.33, .62, .27], 'tail');
    lock(.08, -.35 - down, -1.32, .7, .25, .1, -.12, 'tail');
  }
  if (kind === 'twin') {
    const down = hat ? .2 : 0;
    back(.6, .8);
    for (const s of [-1, 1]) {
      puff(s * 1.04, .42 - down, -.12, [.16, .18, .18], 'tie', TIE);
      puff(s * 1.3, .22 - down, -.12, [.3, .34, .3], 'tail' + s);
      puff(s * 1.38, -.3 - down, -.1, [.27, .56, .27], 'tail' + s);
      lock(s * 1.38, -.55 - down, -.08, .75, .22, 0, s * .06, 'tail' + s);
    }
  }
  if (kind === 'bun') { // on top, or at the back under a hat
    const [y, z] = hat ? [-.1, -1.12] : [1.18, -.2];
    back(.55, .8);
    sides(.85, .13);
    puff(0, y, z, [.42, .36, .42], 'bun');
    if (!hat) part(new T.TorusGeometry(.33, .07, 5, 10), TIE, [0, HEAD + .97, -.17], 'tie', head).rotation.x = Math.PI / 2;
  }
  if (kind === 'braids') {
    back(.7, .85);
    for (const s of [-1, 1]) {
      [[.95, -.3, .1, .23], [.9, -.62, .26, .22], [.8, -.93, .42, .21], [.72, -1.2, .5, .19]].forEach(([x, y, z, size], i) => puff(s * x, y, z, [size, size * .92, size], 'braid' + s + i));
      lock(s * .69, -1.4, .54, .3, .13, 0, 0, 'braid' + s);
    }
  }
}

// ---- clothes without a hood. white: the cloth itself is white, so its pattern is not.
export function clothes(kind, { part, body, top, trim, white, stands }) {
  const pattern = white ? '#8fa3c4' : CREAM;
  // the trunk narrows towards the neck; band() is a ring that lies on it
  const wide = y => .62 - .19 * (y + .025) / 1.05;
  const band = (y, height, colour, name, out = .015) => part(new T.CylinderGeometry(wide(y + height / 2) + out, wide(y - height / 2) + out, height, 9), colour, [0, y, 0], name, body);
  const pixel = (size, colour, at) => part(new T.BoxGeometry(size, size, .05), colour, at, '', body, { id: 'detail' });

  if (kind === 'sweater') part(new T.CylinderGeometry(.36, .44, .3, 9), trim, [0, 1.02, 0], 'neck', body);
  else part(new T.TorusGeometry(.36, .08, 5, 9), kind === 'overalls' ? '#f6efe2' : trim, [0, .98, -.04], 'neck', body).rotation.x = Math.PI / 2 - .12;

  if (kind === 'sweater') { band(.5, .13, pattern, 'knit'); band(.66, .06, pattern, 'knit2'); }
  if (kind === 'stripes') for (const y of [.2, .46, .72]) band(y, .12, pattern, 'stripe' + y);
  if (kind === 'overalls') {
    band(.18, .36, DENIM, 'denim', .03);
    part(new T.BoxGeometry(.56, .42, .1), DENIM, [0, .5, .5], 'bib', body).rotation.x = -.17;
    for (const s of [-1, 1]) {
      part(new T.BoxGeometry(.13, .5, .08), DENIM, [s * .24, .82, .42], 'strap' + s, body).rotation.x = -.35;
      pixel(.09, '#efc760', [s * .22, .66, .54]);
    }
  }
  if (kind === 'cardigan') { // open over a pale shirt
    part(new T.CylinderGeometry(.42, .6, 1.02, 9, 1, true, -.36, .72).scale(1.05, 1, 1.09), white ? '#c9a98c' : '#fbf2e2', [0, .5, 0], 'inner', body);
    for (const y of [.22, .44, .66]) pixel(.08, '#8a5238', [.24, y, .56 - y * .14]);
  }
  if (kind === 'dress') { // the skirt hangs, or lies over the lap
    const [low, high, wideLow, at] = stands ? [-.59, .03, .92, 0] : [-.04, .32, .74, .16], deep = stands ? 1 : 1.05;
    part(new T.CylinderGeometry(.6, wideLow, high - low, 10).scale(1, 1, deep), top, [0, (low + high) / 2, at], 'skirt', body);
    part(new T.CylinderGeometry(wideLow + .01, wideLow + .03, .08, 10).scale(1, 1, deep), white ? '#e8a9a9' : CREAM, [0, low + .02, at], 'frill', body);
    for (const s of [-1, 1]) part(new T.ConeGeometry(.13, .24, 4), white ? '#e8a9a9' : CREAM, [s * .13, .88, .48], 'collar', body).rotation.z = s * Math.PI / 2;
  }
}

// ---- one ear on the hood; s: which side. Cat ears are in people.js.
export const beasts = ['bear', 'bunny', 'frog', 'fox'];
export function hoodEar(kind, s, { part, ear, colour, inner }) {
  if (kind === 'bear') {
    part(ball(.3, .3, .2), colour, [.04 * s, .05, 0], 'catear' + s, ear);
    part(ball(.17, .17, .1), inner, [.04 * s, .05, .15], 'catin' + s, ear);
  }
  if (kind === 'bunny') {
    part(ball(.21, .62, .15), colour, [-.1 * s, .42, 0], 'catear' + s, ear);
    part(ball(.1, .42, .08), inner, [-.1 * s, .4, .12], 'catin' + s, ear);
  }
  if (kind === 'frog') { // its eyes
    part(ball(.29, .29, .27), colour, [.02 * s, .05, .08], 'catear' + s, ear);
    part(ball(.17, .17, .1), '#fffaf0', [.02 * s, .08, .3], 'catin' + s, ear);
    part(new T.BoxGeometry(.11, .15, .05), INK, [.02 * s, .08, .41], '', ear, { id: 'detail' });
  }
  if (kind === 'fox') {
    const point = (size, height, thick) => new T.ConeGeometry(size, height, 4).rotateY(Math.PI / 4).scale(1, 1, thick);
    part(point(.36, .78, .6), colour, [0, .26, 0], 'catear' + s, ear);
    part(point(.16, .3, .7), '#40373b', [0, .5, 0], 'cattip' + s, ear);
    part(point(.19, .4, .4), '#fff1dc', [0, .16, .15], 'catin' + s, ear);
  }
}

// ---- things on the head, which a hood would cover
export function headwear(kind, { part, head, roll }) {
  if (kind === 'beanie') {
    part(cap(1.18, 7, 0, roll, (x, y) => y > .42), '#c8604a', [0, HEAD + .1, -.04], 'hat', head);
    part(new T.CylinderGeometry(1.08, 1.13, .26, 14), '#e8a27e', [0, HEAD + .56, -.04], 'hatband', head);
    part(ball(.2, .2, .2), '#fff1dc', [0, HEAD + 1.3, -.04], 'bobble', head);
  }
  if (kind === 'beret') {
    const hat = group(head, [.12, HEAD + .84, -.1]);
    hat.rotation.z = -.22;
    part(new T.IcosahedronGeometry(1, 3).scale(1.12, .34, 1.02), '#a8483f', [0, .06, 0], 'hat', hat);
    part(new T.CylinderGeometry(.05, .06, .2, 5), '#a8483f', [0, .44, 0], 'hat', hat);
  }
  if (kind === 'straw') {
    part(new T.CylinderGeometry(1.5, 1.56, .09, 16), '#e6c478', [0, HEAD + .62, -.05], 'hatrim', head);
    part(new T.CylinderGeometry(.74, .9, .56, 12), '#e6c478', [0, HEAD + .92, -.05], 'hat', head);
    part(new T.CylinderGeometry(.89, .93, .18, 12), '#c8604a', [0, HEAD + .74, -.05], 'hatband', head);
  }
  if (kind === 'flower') {
    for (let i = 0; i < 5; i++) part(ball(.13, .13, .08), '#ffd3dc', [.72 + Math.cos(i * TURN / 5) * .15, HEAD + .56 + Math.sin(i * TURN / 5) * .15, .66], 'flower', head);
    part(ball(.09, .09, .06), '#efb552', [.72, HEAD + .56, .75], 'pollen', head);
  }
  if (kind === 'bow') {
    for (const s of [-1, 1]) part(new T.ConeGeometry(.28, .46, 4).scale(1, 1, .6), '#d9697c', [s * .24, HEAD + 1.1, .1], 'bow' + s, head).rotation.z = s * Math.PI / 2;
    part(ball(.12, .13, .12), '#b84a60', [0, HEAD + 1.1, .14], 'knot', head);
  }
}
export function glasses(part, head, up = 0) {
  for (const s of [-1, 1]) part(new T.TorusGeometry(.27, .022, 4, 14), '#8a4a3a', [s * .34, HEAD - .07 + up, .88], '', head, { id: 'detail' });
  part(new T.BoxGeometry(.2, .05, .04), '#4a3a34', [0, HEAD - .03 + up, .95], '', head, { id: 'detail' });
}
export function scarf(part, body) {
  part(new T.TorusGeometry(.47, .19, 6, 11), '#c8453a', [0, 1, .02], 'scarf', body).rotation.x = Math.PI / 2;
  part(new T.BoxGeometry(.28, .62, .12), '#c8453a', [.26, .62, .54], 'scarfend', body).rotation.set(-.15, 0, .06);
  part(new T.BoxGeometry(.3, .1, .14), '#fff1dc', [.27, .4, .58], 'fringe', body).rotation.set(-.15, 0, .06);
}
