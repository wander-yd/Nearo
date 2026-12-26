// The animals that keep you company while your friend is away. pets.js lists what each one can wear.
// Every animal takes: slot, the seat (0 or 1); asleep, while you focus; plans, what the friend said they
// would do before they left (sleep or out); style, { coat, load, wear }.
// A nightcap or a travel hat takes the place of the animal's own things.
import { T, shape, brick, group, joinParts } from './shapes.js';
import { hold } from './motion.js';
import { eyesOn, lively, mouthOn, swing } from './pets.js';

const TURN = Math.PI * 2, brass = '#efb552', INK = '#2e1a20';

const ball = (x, y, z) => new T.IcosahedronGeometry(1, 2).scale(x, y, z);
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

function travelHat(part, to, [x, y, z], size = 1) {
  const hat = group(to, [x, y, z]);
  hat.scale.setScalar(size);
  part(new T.CylinderGeometry(.36, .43, .16, 9), '#c8453a', [0, 0, 0], 'hat', hat);
  part(ball(.37, .22, .37), '#c8453a', [0, .09, 0], 'hat', hat);
  part(ball(.09, .09, .09), '#f7efe0', [0, .33, 0], 'bobble', hat);
}
// On the armrest beside the first seat, and on the empty cushion beside the second.
const packed = (part, body, slot) => suitcase(part, group(body, [-1.38, slot ? .1 : .44, .5], Math.PI / 4 - .3));
// Blanket, its hem and a pillow, for someone lying down.
function bed(part, body, [y, z], width = .86) {
  part(brick(width, .4, .74, .7), '#5f7fb0', [0, y, z], 'blanket', body);
  part(brick(width + .02, .41, .13, .7), '#f0e6d2', [0, y, z + .62], 'hem', body);
  part(brick(.8, .16, .5, .7), '#f3ead8', [0, .05, .85], 'pillow', body);
}

// How high each hat is, for what sits on top of it.
const HATS = { beret: .16, straw: .3, party: .56, crown: .22 };
// What an animal wears. top: where a hat rests on `head`; neck: { at, round, tilt } on `body`.
function dress(part, wear, { head, body, top, neck }) {
  const on = group(head, top), has = name => wear.includes(name);
  if (has('beret')) {
    const hat = group(on);
    hat.rotation.z = -.2;
    part(ball(.46, .15, .42), '#a8483f', [0, .06, 0], 'hat', hat);
    part(new T.CylinderGeometry(.04, .04, .14, 5), '#a8483f', [0, .24, 0], 'hat', hat);
  }
  if (has('straw')) {
    part(new T.CylinderGeometry(.62, .66, .07, 14), '#e6c478', [0, .02, 0], 'hatrim', on);
    part(new T.CylinderGeometry(.3, .36, .3, 10), '#e6c478', [0, .17, 0], 'hat', on);
    part(new T.CylinderGeometry(.36, .38, .1, 10), '#c8604a', [0, .1, 0], 'hatband', on);
  }
  if (has('party')) {
    part(new T.ConeGeometry(.26, .6, 9), '#7fa6c9', [0, .26, 0], 'hat', on);
    part(ball(.1, .1, .1), '#ffe39a', [0, .58, 0], 'bobble', on);
  }
  if (has('crown')) {
    part(new T.CylinderGeometry(.27, .25, .16, 8), brass, [0, .1, 0], 'hat', on);
    for (let i = 0; i < 5; i++) part(new T.ConeGeometry(.08, .2, 4), brass, [Math.sin(i * TURN / 5) * .23, .26, Math.cos(i * TURN / 5) * .23], 'hat', on);
  }
  if (has('flower')) {
    for (let i = 0; i < 5; i++) part(ball(.1, .1, .06), '#ffb3c4', [.28 + Math.cos(i * TURN / 5) * .12, .04 + Math.sin(i * TURN / 5) * .12, .22], 'flower', on);
    part(ball(.07, .07, .05), brass, [.28, .04, .29], 'pollen', on);
  }
  if (has('bow')) {
    const bow = group(on, [.3, .06, .12]);
    bow.rotation.z = -.35;
    bow.scale.setScalar(1.15);
    for (const s of [-1, 1]) part(new T.ConeGeometry(.18, .3, 4).scale(1, 1, .6), '#c8453a', [s * .17, 0, 0], 'bow' + s, bow).rotation.z = s * Math.PI / 2;
    part(ball(.09, .1, .09), '#8f2f2a', [0, 0, .04], 'knot', bow);
  }
  if (has('scarf')) {
    const { at, round, tilt = 0 } = neck, scarf = group(body, at);
    scarf.rotation.x = tilt;
    part(new T.TorusGeometry(round, .13, 6, 12), '#4f8a6a', [0, 0, 0], 'scarf', scarf).rotation.x = Math.PI / 2;
    part(new T.BoxGeometry(.2, .4, .1), '#4f8a6a', [.2, -.22, round + .05], 'scarfend', scarf);
    part(new T.BoxGeometry(.22, .08, .12), '#fff1dc', [.2, -.36, round + .05], 'fringe', scarf);
  }
}

