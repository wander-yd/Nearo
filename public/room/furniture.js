// Everything in the cabin that stays put, plus the fire and the lights.
import { T, scene, moved, holding, shape, box, soft, drum, group, onWall, joinStill, joinParts, dice, dye, dyed } from './shapes.js';
import { plan, radios } from './places.js';
const even = (n, tall = 1) => [n, tall, n]; // smaller, but as tall as before
const byFire = build => moved([0, 2.6], [0, plan.fire], {}, build);

const W = 10, H = 6.2; // size of the floor and height of the walls
const wood = '#8a5a40', darkWood = '#6a4030', paleWood = '#a5734e', cream = '#efe4c8', brass = '#efb552';
// What the two of you can choose, by the names in ../decor.js: a few colours that belong together.
const palettes = {
  sofa: { // with the armchair and a stool
    purple: { frame: '#8a5a9a', back: '#9a69ab', chair: '#56748c', cushion: '#6b8ca4' },
    green: { frame: '#4f7f72', back: '#629486', chair: '#56748c', cushion: '#6b8ca4' },
    cream: { frame: '#c9b48e', back: '#dccba6', chair: '#b0654a', cushion: '#c67a5a' },
  },
  rug: {
    red: { edge: '#7c2c38', field: '#a53d3d', line: '#e2c08c', mark: '#4f7f7a' },
    blue: { edge: '#2f4a6a', field: '#4a7596', line: '#efe4c8', mark: '#e0a060' },
    green: { edge: '#34523f', field: '#5f8060', line: '#ecdcb0', mark: '#c8604c' },
  },
  wall: { // with the curtains
    sage: { long: '#a3ab93', short: '#949d88', light: '#c8584c', dark: '#b5473f' },
    blue: { long: '#9fb6c4', short: '#8fa8b8', light: '#f0ead8', dark: '#dfd6c0' },
    rose: { long: '#c9a59a', short: '#b99489', light: '#7f9a86', dark: '#6d8875' },
  },
};
const paint = Object.fromEntries(Object.entries(palettes).map(([part, choices]) => [part, Object.fromEntries(Object.entries(Object.values(choices)[0]).map(([name, colour]) => [name, dyed(part + ' ' + name, colour)]))]));
const pick = (list, i) => list[i % list.length];
const roll = dice(5);

// ---- floor
box(0, 0, -.9, W, W, .72, '#5a3a30');
for (let row = 0; row < 12; row++) {
  const w = W / 12;
  for (let x = 0, end = roll() * 2.2; x < W; x = end, end += 2 + roll() * 1.4) {
    if (end > x) box(x, row * w, -.18, Math.min(W, end) - x, w, .18, pick(['#b07d55', '#a4714b', '#b98660'], row + Math.floor(x * 3)), { id: 'floor', flat: true });
  }
}

// Each person's coat and shoes. They are gone while that person is out.
export const outdoor = [0, 1].map(() => group(scene));

// ---- walls: planks below a rail, soft colour above. side 1 and 3 run along y, 2 and 4 along x.
const RAIL = 2.35;
function buildWall(side, id, planks, paint, flat) {
  const alongY = side % 2 === 1, at = side < 3 ? -.22 : W;
  // u runs along the wall; out is how far something reaches into the room.
  const slab = (u, h, length, height, colour, from = at, deep = .22, options) =>
    alongY ? box(from, u, h, deep, length, height, colour, { flat, ...options }) : box(u, from, h, length, deep, height, colour, { flat, ...options });
  const inside = (deep) => (side < 3 ? 0 : W - deep);
  for (let k = 0; k < 17; k++) slab(k * W / 17, 0, W / 17, RAIL, pick(planks, k), at, .22, { id });
  slab(0, RAIL, W, H - RAIL, paint, at, .22, { id: id + 'top' });
  slab(0, 0, W, .32, '#7a4c38', inside(.1), .1, { id: 'trim' });
  slab(0, RAIL - .08, W, .2, '#7a4c38', inside(.1), .1, { id: 'trim' });
  slab(-.26, H, W + .52, .22, darkWood, side < 3 ? -.26 : W - .1, .36, { id: 'trim' });
}
// A closed book: two covers, a back and the pages between them. It lies with its back to the left; long, wide and thick are its size.
const pages = '#f3ead6';
function lying(to, [x, h, y], turn, [long, wide, thick], colour, id) {
  const book = group(to, [x, h, y], turn), own = { to: book, id };
  for (const up of [.03, thick - .03]) shape(new T.BoxGeometry(long, .06, wide), colour, [0, up, 0], own);
  shape(new T.BoxGeometry(.07, thick, wide), colour, [.035 - long / 2, thick / 2, 0], own);
  shape(new T.BoxGeometry(long - .07, thick - .11, wide - .06), pages, [.01, thick / 2, 0], own);
}
// The same on a shelf of wall 1, its back to the room. band: the colour of a strip across it; lean: how far it tips over.
function standing(y, h, [wide, tall], colour, band, id, lean = 0) {
  const book = group(scene, [.34, h, y]), own = { to: book, id };
  book.rotation.x = lean;
  for (const z of [.03, wide - .03]) shape(new T.BoxGeometry(.5, tall, .06), colour, [0, tall / 2, z], own);
  shape(new T.BoxGeometry(.07, tall, wide), colour, [.22, tall / 2, wide / 2], own);
  shape(new T.BoxGeometry(.42, tall - .05, wide - .12), pages, [-.03, tall / 2 - .025, wide / 2], own);
  if (band) shape(new T.BoxGeometry(.03, .1, wide), band, [.265, tall - .2, wide / 2], own);
}
onWall(1, () => {
  buildWall(1, 'wall', ['#a9805c', '#9c7452'], paint.wall.long, false);
  // bookshelves
  for (const h of [4.4, 3.0]) box(0, 6.3, h, .62, 2.9, .16, darkWood);
  const red = '#c05548', blue = '#4f7f9a', green = '#5f8f6a', gold = '#e0b050';
  for (const [i, [y, wide, tall, colour, band, lean]] of [[8.78, .34, .8, red, gold], [8.44, .32, .66, gold], [8.06, .36, .88, blue], [7.5, .32, .8, green, null, .26]].entries()) standing(y, 4.56, [wide, tall], colour, band, 'book' + i % 3, lean);
  for (const [i, [turn, size, colour]] of [[0, [.84, .5, .27], red], [.12, [.72, .48, .25], blue]].entries()) lying(scene, [.36, 4.56 + i * .27, 6.86], Math.PI / 2 + turn, size, colour, 'book' + i);
  for (const [i, [turn, size, colour]] of [[0, [.9, .5, .27], green], [-.12, [.76, .48, .25], gold]].entries()) lying(scene, [.36, 3.16 + i * .27, 8.55], Math.PI / 2 + turn, size, colour, 'book' + i);
  for (const [i, [y, wide, tall, colour, band]] of [[7.2, .36, .72, blue], [6.84, .34, .88, red, gold], [6.5, .34, .78, green]].entries()) standing(y, 3.16, [wide, tall], colour, band, 'book' + i % 3);
  byFire(() => box(0, 1.5, 2.6, 1.1, 2.2, 3.5, '#8c7869')); // chimney
});
onWall(2, () => {
  buildWall(2, 'wallb', ['#9a7455', '#8e694b'], paint.wall.short, false);
  // window with curtains
  box(5.72, 0, 3.0, 2.9, .1, 2.5, darkWood);
  box(5.92, .02, 3.2, 2.5, .12, 2.1, '#2b3f78', { id: 'sky', flat: true });
  box(5.92, .05, 3.2, 2.5, .12, .72, '#3d5a86', { id: 'hill', flat: true });
  drum(.27, .27, .06, 10, '#fff3c4', [7.85, 4.75, .17], { id: 'moon', flat: true }).rotation.x = Math.PI / 2;
  box(7.1, .06, 3.2, .13, .14, 2.1, darkWood);
  box(5.92, .06, 4.2, 2.5, .14, .13, darkWood);
  for (const x of [5.45, 8.35]) for (let k = 0; k < 3; k++) box(x + k * .18, .05 + (k % 2) * .06, 2.75, .19, .2, 2.9, k % 2 ? paint.wall.light : paint.wall.dark, { id: 'curtain' + (x > 6) });
  box(5.2, .1, 5.65, 3.95, .12, .12, '#5a3628');
});
onWall(3, () => {
  buildWall(3, 'wall', ['#a9805c', '#9c7452'], paint.wall.long, true);
  const flat = { flat: true };
  // door
  box(W - .12, 6.55, 0, .12, 2.5, 4.7, darkWood, flat);
  box(W - .18, 6.8, 0, .1, 2, 4.45, '#b98252', flat);
  for (const h of [.5, 2.5]) box(W - .24, 7.05, h, .08, 1.5, 1.5, '#99683f', flat);
  box(W - .34, 7, 2.12, .16, .2, .2, brass, flat);
  // two coats on hooks
  box(W - .16, 3.15, 4.0, .16, 3.2, .25, darkWood, flat);
  for (const [i, [y, colour, trim, inner]] of [[3.94, '#4a4857', '#85839a', '#d98a94'], [5.46, '#efe6d6', '#c9a27a', '#e8a9a9']].entries()) {
    const own = { ...flat, to: group(outdoor[i], [W - .1, 1.98, y]), own: true }, id = 'coat' + i;
    const cut = (points, deep, out, paint, part) => { // a flat piece of cloth, [along the wall, height], that sticks out from the wall
      const g = new T.ExtrudeGeometry(new T.Shape(points.map(p => new T.Vector2(...p))), { depth: deep, bevelEnabled: false });
      g.rotateY(-Math.PI / 2);
      return shape(g, paint, [-out, 0, 0], { ...own, id: id + part });
    };
    cut([[-.46, .14], [.46, .14], [.34, 1.42], [.16, 1.56], [-.16, 1.56], [-.34, 1.42]], .26, 0, colour, '');
    cut([[-.48, 0], [.48, 0], [.46, .15], [-.46, .15]], .28, 0, trim, '');
    cut([[-.035, .15], [.035, .15], [.035, 1.4], [-.035, 1.4]], .03, .26, trim, ''); // the zip
    for (const s of [-1, 1]) {
      cut([[s * .24, 1.5], [s * .4, 1.4], [s * .7, .56], [s * .46, .48]], .3, .06, colour, 'sleeve' + s);
      cut([[s * .7, .56], [s * .46, .48], [s * .49, .36], [s * .74, .44]], .3, .06, trim, 'sleeve' + s);
      const ear = shape(new T.ConeGeometry(.17, .34, 4).rotateY(Math.PI / 4), colour, [-.24, 1.98, s * .23], { ...own, id: id + 'hood' });
      ear.rotation.x = s * .3;
      box(-.4, s * .23 - .05, 1.92, .06, .1, .12, inner, { ...own, id: 'detail' });
    }
    shape(new T.IcosahedronGeometry(.4, 2).scale(.62, .82, 1), colour, [-.24, 1.62, 0], { ...own, id: id + 'hood' }); // the hood, with ears
  }
});
onWall(4, () => {
  buildWall(4, 'wallb', ['#9a7455', '#8e694b'], paint.wall.short, true);
  const flat = { flat: true };
  const views = [ // small paintings: a lake under snowy mountains, and the sun going down over the sea
    [1.3, 3.25, { s: '#a9d3e0', m: '#6b87a8', w: '#f6f3ea', t: '#4f7f5a', l: '#5f9ab8' }, [
      'ssssssssssssss', 'ssssssssssssss', 'sssswwssssssss', 'ssswwwwssswwss', 'ssmmwwmmswwwws', 'smmmmmmmmmmmmm', 'mmmmmmmmmmmmmm', 'tttttttttttttt', 'llllllllllllll', 'llllllllllllll']],
    [6.85, 3.35, { s: '#f0a08a', o: '#fbd08a', u: '#fff0c0', p: '#8a5a9a' }, [
      'ssssssssssssss', 'ssssssssssssss', 'ssssssssssssss', 'sssssuuuusssss', 'ooooouuuuooooo', 'oooouuuuuuoooo', 'oooouuuuuuoooo', 'pppppppppppppp', 'pppppuuuuppppp', 'pppppppppppppp']],
  ];
  for (const [i, [x, h, colours, rows]] of views.entries()) {
    const cell = .125, w = rows[0].length * cell, tall = rows.length * cell;
    box(x, W - .14, h, w + .4, .14, tall + .4, '#7a4a34', { ...flat, id: 'frame' + i });
    box(x + .1, W - .17, h + .1, w + .2, .1, tall + .2, cream, { ...flat, id: 'frame' + i });
    rows.forEach((row, r) => [...row].forEach((c, k) => box(x + .2 + w - (k + 1) * cell, W - .2, h + .2 + (rows.length - 1 - r) * cell, cell, .1, cell, colours[c], { ...flat, id: 'frame' + i })));
  }
});