// What the cat has on its back.
const onBack = {
  toast(part, pack) {
    part(new T.BoxGeometry(1.12, .24, 1.0), '#d9954f', [0, .09, 0], 'toast', pack);
    part(new T.BoxGeometry(1.0, .04, .88), '#f0c98a', [0, .22, 0], 'crumb', pack);
    part(new T.BoxGeometry(.8, .06, .66), '#7a3420', [0, .25, 0], 'sauce', pack);
    part(new T.BoxGeometry(.16, .2, .05), '#7a3420', [.2, .14, .52], 'sauce', pack);
    part(ball(.15, .11, .13), '#fbe9c4', [.18, .32, -.1], 'butter', pack);
  },
  onigiri(part, pack) { // a plump triangle with round corners
    const rice = group(pack, [0, .5, 0], -.2), corners = [[-.44, -.3], [.44, -.3], [0, .42]], outline = new T.Shape();
    corners.forEach(([x, y], i) => outline.absarc(x, y, .24, [Math.PI * 7 / 6, -Math.PI / 2, Math.PI / 6][i], [Math.PI * 3 / 2, Math.PI / 6, Math.PI * 5 / 6][i]));
    const plump = new T.ExtrudeGeometry(outline, { depth: .34, bevelThickness: .08, bevelSize: .05, bevelSegments: 2, curveSegments: 5 }).translate(0, 0, -.17);
    part(plump, '#fffaf0', [0, 0, 0], 'toast', rice);
    part(new T.BoxGeometry(.5, .7, .56), '#2f3d38', [0, -.2, 0], 'sauce', rice);
  },
  pudding(part, pack) {
    part(new T.CylinderGeometry(.42, .58, .5, 12), '#f3cf73', [0, .24, 0], 'toast', pack);
    part(new T.CylinderGeometry(.43, .47, .14, 12), '#8a4a26', [0, .5, 0], 'sauce', pack);
    part(new T.IcosahedronGeometry(.13, 1), '#d8434a', [0, .66, 0], 'butter', pack);
  },
  salmon(part, pack) {
    part(brick(.62, .2, .5, .7), '#fffaf0', [0, .16, 0], 'toast', pack);
    part(brick(.7, .14, .54, .7), '#f08a5c', [0, .42, 0], 'sauce', pack);
    for (const x of [-.36, 0, .36]) part(new T.BoxGeometry(.07, .05, .96), '#ffd9bf', [x, .56, 0], 'butter', pack);
  },
  cake(part, pack) {
    part(new T.CylinderGeometry(.58, .58, .24, 14), '#f6d9a4', [0, .1, 0], 'toast', pack);
    part(new T.CylinderGeometry(.6, .6, .2, 14), '#fff6ee', [0, .32, 0], 'crumb', pack);
    for (let i = 0; i < 5; i++) part(new T.ConeGeometry(.12, .2, 6), '#e0484e', [Math.sin(i * TURN / 5) * .36, .5, Math.cos(i * TURN / 5) * .36], 'butter', pack);
  },
};
// What the others balance on their head. The middle of the thing is at 0, .62 or so.
const onTop = {
  yuzu(part, to) {
    part(ball(.27, .23, .27), '#f4b731', [0, .62, .02], 'yuzu', to);
    part(new T.BoxGeometry(.2, .06, .12), '#6f9a4a', [.08, .86, .02], 'leaf', to);
  },
  duck(part, to) {
    part(ball(.24, .2, .28), '#f8d648', [0, .6, -.02], 'yuzu', to);
    part(ball(.17, .17, .17), '#f8d648', [0, .86, .1], 'yuzu', to);
    part(new T.BoxGeometry(.14, .07, .14), '#ef8a3a', [0, .83, .3], 'leaf', to);
    for (const s of [-1, 1]) part(new T.BoxGeometry(.06, .07, .05), INK, [s * .1, .9, .24], '', to, { id: 'detail' });
  },
  berry(part, to) {
    part(new T.ConeGeometry(.27, .46, 9).rotateX(Math.PI), '#e0484e', [0, .66, 0], 'yuzu', to);
    part(new T.CylinderGeometry(.26, .2, .08, 6), '#6f9a4a', [0, .9, 0], 'leaf', to);
  },
  towel(part, to) {
    part(brick(.36, .1, .3, .7), '#fffaf0', [0, .5, 0], 'yuzu', to);
    part(brick(.36, .1, .09, .7), '#7fa6c9', [0, .53, .12], 'leaf', to);
  },
  sprout(part, to) {
    part(new T.CylinderGeometry(.035, .035, .3, 5), '#6f9a4a', [0, .54, 0], 'yuzu', to);
    for (const s of [-1, 1]) part(ball(.2, .06, .12), '#86b75a', [s * .18, .72, 0], 'leaf' + s, to).rotation.z = s * .4;
  },
};
const hatHeight = wear => Math.max(0, ...wear.map(name => HATS[name] ?? 0));

// Eyes closed in a smile: two small arches.
function smile(part, eyes, [x, y, z], colour = INK) {
  for (const [dx, dy] of [[-.09, -.03], [0, .045], [.09, -.03]]) part(new T.BoxGeometry(.09, .075, .05), colour, [x + dx, y + dy, z], '', eyes.happy, { id: 'detail' });
}