// ---- fireplace
export let flames;
byFire(() => {
  box(0, 1, 0, 1.5, .6, 2.6, '#94806f');
  box(0, 3.6, 0, 1.5, .6, 2.6, '#94806f');
  box(0, 1.6, 1.95, 1.5, 2, .65, '#94806f');
  box(0, 1.6, 0, .5, 2, 1.95, '#33201c');
  box(.5, 1.6, 0, 1, 2, .12, '#4a3a36');
  box(-.02, 1, 0, .06, 3.2, 2.6, '#94806f', { flat: true }); // its back, seen once the wall has dissolved
  for (const [y, w] of [[1, .6], [3.6, .6]]) for (let row = 0; row < 7; row++) {
    box(1.47, y + .03 + (row % 2) * .08, row * .37 + .03, .09, w - .14, .3, pick(['#a88f7e', '#7f6a5e', '#b59b8a'], row + Math.floor(y)), { id: 'stone' + (row + (y > 2 ? 8 : 0)) });
  }
  for (let k = 0; k < 6; k++) box(1.47, 1.55 + k * .35, 2.02, .09, .31, .46, pick(['#a88f7e', '#b59b8a', '#8a7466'], k), { id: 'arch' + k });
  soft(0, .8, 2.6, 1.8, 3.6, .26, wood, .05);
  for (const [y, turn] of [[2.25, .2], [2.75, -.25]]) drum(.13, .13, 1.3, 6, darkWood, [1.05, .25, 2.6]).rotation.set(Math.PI / 2, 0, turn);
  drum(.17, .19, .62, 7, cream, [1.42, 3.17, 1.2]);
  shape(new T.ConeGeometry(.09, .28, 5), '#ffd060', [1.42, 3.66, 1.2], { id: 'candle', flat: true });
  flames = [[1, 2.6, 1.25, .42, '#ff7a22'], [1.1, 2.2, .8, .28, '#ff8a2a'], [1.1, 3, .85, .28, '#ff8a2a'], [1.28, 2.6, .75, .24, '#ffd95e']].map(([x, y, tall, r, colour], i) => {
    const flame = shape(new T.ConeGeometry(r, tall, 6), colour, [x, .25 + tall / 2, y], { id: i === 3 ? 'flame2' : 'flame1', flat: true, own: true });
    flame.userData.tall = tall;
    return flame;
  });
});

export function flicker(t) {
  flames.forEach((flame, i) => {
    const s = 1 + .16 * Math.sin(t * .9 + i * 1.9);
    flame.scale.y = s;
    flame.position.y = .25 + flame.userData.tall * s / 2;
  });
}

// ---- rug: a border, a row of diamonds along it and a medallion under the table
{
  const flat = { flat: true, id: 'rug' }, [x, y, dx, dy] = plan.rug, many = length => Math.round((length - 1.3) / .76);
  const layer = (inset, h, colour) => box(x + inset, y + inset, h, dx - 2 * inset, dy - 2 * inset, .04, colour, flat);
  layer(0, 0, paint.rug.edge); layer(.18, .02, paint.rug.line); layer(.3, .04, paint.rug.field); layer(1.0, .06, paint.rug.line); layer(1.12, .08, paint.rug.edge);
  const diamond = (cx, cy, size, h, colour) => { const d = box(-size / 2, -size / 2, 0, size, size, .04, colour, flat); d.position.set(cx, h, cy); d.rotation.y = Math.PI / 4; };
  for (let k = 0, n = many(dx); k <= n; k++) for (const side of [.65, dy - .65]) diamond(x + .65 + k * (dx - 1.3) / n, y + side, .42, .09, k % 2 ? paint.rug.line : paint.rug.mark);
  for (let k = 1, n = many(dy); k < n; k++) for (const side of [.65, dx - .65]) diamond(x + side, y + .65 + k * (dy - 1.3) / n, .42, .09, k % 2 ? paint.rug.line : paint.rug.mark);
}

// ---- side table and lamp
moved([8.8, 1.1], plan.lamp.at, { size: even(plan.lamp.size) }, () => {
  soft(8.2, .5, 0, 1.2, 1.2, 1.2, '#8f6040', .05);
  box(8.35, 1.68, .62, .9, .06, .4, paleWood);
  drum(.08, .2, .75, 7, darkWood, [8.8, 1.57, 1.1]);
  drum(.34, .58, .8, 9, '#ffeeb0', [8.8, 2.3, 1.1], { id: 'shade', flat: true });
});

// ---- cabinet with a radio on it
moved([.8, 6.7], plan.radio.at, { size: [1, 1, plan.radio.size] }, () => {
  soft(.2, 5.2, 0, 1.2, 3, 1.35, '#8f6040', .05);
  for (const y of [5.35, 6.75]) box(1.37, y, .2, .06, 1.25, .95, paleWood);
});
// One radio for each choice, all in the same place; view.js shows one. They share their object names,
// since only one is ever seen.
export const radioModels = Object.fromEntries(radios.map(name => {
  const to = group(scene, [plan.radio.at[0] - .8, 0, plan.radio.at[1] - 6.7 * plan.radio.size]), own = { to, own: true };
  to.scale.z = plan.radio.size;
  to.visible = name === radios[0];
  const part = (id, more) => ({ ...own, flat: true, id: 'radio ' + id, ...more }), detail = part('', { id: 'detail' });
  const front = (y, h, wide, tall, colour, options, out = .05) => box(1.2, y, h, out, wide, tall, colour, options);
  const round = (y, h, r, colour, options, out = .1) => { drum(r, r, out, 12, colour, [1.2, h, y], options).rotation.z = Math.PI / 2; };
  const body = (wide, tall, colour, edge = .08) => soft(.4, 6.75 - wide / 2, 1.35, .8, wide, tall, colour, edge, part('body', { flat: false }));
  const handle = h => {
    for (const y of [5.85, 7.49]) box(.72, y, h, .16, .16, .34, '#2b2a33', part('handle'));
    box(.72, 5.85, h + .32, .16, 1.8, .16, '#2b2a33', part('handle'));
  };
  if (name === 'tapes') { // two tapes with cat ears: black on the left, white on the right
    body(2.5, 1.25, '#c9604f');
    ['#efb552', '#f3e6c6', '#4f8a86'].forEach((colour, k) => box(.98, 7 + k * .3, 2.58, .16, .2, .1, colour, part('key' + k)));
    for (const [y, colour, reel] of [[7.32, '#2b2a33', '#f3e6c6'], [6.18, '#fbf3e6', '#3b2a26']]) {
      const tape = part('tape' + (y > 7));
      front(y - .47, 1.52, .94, .62, colour, tape);
      for (const s of [-1, 1]) {
        front(y + s * .33 - .13, 2.12, .26, .19, colour, tape);
        front(y + s * .22 - .08, 1.76, .16, .17, reel, detail, .08);
      }
    }
    handle(2.55);
  }
  if (name === 'boombox') { // a tape between two loudspeakers
    body(2.5, 1.2, '#4f8a86');
    for (const y of [5.93, 7.57]) {
      round(y, 1.98, .37, '#2b2a33', part('speaker' + (y > 7)), .08);
      round(y, 1.98, .15, '#8d8a96', part('cone' + (y > 7)), .14);
    }
    front(6.4, 1.6, .7, .56, '#f3e6c6', part('tape'));
    for (const y of [6.51, 6.85]) front(y, 1.8, .14, .15, '#2b2a33', detail, .08);
    ['#c85a4a', '#efb552', '#f3e6c6'].forEach((colour, k) => front(6.42 + k * .24, 2.28, .17, .13, colour, part('key' + k), .06));
    handle(2.5);
  }
  if (name === 'wooden') { // an old one: a round loudspeaker, a lit dial and two knobs
    body(2.3, 1.3, '#8a4630', .16);
    round(7.12, 1.98, .46, '#f0dcae', part('speaker'));
    round(7.12, 1.98, .2, '#b98660', part('cone'), .16);
    front(5.8, 2, .72, .42, '#ffe9a8', part('dial'));
    front(6.02, 2, .1, .42, '#c0392f', detail, .08);
    for (const y of [5.9, 6.28]) front(y, 1.66, .17, .17, '#f3e6c6', part('key' + (y > 6)), .1);
  }
  return [name, to];
}));

// ---- sofa, with a checked blanket over the armrest
const pillow = (at, turn) => { const p = soft(-.4, -.12, -.4, .8, .24, .8, brass, .1, { id: 'pillow' }); p.position.set(...at); p.rotation.set(...turn); };
moved([4.8, 1.375], plan.sofa.at, { size: [4.6 / 5.5, 1, 1] }, () => {
  soft(2.3, .3, 0, 5, .75, 2.15, paint.sofa.frame, .18, { id: 'sofaback' });
  for (const x of [2.5, 4.75]) soft(x, .8, .2, 2.35, 1.7, .72, paint.sofa.back, undefined, { id: 'sofaseat' + x });
  for (const x of [2.05, 6.95]) soft(x, .3, 0, .6, 2.25, 1.35, paint.sofa.frame, .16, { id: 'sofaarm' + x });
  pillow([3.1, 1.0, 1.25], [-.35, .3, -.2]);
  {
    const check = (i, k) => (i % 2 && k % 2 ? '#a8483f' : i % 2 || k % 2 ? '#d58a70' : '#f3e3c3'), blanket = { id: 'blanket' };
    for (let i = 0; i < 5; i++) {
      const y = 1.0 + i * .24;
      for (let k = 0; k < 3; k++) box(6.9 + k * .24, y, 1.34, .24, .24, .07, check(i, k), blanket);
      for (let k = 0; k < 4; k++) { // hanging down both sides
        box(7.55, y, 1.17 - k * .24, .07, .24, .24, check(i, k + 1), blanket);
        if (k < 2) box(6.86, y, 1.17 - k * .24, .07, .24, .24, check(i, k + 1), blanket);
      }
    }
  }
});

// ---- an armchair by the fire
{
  const to = group(scene, [plan.chair.at[0], 0, plan.chair.at[1]], plan.chair.turn), frame = paint.sofa.chair;
  soft(-1.075, -1.1, 0, 2.2, .6, 1.95, frame, .16, { to, id: 'chairback' });
  soft(-.875, -.7, .15, 1.8, 1.7, .65, paint.sofa.cushion, .13, { to, id: 'chairseat' });
  for (const x of [-1.325, .825]) soft(x, -1.1, 0, .5, 2.2, 1.2, frame, .14, { to, id: 'chairarm' + x });
}