// The cat always carries something to eat; the usual one is grey and white, with sauce on its toast.
const catCoats = { // patches, the rest, the end of the tail
  grey: ['#8f8580', '#f6efe6', '#6f6562'], orange: ['#e09a50', '#f8ead2', '#b86f30'], black: ['#3c3944', '#3c3944', '#2b2932'],
  white: ['#fbf6ee', '#fbf6ee', '#e9ddd0'], calico: ['#e09a50', '#fbf3e6', '#4a4048'], brown: ['#9a7350', '#c79c6e', '#6d4d35'],
};
export function cat(slot, asleep, plans = '', { coat = 'grey', load = 'toast', wear = [] } = {}) {
  const [grey, white, tip] = catCoats[coat], root = new T.Group(), body = group(root, [0, .8, .26]);
  const seat = group(root, [0, .8, .26]), paws = group(seat), legs = group(seat); // stay on the seat in a stretch; the legs only show then
  const part = (geometry, colour, at, name, to = body, options) => shape(geometry, colour, at, { to, id: 'c' + slot + name, ...options });
  // a loaf: one long back, chest in front, haunches wider than the shoulders, paws folded under the chest
  part(ball(.56, .44, .5), white, [0, .42, .2], 'body');
  part(ball(.66, .5, .62), white, [0, .44, -.32], 'body');
  for (const s of [-1, 1]) {
    part(ball(.24, .3, .4), grey, [s * .5, .34, -.36], 'haunch' + s);
    part(ball(.17, .1, .2), white, [s * .19, .1, .72], 'paw' + s, paws);
    part(ball(.13, .12, .36), white, [s * .19, .13, .74], 'paw' + s, legs);
    part(new T.CylinderGeometry(.15, .17, .5, 7), grey, [s * .42, .25, -.48], 'haunch' + s, legs);
  }
  let loose = null;
  if (load !== 'none') { // held by two straps
    const pack = group(body, [0, .84, -.2]);
    pack.scale.set(.84, .95, .84);
    for (const z of [-.24, .24]) part(new T.BoxGeometry(1.34, .56, .1), '#6a4636', [0, -.3, z], 'strap', pack);
    loose = group(pack);
    onBack[load](part, loose);
  }

  const REST = asleep ? .46 : .74, head = group(body, [0, REST, .74]);
  // the face looks up and a little towards the first view of the room, or only the top of the head would show
  const ahead = slot ? .55 : -.55, face = group(head), eyes = eyesOn(face), ears = [];
  face.rotation.x = asleep ? -.2 : -.34;
  face.scale.setScalar(1.1);
  // one wide skull with cheeks and a small muzzle; grey only over the brow and ears, so the face stays white
  part(ball(.56, .42, .43), white, [0, 0, 0], 'head', face);
  part(ball(.2, .13, .12), white, [0, -.14, .38], 'head', face);
  for (const s of [-1, 1]) {
    part(ball(.2, .16, .2), white, [s * .32, -.12, .2], 'head', face);
    part(ball(.31, .24, .36), grey, [s * .29, .19, -.02], 'patch', face);
    const ear = group(face, [s * .314, .286, 0]);
    ears.push({ ear, s, turn: s * -.26 });
    part(new T.ConeGeometry(.2, .36, 4), grey, [0, .18, -.02], 'ear' + s, ear);
    part(new T.ConeGeometry(.1, .2, 4), '#e0a09a', [0, .15, .11], 'inner' + s, ear);
    const lid = coat === 'black' ? '#8a8794' : INK;
    part(new T.BoxGeometry(.15, .15, .05), coat === 'black' ? '#f2c84c' : INK, [s * .25, .02, .43], '', eyes.open, { id: 'detail' });
    if (coat === 'black') part(new T.BoxGeometry(.055, .15, .04), '#1a1418', [s * .25, .02, .47], '', eyes.open, { id: 'detail' });
    part(new T.BoxGeometry(.19, .05, .05), lid, [s * .25, .02, .43], '', eyes.shut, { id: 'detail' });
    smile(part, eyes, [s * .25, .02, .43], lid);
  }
  const mouth = mouthOn(face, [0, -.13, .5]);
  part(new T.BoxGeometry(.1, .06, .05), '#b8695c', [0, -.09, .51], '', face, { id: 'detail' });
  part(ball(.12, .12, .12), brass, [0, -.4, .34], 'bell', head);
  if (coat === 'orange') { // stripes over the brow and the back
    for (const x of [-.14, 0, .14]) part(new T.BoxGeometry(.06, .16, .05), tip, [x, .33, .3], '', face, { id: 'detail' }).rotation.x = -.7;
    for (const s of [-1, 1]) for (const z of [-.52, -.26, 0]) part(new T.BoxGeometry(.06, .3, .09), tip, [s * .7, .5, z], 'stripe');
  }
  if (coat === 'calico') {
    part(ball(.32, .25, .37), tip, [.29, .2, -.02], 'patch2', face);
    part(ball(.3, .3, .3), tip, [-.46, .56, -.2], 'patch3');
  }
  if (!plans) dress(part, wear, { head: face, body, top: [0, .4, .02], neck: { at: [0, .42, .42], round: .62, tilt: .35 } });
  if (plans === 'sleep') { // nightcap, pillow and a blanket under the toast
    part(brick(.86, .36, .74, .7), '#5f7fb0', [0, .38, -.24], 'blanket');
    part(brick(.88, .37, .13, .7), '#f0e6d2', [0, .38, .3], 'hem');
    part(brick(.8, .16, .5, .7), '#f3ead8', [0, .05, .85], 'pillow');
    nightcap(part, group(head, [0, .4, -.04]));
  }
  if (plans === 'out') { // cap, scarf and a suitcase, ready to go
    travelHat(part, head, [0, .43, 0]);
    part(new T.CylinderGeometry(.44, .5, .2, 9), '#4f8a6a', [0, .34, .62], 'scarf');
    for (const s of [-1, 1]) {
      const ear = group(head, [s * .302, .5, .02]);
      ears.push({ ear, s, turn: s * -.35 });
      part(new T.ConeGeometry(.17, .34, 4), grey, [0, .17, 0], 'ear', ear);
    }
    packed(part, seat, slot);
  }
  // The tail stands between the toast and the back of the seat, and bends to the side only above the toast. Asleep it
  // lies along the cat's side. Keep it in front of z = -.93, where the back of the sofa begins.
  const side = slot ? 1 : -1, tail = group(body, asleep ? [0, .42, -.72] : [0, .5, -.76]);
  const bend = new T.CatmullRomCurve3((asleep
    ? [[0, 0, 0], [.42, -.14, .02], [.62, -.24, .4], [.62, -.26, .85], [.42, -.27, 1.22]]
    : [[.1, 0, 0], [.16, .4, 0], [.1, .72, 0], [.22, .95, .04], [.44, .98, .1]]).map(([x, y, z]) => new T.Vector3(side * x, y, z)));
  const piece = (from, to) => new T.CatmullRomCurve3([0, .2, .4, .6, .8, 1].map((k) => bend.getPoint(from + (to - from) * k)));
  part(new T.TubeGeometry(piece(0, .76), 10, .13, 7), grey, null, 'tail', tail);
  part(new T.TubeGeometry(piece(.74, 1), 5, .142, 7), tip, null, 'tail', tail);
  part(ball(.142, .142, .142), tip, bend.getPoint(1).toArray(), 'tail', tail);
  const CHEST = [.1, .6]; // it stretches around its chest: [height, forward]
  const { move, play } = lively('cat', slot, asleep, { to: seat, head, eyes, ears, mouth, loose, ahead, extra({ act, into, during, happy, s, moving }) {
    const reach = act === 'stretch' ? hold(into, .2, 2.9, moving, .5) : 0; // chest down, back up, paws out
    const lean = .27 * reach, up = Math.sin(lean), flat = 1 - Math.cos(lean);
    body.rotation.x = lean;
    body.position.set(0, .8 + CHEST[0] * flat + CHEST[1] * up, .26 + CHEST[1] * flat - CHEST[0] * up);
    paws.position.z = .4 * reach; // off the edge of the seat
    legs.position.z = .12 * reach;
    legs.visible = reach > .1;
    if (!asleep) tail.rotation.z = happy ? (Math.floor(into * 4) % 2 ? .14 : -.14) : Math.round(Math.sin(s * TURN / 6) * 2) * .07;
    return { lean: .3 * reach, shut: reach > .6, sway: swing(during('stretch') - .5, .16) || swing(during('stretch') - 2.9, .22) };
  } });
  move();
  joinParts(root);
  return { root, move, head, play };
}