// ---- coffee table with hot cocoa and snacks
moved([5.1, 5.05], plan.table.at, { size: even(plan.table.size) }, () => {
  for (const [x, y] of [[3.65, 4.15], [6.3, 4.15], [3.65, 5.7], [6.3, 5.7]]) box(x, y, 0, .25, .25, .85, '#5e3b2a', { id: 'tableleg' });
  soft(3.5, 4, .85, 3.2, 2.1, .2, '#a87650', .05);
  const TOP = 1.05, tableTop = holding();
  for (const [i, [x, y, colour, turn]] of [[4.02, 5.55, '#5f8fa8', .5], [6.17, 4.55, '#c85a4a', -.4]].entries()) { // a mug each
    const id = 'mug' + i, to = group(tableTop, [x, TOP, y], turn);
    drum(.33, .3, .5, 12, colour, [0, .25, 0], { to, id });
    shape(new T.BoxGeometry(.2, .28, .13), colour, [.38, .26, 0], { to, id }); // the handle has no hole: it would only be a black dot
    drum(.26, .26, .02, 10, '#6b3f30', [0, .505, 0], { to, id, flat: true });
    shape(new T.BoxGeometry(.22, .1, .2), '#fff6e4', [-.04, .54, .03], { to, id: 'detail', flat: true }); // one marshmallow
  }
  drum(.76, .6, .1, 14, '#f3ead6', [5.2, TOP + .05, 5.2], { id: 'plate' });
  for (const [x, y, dx, dy] of [[4.8, 5.31, .05, -.04], [5.31, 4.8, -.05, -.03], [5.49, 5.49, .02, .06]]) { // cookies apart from each other, one piece of chocolate each
    drum(.26, .26, .1, 10, '#cf9250', [x, TOP + .13, y], { id: 'cookies' });
    box(x + dx - .07, y + dy - .07, TOP + .18, .14, .14, .03, '#5a3426', { id: 'detail', flat: true });
  }
  drum(.46, .28, .32, 12, '#f3ead6', [4.35, TOP + .16, 4.55], { id: 'bowl' });
  for (const [i, [x, y]] of [[4.16, 4.5], [4.52, 4.42], [4.4, 4.74]].entries()) { // strawberries, each with its leaves
    shape(new T.IcosahedronGeometry(.2, 1), '#d8453f', [x, TOP + .38, y], { id: 'berry' + i });
    box(x - .07, y - .07, TOP + .54, .14, .14, .07, '#6f9a4a', { id: 'detail', flat: true });
  }
});

// ---- a small stack of books on the floor
for (const [i, colour] of ['#4f7f9a', '#c05548'].entries()) lying(scene, [plan.books[0] + i * .04, i * .3, plan.books[1]], .3 - i * .4, [.9 - i * .1, .64, .3], colour, 'floorbook' + i);

// ---- two pairs of shoes under the coats, next to the door
for (const [i, [middle, colour, trim]] of [[3.94, '#4a4857', '#85839a'], [5.46, '#efe6d6', '#c9a27a']].entries()) for (const s of [-1, 1]) { // short boots: a low toe, a high ankle
  const own = { to: outdoor[i], own: true, id: 'boot' + i + s }, y = middle + s * .27 - .19;
  box(8.88, y, 0, .84, .38, .1, trim, { ...own, flat: true });
  soft(8.9, y + .01, .08, .8, .36, .27, colour, .07, own);
  soft(9.27, y + .01, .2, .43, .36, .38, colour, .05, own);
  box(9.25, y - .01, .52, .47, .4, .12, trim, own);
}

// ---- where the plant stands, and what comes with a season. Only one season is ever seen, so they share their
// object names. Each stays apart from the room, so they can be swapped.
const bySeason = {}; // by the names in ../decor.js: what is seen then. The plant belongs to no season.
export const plant = group(scene); // whatever stands in the plant's corner
const shows = (season, at) => { const g = group(at === corner ? plant : scene, at); (bySeason[season] ??= []).push(g); return g; };
const corner = [plan.plant.at[0], 0, plan.plant.at[1]], mantel = plan.fire - 2.6;
{
  const to = shows('none', corner);
  to.scale.setScalar(plan.plant.size);
  drum(.52, .38, .85, 8, '#b5653f', [0, .42, 0], { to, id: 'plantpot' });
  drum(.6, .6, .2, 8, '#c97a50', [0, .88, 0], { to, id: 'plantrim' });
  for (let k = 0; k < 11; k++) {
    const leaf = new T.ConeGeometry(.2, 1.9 + roll() * .7, 4);
    leaf.scale(1, 1, .35);
    leaf.translate(0, 1.05, 0);
    const mesh = shape(leaf, k % 3 ? '#4f8a4a' : '#77b058', [0, .85, 0], { to, id: 'leaf' + k % 5 });
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(k < 2 ? .12 : .45 + (k % 3) * .16, k * 2.4, 0);
  }
}
const small = { id: 'detail', flat: true };
// Christmas: a small fir, a garland over the window and along the mantel, and two stockings.
{
  const bulbs = ['#e85a4a', '#ffd95e', '#6fc0b0'], needles = '#3f7a4a';
  {
    const to = shows('christmas', corner);
    drum(.32, .26, .5, 8, wood, [0, .25, 0], { to, id: 'plantpot' });
    for (const [i, [r, h, tall]] of [[1.05, .45, 1.15], [.82, 1.15, 1.05], [.56, 1.8, .95]].entries()) shape(new T.ConeGeometry(r, tall, 9), i % 2 ? '#4a8a55' : needles, [0, h + tall / 2, 0], { to, id: 'leaf' + i });
    shape(new T.OctahedronGeometry(.2, 0), '#ffd95e', [0, 2.92, 0], { to, ...small });
    for (let k = 0; k < 13; k++) {
      const turn = k * 2.4, r = .98 - k * .062;
      box(Math.cos(turn) * r - .09, Math.sin(turn) * r - .09, .62 + k * .155, .18, .18, .18, bulbs[k % 3], { to, ...small });
    }
  }
  const to = shows('christmas'), green = { to, id: 'garland', flat: true };
  onWall(2, () => {
    for (let k = 0; k < 12; k++) {
      const x = 5.1 + k * .37, h = 5.95 - Math.sin(k / 11 * Math.PI * 2) ** 2 * .22;
      soft(x, .1, h, .42, .3, .34, needles, .08, green);
      if (k % 2) box(x + .12, .36, h + .02, .19, .14, .19, bulbs[(k >> 1) % 3], { to, ...small });
    }
  });
  for (let k = 0; k < 9; k++) {
    const y = mantel + .95 + k * .4;
    soft(1.62, y, 2.62, .34, .44, .3, needles, .08, green);
    if (k % 2 === 0) box(1.9, y + .1, 2.66, .14, .19, .19, bulbs[(k >> 1) % 3], { to, ...small });
  }
  for (const [y, colour, cuff] of [[mantel + 1.2, '#c8443f', '#f3ece0'], [mantel + 3.7, '#f3ece0', '#c8443f']]) { // white for one of you, red for the other
    soft(1.6, y, 1.72, .3, .42, .85, colour, .08, { to, id: 'stocking' });
    soft(1.62, y, 1.62, .62, .42, .32, colour, .08, { to, id: 'stocking' });
    box(1.58, y - .03, 2.42, .36, .48, .2, cuff, { to, id: 'cuff' });
  }
}
// Chinese New Year: a kumquat tree with red envelopes, lanterns over the window, 福 on the wall, firecrackers and
// tangerines by the fire, and couplets around the door.
{
  const red = '#d0392f', darkRed = '#a82a28', gold = '#ffd05a', orange = '#f59a2e';
  {
    const to = shows('newyear', corner);
    drum(.56, .4, .75, 8, red, [0, .38, 0], { to, id: 'plantpot' });
    drum(.62, .62, .16, 8, gold, [0, .8, 0], { to, id: 'plantrim' });
    drum(.09, .11, .6, 6, darkWood, [0, 1.1, 0], { to, id: 'leaf0' });
    for (const [i, [r, x, h, y]] of [[.78, 0, 1.75, 0], [.56, .1, 2.42, -.08]].entries()) shape(new T.IcosahedronGeometry(r, 1), i ? '#5a9a52' : '#43814a', [x, h, y], { to, id: 'leaf' + (i + 1) });
    for (let k = 0; k < 17; k++) {
      const turn = k * 2.4, up = k < 11, r = up ? .76 : .52, h = up ? -.45 + k * .1 : -.1 + (k - 11) * .1, out = Math.sqrt(r * r - h * h);
      shape(new T.OctahedronGeometry(.13, 0), orange, [Math.cos(turn) * out, (up ? 1.75 : 2.42) + h, Math.sin(turn) * out], { to, ...small });
    }
    for (const turn of [.5, 2.4, 4.2, 5.6]) { // red envelopes
      const paper = group(to, [Math.cos(turn) * .8, 1.25, Math.sin(turn) * .8], -turn);
      box(-.04, -.15, 0, .08, .3, .44, red, { to: paper, id: 'cuff', flat: true });
      box(-.06, -.07, .15, .12, .14, .14, gold, { to: paper, ...small });
    }
  }
  const to = shows('newyear'), flat = { to, flat: true };
  onWall(2, () => {
    for (let k = 0; k < 5; k++) {
      const x = 5.35 + k * .92, h = 5.05 + (k % 2 ? .3 : 0);
      box(x - .03, .42, h + .3, .06, .06, 5.95 - h, gold, { ...flat, id: 'garland' });
      const lantern = shape(new T.SphereGeometry(.38, 10, 8), red, [x, h, .46], { to, id: 'stocking' + k % 2, flat: true });
      lantern.scale.y = .82;
      for (const up of [-.35, .27]) drum(.17, .17, .1, 8, gold, [x, h + up + .04, .46], { ...flat, id: 'garland' });
      box(x - .05, .41, h - .62, .1, .1, .3, gold, { to, ...small });
    }
    box(5, .42, 6.0, 4.4, .06, .07, gold, { ...flat, id: 'garland' });
    // 福 on its corner and upside down: 倒 sounds like 到, so luck arrives
    const at = group(to, [3.1, 4.3, .06]), put = { to: at, flat: true };
    at.rotation.z = Math.PI;
    for (const [size, colour, out] of [[2.4, gold, 0], [2.2, red, .03]]) shape(new T.BoxGeometry(size, size, .06), colour, [0, 0, out], { ...put, id: 'cuff' }).rotation.z = Math.PI / 4;
    const rows = ['.#..#####', '###......', '..#..###.', '.#...#.#.', '###..###.', '.#.......', '.#..#####', '.#..#.#.#', '.#..#####', '.#..#.#.#', '.#..#####'], cell = .16;
    rows.forEach((row, r) => { for (const { 0: run, index } of row.matchAll(/#+/g)) shape(new T.BoxGeometry(run.length * cell, cell, .04), gold, [(index + run.length / 2 - 4.5) * cell, (5 - r) * cell, .08], { ...put, id: 'cuff' }); });
  });
  for (const y of [mantel + 1.3, mantel + 3.9]) { // firecrackers
    box(1.7, y - .04, 1, .08, .08, 1.7, gold, { to, ...small });
    for (let k = 0; k < 6; k++) for (const s of [-1, 1]) {
      const h = 1.0 + k * .26;
      box(1.62, y + s * .14 - .09, h, .2, .18, .2, k % 2 ? darkRed : red, { to, id: 'stocking' + (k % 2) });
    }
    box(1.6, y - .2, 2.52, .26, .4, .16, gold, { to, id: 'cuff', flat: true });
  }
  for (const [x, y, h] of [[1.4, 3.75, 3.03], [1.4, 4.1, 3.03], [1.4, 3.92, 3.28]]) {
    shape(new T.IcosahedronGeometry(.19, 1), orange, [x, h, mantel + y], { to, id: 'cuff', flat: true });
    box(x - .05, mantel + y - .05, h + .16, .1, .1, .07, '#5a9a52', { to, ...small });
  }
  onWall(3, () => {
    for (const y of [6.0, 9.15]) {
      box(W - .1, y, 1.2, .08, .46, 3.1, red, { ...flat, id: 'garland' });
      for (let k = 0; k < 5; k++) box(W - .13, y + .12, 1.42 + k * .57, .04, .22, .3, gold, { to, ...small });
    }
    box(W - .1, 6.75, 4.95, .08, 2.1, .5, red, { ...flat, id: 'garland' });
    for (let k = 0; k < 4; k++) box(W - .13, 6.98 + k * .46, 5.06, .04, .26, .28, gold, { to, ...small });
  });
}
// Valentine's Day: a pot of roses, balloons in the corner, hearts over the window and by the fire, and a wreath.
{
  const red = '#d8404f', pink = '#f08aa0', pale = '#fbdfe0', cord = '#fff0e4';
  const outline = new T.Shape();
  outline.moveTo(0, -.5);
  outline.bezierCurveTo(-.2, -.3, -.55, -.05, -.55, .2);
  outline.bezierCurveTo(-.55, .55, -.1, .6, 0, .28);
  outline.bezierCurveTo(.1, .6, .55, .55, .55, .2);
  outline.bezierCurveTo(.55, -.05, .2, -.3, 0, -.5);
  // A heart that faces along y, or along x once turned.
  const heart = (size, colour, at, options, turn = 0, thick = .16) => {
    const g = new T.ExtrudeGeometry(outline, { depth: thick / size, bevelEnabled: false, curveSegments: 5 });
    g.translate(0, 0, -thick / size / 2);
    g.scale(size, size, size);
    const mesh = shape(g, colour, at, options);
    mesh.rotation.y = turn;
    return mesh;
  };
  {
    const to = shows('valentine', corner);
    drum(.54, .4, .8, 8, '#f3e6dc', [0, .4, 0], { to, id: 'plantpot' });
    drum(.6, .6, .16, 8, pink, [0, .72, 0], { to, id: 'plantrim' });
    shape(new T.IcosahedronGeometry(.74, 1), '#43814a', [0, 1.35, 0], { to, id: 'leaf1' });
    for (let k = 0; k < 15; k++) {
      const turn = k * 2.4, h = -.2 + k * .065, out = Math.sqrt(.74 ** 2 - h * h);
      shape(new T.IcosahedronGeometry(.23, 0), [red, pink, red, pale][k % 4], [Math.cos(turn) * out, 1.35 + h, Math.sin(turn) * out], { to, id: 'stocking' + k % 2, flat: true });
    }
  }
  const to = shows('valentine'), flat = { to, flat: true };
  for (const [i, [x, h, y, colour]] of [[.95, 4.95, .8, red], [.7, 4.0, 1.05, pale], [1.45, 4.1, .6, pink]].entries()) { // balloons
    heart(1.05, colour, [x, h, y], { to, id: 'balloon' + i }, Math.PI / 4, .45);
    box(x - .025, y - .025, .3, .05, .05, h - .8, '#d3a596', { to, ...small });
  }
  box(.75, .55, 0, .6, .6, .34, red, { to, id: 'cuff' });
  onWall(2, () => {
    for (let k = 0; k < 7; k++) {
      const x = 5.3 + k * .62, h = 5.85 - Math.sin(k / 6 * Math.PI) * .45;
      heart(.52, [red, pale, pink][k % 3], [x, h - .2, .42], { ...flat, id: 'stocking' + k % 2 });
      if (k) box(x - .62, .36, (h + 5.85 - Math.sin((k - 1) / 6 * Math.PI) * .45) / 2 + .02, .62, .05, .06, cord, { ...flat, id: 'garland' });
    }
    for (let k = 0; k < 20; k++) { // a heart of roses
      const p = outline.getPointAt(k / 20);
      shape(new T.IcosahedronGeometry(.21, 0), [red, pink, red, pale][k % 4], [3.35 + p.x * 1.75, 4.3 + p.y * 1.75, .16], { ...flat, id: 'stocking' + k % 2 });
    }
  });
  for (let k = 0; k < 7; k++) heart(.44, [pink, red, pale][k % 3], [1.88, 2.55 - (k % 2) * .1, mantel + 1.05 + k * .52], { ...flat, id: 'stocking' + k % 2 }, Math.PI / 2, .1);
  onWall(3, () => heart(1.2, red, [W - .28, 3.3, 7.8], { ...flat, id: 'cuff' }, Math.PI / 2, .12));
}
const seasonal = Object.values(bySeason).flat();
for (const to of seasonal) to.traverse(o => { if (o.isMesh) o.userData.own = true; }); // not part of the still room
const dress = season => { for (const name in bySeason) for (const to of bySeason[name]) to.visible = name === season; };
dress('none');

// decor: { sofa, rug, wall, season } as in ../decor.js
export function furnish(decor) {
  for (const part in palettes) for (const [name, colour] of Object.entries(palettes[part][decor[part]])) dye(part + ' ' + name, colour);
  dress(decor.season);
}

// ---- a desk for two, with a stool each
moved([0, 0], plan.desk.at, {}, () => {
  soft(-2.2, -.65, 1.3, 4.4, 1.3, .2, '#a87650', .05, { id: 'desktop' });
  for (const x of [-2.05, 1.8]) box(x, -.5, 0, .25, 1, 1.3, '#5e3b2a', { id: 'tableleg' });
  box(-1.8, .35, .75, 3.6, .1, .5, '#8f6040', { id: 'tableleg' });
  for (const [x, colour] of [[-1.05, '#74a78e'], [1.05, paint.sofa.cushion]]) {
    drum(.42, .5, .72, 8, '#8f6040', [x, .36, -1.35], { id: 'stool' + x });
    drum(.54, .54, .2, 10, colour, [x, .82, -1.35], { id: 'seat' + x });
  }
  drum(.24, .21, .4, 10, '#e9dcc0', [0, 1.71, .2], { id: 'pens' });
  for (const [i, [x, y, colour, lean]] of [[-.13, .16, '#e0b050', .22], [.13, .2, '#c85a4a', -.2]].entries()) { // two pencils, apart from each other
    const to = group(holding(), [x, 2.03, y]);
    to.rotation.z = lean;
    shape(new T.BoxGeometry(.11, .5, .11), colour, [0, 0, 0], { to, id: 'pencil' + i, flat: true });
  }
  for (const [i, [h, colour, turn]] of [[1.5, '#a8483f', 0], [1.73, '#4f7f9a', .35]].entries()) lying(holding(), [1.86, h, .2], turn, [.6, .5, .23], colour, 'book' + i);
});

// ---- the two of you, in a frame between the chimney and the shelves
{
  const colours = { b: '#7d9a94', k: '#33313c', e: '#b98080', s: '#fbd3ac', i: '#2e1a20', w: '#f3ece0', p: '#e8a9a9', h: '#3b2a26', c: '#f0a090' };
  const rows = ['bbbbbbbbbbbbbbbb', 'bkbbbkbbbwbbbwbb', 'bkebekbbbwpbpwbb', 'bkkkkkbbbwwwwwbb', 'kkssskkbwwhhhwwb', 'kssssskbwhssshwb', 'ksisiskbwsisiswb', 'kcssscsbhcssschb', 'bkssskbbhwssswhb', 'bkkkkkbbhwwwwwhb', 'kkkkkkkwhwwwwwhb', 'kkkkkkkwhwwwwwhb'];
  onWall(1, () => {
    const cell = .125, [y, h] = [5.88, 3.35], options = { id: 'portrait', flat: true };
    box(0, y - 16 * cell - .12, h - .12, .1, 16 * cell + .24, 12 * cell + .24, brass, { id: 'frame' });
    rows.forEach((row, r) => [...row].forEach((c, i) => box(.1, y - (i + 1) * cell, h + (11 - r) * cell, .03, cell, cell, colours[c], options)));
  });
}

joinStill(scene);
for (const apart of [...Object.values(radioModels), ...outdoor, ...seasonal]) { // each stays apart from the room, so it can be swapped
  apart.traverse(o => { o.userData.own = false; });
  joinParts(apart);
}

// ---- a pot on an iron arm, only there while someone cooks
export const pot = group(scene, [0, 0, 0]);
{
  const iron = '#3a3540', at = [2.2, 1.02, plan.fire - .1], to = { to: pot };
  shape(new T.CylinderGeometry(.44, .34, .52, 9), iron, at, { ...to, id: 'pot' });
  shape(new T.CylinderGeometry(.47, .47, .08, 9), '#5a5462', [at[0], at[1] + .28, at[2]], { ...to, id: 'potrim' });
  shape(new T.CylinderGeometry(.38, .38, .06, 9), '#e0873f', [at[0], at[1] + .31, at[2]], { ...to, id: 'soup', flat: true });
  for (const [dx, dz, c] of [[.1, .12, '#fff0c8'], [-.15, -.05, '#8fb35a'], [.12, -.16, '#c8503f']]) shape(new T.BoxGeometry(.12, .06, .12), c, [at[0] + dx, at[1] + .34, at[2] + dz], { ...to, id: 'detail', flat: true });
  const handle = shape(new T.TorusGeometry(.42, .035, 4, 9, Math.PI), iron, [at[0], at[1] + .3, at[2]], { ...to, id: 'pothandle' });
  handle.rotation.y = Math.PI / 2;
  shape(new T.BoxGeometry(.95, .08, .08), iron, [1.85, at[1] + .76, at[2]], { ...to, id: 'pothandle' });
  pot.visible = false;
}

// ---- lights. Only their brightness counts: pixels.js turns it into fixed colour steps.
const sky = new T.HemisphereLight('#ffffff', '#888888', .8), sun = new T.DirectionalLight('#ffffff', .62);
sun.target.position.set(5, 0, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: .1, far: 40 });
sun.shadow.bias = -.0012;
sun.shadow.normalBias = .05;
const fire = new T.PointLight('#ffffff', 26, 0, 1.35), lamp = new T.PointLight('#ffffff', 11, 0, 1.5);
fire.position.set(2.5, 1.7, plan.fire + .2);
fire.castShadow = true;
fire.shadow.mapSize.set(256, 256);
fire.shadow.bias = -.004;
fire.shadow.normalBias = .05;
lamp.position.set(plan.lamp.at[0] - .3, 2.6, plan.lamp.at[1] + .65);
export const front = new T.PointLight('#ffffff', 15, 0, 1.5); // a soft light that turns with the view
scene.add(sky, sun, sun.target, fire, lamp, front);

const LIGHTS = {
  day: { sky: 1.7, ground: '#c09878', sun: 1.9, from: [13, 15, 8.5], fire: 3, front: 0 },
  evening: { sky: 1.15, ground: '#a08478', sun: 1.35, from: [15, 9, 10], fire: 14, front: 7 },
  night: { sky: .8, ground: '#888888', sun: .62, from: [11, 14, 9], fire: 26, front: 15 },
};
export function light(time, lampOn) {
  const now = LIGHTS[time];
  sky.intensity = now.sky;
  sky.groundColor.set(now.ground);
  sun.intensity = now.sun;
  sun.position.set(...now.from);
  fire.intensity = now.fire;
  front.intensity = now.front;
  lamp.intensity = lampOn ? 11 : 0;
}