// The capybara usually has a yuzu on its head. What makes it one: a blunt brick of a
// head, eyes and small round ears high up, a dark nose end, a barrel body and no tail.
const capybaraCoats = { // fur, ears and paws, nose
  brown: ['#c08c60', '#94623f', '#7a4c36'], cream: ['#ecd9b4', '#c9a87c', '#a67c58'], cocoa: ['#7d5640', '#5c3c2c', '#442a20'], pink: ['#e9b3a6', '#c98878', '#a5665c'],
};
export function capybara(slot, asleep, plans = '', { coat = 'brown', load = 'yuzu', wear = [] } = {}) {
  const [fur, dark, nose] = capybaraCoats[coat], root = new T.Group(), body = group(root, [0, .8, .1]);
  const part = (geometry, colour, at, name, to = body, options) => shape(geometry, colour, at, { to, id: 'c' + slot + name, ...options });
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
  const ears = [], eyes = eyesOn(head);
  // hidden inside the muzzle until it chews or yawns
  const inside = group(head), jaw = group(head);
  part(brick(.3, .15, .3), '#7c2f35', [0, -.24, .52], 'mouth', inside);
  part(brick(.33, .1, .32), '#' + new T.Color(fur).lerp(new T.Color(dark), .5).getHexString(), [0, -.27, .52], 'jaw', jaw);
  const sprig = group(head, [.1, -.3, .86]); // what it chews on
  part(new T.BoxGeometry(.07, .07, .5), '#6f9a4a', [0, 0, .25], '', sprig, { id: 'detail' });
  part(ball(.15, .05, .16), '#86b257', [.1, .03, .5], 'sprig', sprig);
  part(ball(.13, .05, .14), '#6f9a4a', [-.09, .03, .36], 'sprig', sprig);
  for (const s of [-1, 1]) {
    const ear = group(head, [s * .4, .22, -.2]);
    ears.push({ ear, s, turn: 0, far: .9 }); // such small ears have to move further to be seen
    part(ball(.13, .14, .1), dark, [0, .2, 0], 'ear' + s, ear);
    part(new T.BoxGeometry(.14, .1, .24), INK, [s * .42, .2, .4], '', eyes.open, { id: 'detail' });
    part(new T.BoxGeometry(.1, .02, .3), INK, [s * .42, .2, .4], '', eyes.shut, { id: 'detail' });
  }
  const balanced = load === 'none' ? null : group(head, [0, plans ? .3 : hatHeight(wear), 0]); // on top of whatever it wears
  const loose = balanced && group(balanced);
  if (balanced && plans !== 'sleep') onTop[load](part, loose);
  if (!plans) dress(part, wear, { head, body, top: [0, .42, -.02], neck: { at: [0, asleep ? .6 : .94, asleep ? .3 : .06], round: asleep ? .72 : .66 } });
  if (plans === 'sleep') { // nightcap, pillow and blanket; the yuzu sleeps beside it
    part(brick(.84, .5, .8, .75), '#5f7fb0', [0, .5, -.36], 'blanket');
    part(brick(.86, .51, .12, .75), '#f0e6d2', [0, .5, .32], 'hem');
    part(brick(.86, .16, .5, .7), '#f3ead8', [0, .05, .95], 'pillow');
    nightcap(part, group(head, [0, .42, -.08]));
    if (load === 'yuzu') {
      part(ball(.24, .21, .24), '#f4b731', [.86, .2, 1.02], 'yuzu');
      part(new T.BoxGeometry(.18, .06, .12), '#6f9a4a', [.91, .42, 1.02], 'leaf');
    } else if (balanced) onTop[load](part, group(body, [.86, -.38, 1.02]));
  }
  if (plans === 'out') {
    part(new T.CylinderGeometry(.38, .44, .16, 9), '#c8453a', [0, .42, .02], 'hat', head);
    part(ball(.38, .24, .38), '#c8453a', [0, .52, .02], 'hat', head);
    part(new T.CylinderGeometry(.68, .74, .26, 9), '#4f8a6a', [0, 1.0, .02], 'scarf');
    packed(part, body, slot);
  }
  const { move, play } = lively('capybara', slot, asleep, { to: body, head, eyes, ears, loose, low: .4, extra({ act, into, during, yawn, moving }) {
    if (act === 'chew') moving();
    const bite = act === 'chew' && into > .5 && into < 5.8 ? Math.floor(into * 4) % 4 : 0; // down to one side, up, down to the other
    jaw.position.set([0, .06, 0, -.06][bite], -.24 * yawn - [0, .13, .07, .13][bite], 0);
    inside.position.y = -.12 * yawn;
    sprig.visible = act === 'chew' && into < 5.2;
    sprig.scale.z = 1 - Math.floor(Math.max(0, into - .5) / 1.2) * .22; // a little shorter with every few bites
    sprig.rotation.set(-.35 + (bite % 2 ? .12 : 0), .6, 0);
    return { sway: swing(during('chew') - .5, .2) };
  } });
  move();
  joinParts(root);
  return { root, move, head, play };
}

// ---- the newer ones. They share how they breathe, sleep, pack and what they carry.
// build gives back { head, face, top, neck, blanket }, and what moves: ears, mouth and extra as in lively.
function company(kind, slot, build, asleep, plans, { load = 'none', wear = [] } = {}) {
  const root = new T.Group(), body = group(root, [0, .8, .1]);
  const part = (geometry, colour, at, name, to = body, options) => shape(geometry, colour, at, { to, id: 'c' + slot + name, ...options });
  const { head, face, top, neck, blanket, ears, mouth, extra } = build(part, body), lids = eyesOn(face);
  let loose = null;
  const lifted = plans ? .3 : hatHeight(wear);
  if (load !== 'none') {
    if (plans === 'sleep') onTop[load](part, group(body, [.86, -.38, 1.02]));
    else onTop[load](part, loose = group(group(face, [top[0], top[1] - .42 + lifted, top[2]])));
  }
  if (!plans) dress(part, wear, { head: face, body, top, neck });
  if (plans === 'sleep') {
    bed(part, body, blanket);
    nightcap(part, group(face, top));
  }
  if (plans === 'out') {
    travelHat(part, face, [top[0], top[1] + .02, top[2]]);
    dress(part, ['scarf'], { head: face, body, top, neck });
    packed(part, body, slot);
  }
  const eyes = (x, y, z, [wide, tall] = [.13, .16]) => {
    for (const s of [-1, 1]) {
      part(new T.BoxGeometry(wide, tall, .05), INK, [s * x, y, z], '', lids.open, { id: 'detail' });
      part(new T.BoxGeometry(.18, .05, .05), INK, [s * x, y, z], '', lids.shut, { id: 'detail' });
      smile(part, lids, [s * x, y, z]);
    }
  };
  return { eyes, finish() {
    const { move, play } = lively(kind, slot, asleep, { to: body, head, eyes: lids, ears, mouth, loose, low: .4, extra });
    move();
    joinParts(root);
    return { root, move, head, play };
  } };
}

const shibaCoats = { red: ['#d98d4a', '#fbf0dc'], black: ['#3f3a40', '#f3e3cc'], cream: ['#efdcb6', '#fffaf0'] };
export function shiba(slot, asleep, plans = '', style = {}) {
  const [fur, pale] = shibaCoats[style.coat ?? 'red'];
  const { eyes, finish } = company('shiba', slot, (part, body) => {
    if (asleep) {
      part(ball(.62, .44, .78), fur, [0, .42, -.28], 'body');
      for (const s of [-1, 1]) part(ball(.15, .1, .3), pale, [s * .3, .1, .6], 'paw' + s);
    } else {
      part(ball(.56, .6, .56), fur, [0, .56, -.3], 'body');
      part(ball(.46, .62, .42), fur, [0, .72, .02], 'body');
      part(ball(.34, .46, .24), pale, [0, .72, .27], 'chest');
      for (const s of [-1, 1]) {
        part(ball(.28, .28, .4), fur, [s * .42, .26, -.14], 'haunch' + s);
        part(new T.CylinderGeometry(.13, .13, .6, 7), pale, [s * .24, .34, .36], 'leg' + s);
        part(ball(.17, .1, .22), pale, [s * .24, .1, .46], 'paw' + s);
      }
    }
    const head = group(body, asleep ? [0, .5, .62] : [0, 1.42, .16]), face = group(head), ears = [];
    face.rotation.x = -.2;
    part(ball(.6, .5, .5), fur, [0, 0, 0], 'head', face);
    part(ball(.23, .16, .2), pale, [0, -.13, .46], 'cheek', face);
    part(new T.BoxGeometry(.15, .1, .07), INK, [0, -.05, .66], '', face, { id: 'detail' });
    for (const s of [-1, 1]) {
      part(ball(.27, .22, .26), pale, [s * .3, -.16, .24], 'cheek', face);
      const ear = group(face, [s * .344, .303, 0]);
      ears.push({ ear, s, turn: s * -.18 });
      part(new T.ConeGeometry(.2, .4, 4), fur, [0, .2, -.06], 'ear' + s, ear);
      part(new T.ConeGeometry(.1, .22, 4), '#f3cfae', [0, .16, .08], 'inner' + s, ear);
      part(new T.BoxGeometry(.12, .07, .05), pale, [s * .22, .26, .42], '', face, { id: 'detail' }); // the pale spots over its eyes
    }
    const tail = group(body, [0, asleep ? .5 : .78, asleep ? -.38 : -.42]); // curled over its back, clear of the seat's
    part(new T.TorusGeometry(.22, .14, 6, 10, 4.6), fur, [0, asleep ? .22 : .24, -.12], 'tail', tail).rotation.y = Math.PI / 2;
    // wags when it is petted, a little even in its sleep
    const extra = ({ happy, into }) => { tail.rotation.z = happy ? (Math.floor(into * 8) % 2 ? 1 : -1) * (asleep ? .12 : .3) : 0; };
    return { ears, mouth: mouthOn(face, [0, -.17, .58], .16), extra, head, face, top: [0, .47, 0], blanket: [.42, -.24], neck: asleep ? { at: [0, .42, .3], round: .6, tilt: .4 } : { at: [0, 1.02, .1], round: .46 } };
  }, asleep, plans, style);
  eyes(.24, .06, .47);
  return finish();
}

const rabbitCoats = { brown: ['#b98a62', '#f3e3cc', '#e9b3a0'], white: ['#fbf6ee', '#ffffff', '#f0b3ae'], grey: ['#a39da3', '#f1ece8', '#e9b3ae'] };
export function rabbit(slot, asleep, plans = '', style = {}) {
  const [fur, pale, inner] = rabbitCoats[style.coat ?? 'brown'];
  const { eyes, finish } = company('rabbit', slot, (part, body) => {
    part(ball(.6, asleep ? .46 : .56, .66), fur, [0, asleep ? .42 : .5, -.18], 'body');
    part(ball(.2, .2, .16), pale, [0, .4, -.75], 'tail');
    if (!asleep) part(ball(.36, .34, .2), pale, [0, .46, .38], 'chest');
    for (const s of [-1, 1]) {
      part(ball(.2, .12, .34), pale, [s * .3, .1, asleep ? .54 : .34], 'paw' + s);
      part(ball(.26, .3, .4), fur, [s * .46, .3, -.24], 'haunch' + s);
    }
    const head = group(body, asleep ? [0, .56, .5] : [0, 1.18, .3]), face = group(head), ears = [];
    face.rotation.x = -.18;
    part(ball(.52, .46, .48), fur, [0, 0, 0], 'head', face);
    part(ball(.22, .16, .14), pale, [0, -.14, .4], 'muzzle', face);
    part(new T.BoxGeometry(.1, .07, .05), '#d4736c', [0, -.08, .54], '', face, { id: 'detail' });
    for (const s of [-1, 1]) { // asleep the ears lie back
      const ear = group(face, [s * .26, .34, -.1]);
      ear.rotation.x = asleep ? -1.15 : -.12;
      ears.push({ ear, s, turn: s * -.18 });
      part(ball(.15, .52, .11), fur, [0, .4, 0], 'ear' + s, ear);
      part(ball(.08, .38, .06), inner, [0, .4, .08], 'inner' + s, ear);
    }
    return { ears, mouth: mouthOn(face, [0, -.15, .47], .14), head, face, top: [0, .4, .14], blanket: [.42, -.2], neck: asleep ? { at: [0, .4, .24], round: .58, tilt: .4 } : { at: [0, .82, .16], round: .44 } };
  }, asleep, plans, style);
  eyes(.26, .02, .43, [.13, .17]);
  return finish();
}

const penguinCoats = { navy: ['#46546e', '#fffaf0', '#f0a040'], baby: ['#a8a4aa', '#fbf5ea', '#4a4048'] };
export function penguin(slot, asleep, plans = '', style = {}) {
  const [fur, pale, beak] = penguinCoats[style.coat ?? 'navy'];
  const { eyes, finish } = company('penguin', slot, (part, body) => {
    const wings = [];
    // asleep it lies on its belly
    part(asleep ? ball(.62, .46, .8) : ball(.64, .74, .58), fur, asleep ? [0, .44, -.24] : [0, .72, 0], 'body');
    if (!asleep) part(ball(.5, .6, .3), pale, [0, .66, .34], 'belly');
    for (const s of [-1, 1]) {
      const shoulder = group(body, asleep ? [s * .66, .3, -.1] : [s * .54, 1.14, .06]);
      wings.push([shoulder, s]);
      const wing = part(ball(.13, .44, .26), fur, asleep ? [0, 0, 0] : [s * .12, -.38, 0], 'wing' + s, shoulder);
      wing.rotation.set(asleep ? 1.3 : 0, 0, s * .3);
      if (!asleep) part(ball(.22, .09, .28), '#f0a040', [s * .26, .08, .42], 'paw' + s);
    }
    const head = group(body, asleep ? [0, .54, .56] : [0, 1.62, .04]), face = group(head);
    face.rotation.x = -.1;
    part(ball(.52, .48, .48), fur, [0, 0, 0], 'head', face);
    for (const s of [-1, 1]) part(ball(.2, .24, .16), pale, [s * .2, -.05, .35], 'mask', face);
    part(new T.ConeGeometry(.12, .26, 5).rotateX(Math.PI / 2), beak, [0, -.1, .58], 'beak', face);
    const jaw = group(face, [0, -.13, .44]); // the lower half of the beak, only seen in a yawn
    part(new T.ConeGeometry(.1, .24, 5).rotateX(Math.PI / 2), beak, [0, 0, .12], 'beak', jaw);
    const extra = ({ act, into, happy, yawn, moving }) => {
      jaw.visible = yawn > .15;
      jaw.rotation.x = .7 * yawn;
      if (act === 'flap') moving();
      const up = asleep ? 0 : act === 'flap' && into < 1.2 || happy && into < 1.2 ? (Math.floor(into * 8) % 2 ? .35 : .95) : 0;
      for (const [shoulder, s] of wings) shoulder.rotation.z = s * up;
    };
    return { extra, head, face, top: [0, .44, 0], blanket: [.44, -.22], neck: asleep ? { at: [0, .42, .28], round: .58, tilt: .4 } : { at: [0, 1.24, .04], round: .46 } };
  }, asleep, plans, style);
  eyes(.22, .03, .5);
  return finish();
}

// A flat piece cut from an outline in [forward, up], for fins. It stands upright and points forward along z.
function fin(outline, thick) {
  const cut = new T.Shape(outline.map(([z, y]) => new T.Vector2(z, y)));
  return new T.ExtrudeGeometry(cut, { depth: thick, bevelEnabled: true, bevelThickness: .03, bevelSize: .03, bevelSegments: 1 }).translate(0, 0, -thick / 2).rotateY(-Math.PI / 2);
}

// What makes it a shark: the fin on its back, the tail like a half moon, a pointed nose and a row of teeth.
// The tail bends to the side, or from the front nobody would see it.
const sharkCoats = { blue: ['#83b4d8', '#f7f3ea', '#5a8bb5'], grey: ['#8d929c', '#f4f0ea', '#6b707b'], pink: ['#eba3ae', '#fff3ee', '#cc7d8b'] };
export function shark(slot, asleep, plans = '', style = {}) {
  const [skin, pale, dark] = sharkCoats[style.coat ?? 'blue'], side = slot ? 1 : -1;
  const { eyes, finish } = company('shark', slot, (part, body) => {
    const low = asleep ? .1 : 0;
    part(ball(.6, .5 - low, .72), skin, [0, .52 - low, -.12], 'body');
    part(ball(.5, .4 - low, .6), pale, [0, .36 - low / 2, .1], 'belly');
    const back = part(fin([[.3, 0], [-.3, 0], [-.42, .56], [-.3, .6]], .1), dark, [0, .94 - low * 2, -.16], 'fin', body);
    back.rotation.x = -.1;
    const fins = [];
    for (const s of [-1, 1]) {
      const shoulder = group(body, [s * (asleep ? .4 : .5), .34 - low, asleep ? .24 : .12]);
      fins.push([shoulder, s]);
      const flap = part(ball(.33, .07, .2), dark, [s * .1, -.08, .1], 'side' + s, shoulder);
      flap.rotation.set(0, s * (asleep ? -1.1 : -.75), s * -.4);
    }
    const tail = group(body, [side * .2, .42 - low, -.5]), end = group(tail, [side * .62, .12, -.02], side * .95);
    part(new T.TubeGeometry(new T.CatmullRomCurve3([[-.2, .04, .1], [.2, 0, 0], [.62, .12, -.02]].map(([x, y, z]) => new T.Vector3(side * x, y, z))), 6, .2, 7), skin, null, 'tail', tail);
    part(fin([[.14, .06], [-.12, -.3], [-.34, -.36], [-.14, .08], [-.38, .58], [-.14, .5]], .1), dark, [0, .06, 0], 'fluke', end);
    const head = group(body, asleep ? [0, .5, .5] : [0, .78, .42]), face = group(head);
    face.rotation.x = -.16;
    part(ball(.58, .46, .5), skin, [0, 0, 0], 'head', face);
    part(ball(.36, .24, .34), skin, [0, .06, .36], 'head', face);
    part(ball(.5, .3, .42), pale, [0, -.2, .12], 'jaw', face);
    // a wide grin with teeth; asleep it is only a line
    const grin = group(face, [0, asleep ? -.13 : -.105, .5]); // opens downwards in a yawn
    part(new T.BoxGeometry(.6, asleep ? .06 : .17, .06), '#7c2f35', [0, asleep ? -.03 : -.085, 0], '', grin, { id: 'detail' });
    if (!asleep) for (const x of [-.225, -.075, .075, .225]) part(new T.ConeGeometry(.08, .13, 4).rotateX(Math.PI), '#ffffff', [x, -.16, .55], '', face, { id: 'detail' });
    for (const s of [-1, 1]) for (const z of [-.02, -.18]) part(new T.BoxGeometry(.05, .24, .06), dark, [s * .56, -.02, z], '', face, { id: 'detail' }); // gills
    const extra = ({ act, into, happy, yawn, moving }) => {
      if (act === 'wag') moving();
      grin.scale.y = 1 + yawn;
      // swishes its tail, never backwards into the seat; its fins paddle when it is petted
      const beat = Math.floor(into * 5) % 2;
      tail.rotation.y = act === 'wag' && into < 1.4 || happy ? -side * beat * (asleep ? .2 : .5) : 0;
      for (const [shoulder, s] of fins) shoulder.rotation.z = happy && !asleep && into < 1.6 ? s * beat * .5 : 0;
    };
    return { extra, head, face, top: [0, .45, -.02], blanket: [.42, -.2], neck: asleep ? { at: [0, .4, .2], round: .56, tilt: .4 } : { at: [0, .56, .2], round: .56, tilt: .4 } };
  }, asleep, plans, style);
  eyes(.4, .12, .37, [.15, .17]);
  return finish();
}

// What makes it a duck: the broad flat bill, a round head on a boat of a body and a tail that points up.
const duckCoats = { yellow: ['#f8d95a', '#f0c23c', '#ef8a3a'], white: ['#fbf8f0', '#e6ddd0', '#f0a040'], mallard: ['#b9a48c', '#8a6f58', '#e8b23e'] };
export function duck(slot, asleep, plans = '', style = {}) {
  const coat = style.coat ?? 'yellow', [down, wing, bill] = duckCoats[coat], crown = coat === 'mallard' ? '#3f7a5c' : down;
  const { eyes, finish } = company('duck', slot, (part, body) => {
    part(ball(.6, .46, .7), down, [0, .46, -.1], 'body');
    part(ball(.48, .46, .4), coat === 'mallard' ? '#7a4a38' : down, [0, .54, .28], coat === 'mallard' ? 'breast' : 'body');
    const tail = group(body, [0, .72, -.62]);
    part(new T.ConeGeometry(.2, .42, 5).scale(1.2, 1, .7), wing, [0, .12, -.06], 'tail', tail).rotation.x = -.5;
    const wings = [];
    for (const s of [-1, 1]) {
      const shoulder = group(body, [s * .52, .7, .1]);
      wings.push([shoulder, s]);
      if (plans !== 'sleep') part(ball(.13, .28, .44), wing, [s * .06, -.16, -.22], 'wing' + s, shoulder).rotation.x = .25;
      part(ball(.2, .07, .24), bill, [s * .24, .07, .6], 'paw' + s);
    }
    const head = group(body, asleep ? [0, .86, .36] : [0, 1.3, .24]), face = group(head);
    face.rotation.x = -.14;
    if (!asleep) part(ball(.32, .4, .32), crown, [0, -.36, -.02], 'head', head);
    if (coat === 'mallard' && !asleep) part(new T.CylinderGeometry(.36, .4, .1, 10), '#fbf8f0', [0, -.42, 0], 'ring', head);
    part(ball(.5, .47, .47), crown, [0, 0, 0], 'head', face);
    part(ball(.27, .08, .26), bill, [0, -.08, .56], 'bill', face);
    const jaw = group(face, [0, -.12, .42]); // the lower half of the bill, only seen in a yawn
    part(ball(.2, .05, .2), '#c8604a', [0, 0, .16], 'jaw', jaw);
    const extra = ({ act, into, happy, yawn, moving }) => {
      jaw.visible = yawn > .15;
      jaw.rotation.x = .75 * yawn;
      if (act === 'flap' || act === 'wag') moving();
      const up = asleep ? 0 : act === 'flap' && into < 1.2 || happy && into < 1.2 ? (Math.floor(into * 8) % 2 ? .35 : 1.1) : 0;
      for (const [shoulder, s] of wings) shoulder.rotation.z = s * up;
      // wiggles its tail, a little even in its sleep
      tail.rotation.z = act === 'wag' && into < 1.4 || happy ? (Math.floor(into * 8) % 2 ? 1 : -1) * (asleep ? .15 : .4) : 0;
      tail.position.x = -tail.rotation.z * .25;
    };
    part(ball(.2, .12, .14), bill, [0, -.04, .45], 'bill', face);
    return { extra, head, face, top: [0, .43, 0], blanket: [.42, -.2], neck: asleep ? { at: [0, .5, .3], round: .52, tilt: .4 } : { at: [0, .92, .2], round: .42 } };
  }, asleep, plans, style);
  eyes(.25, .08, .42);
  return finish();
}

export const animals = { cat, capybara, shiba, rabbit, penguin, shark, duck };
