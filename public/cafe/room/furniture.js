// The café: two tables for two and a counter with a penguin behind it. It has the same exports as
// ../room/furniture.js, because view.js draws both; what the café does not have is empty.
import { T, scene, moved, shape, box, soft, drum, group, onWall, joinStill, dice } from './shapes.js';
import { penguin } from './animals.js';
import { plan, seats } from './places.js';

const W = 10, H = 6.2, wood = '#a87650', dark = '#5e3b2a', brass = '#efb552', cream = '#f6e8cc', red = '#c8584c';
const pick = (list, i) => list[i % list.length], roll = dice(9);

// ---- floor: big tiles in two warm tones
box(0, 0, -.9, W, W, .72, '#4b3a3c');
for (let i = 0; i < 8; i++) for (let k = 0; k < 8; k++) box(i * 1.25, k * 1.25, -.18, 1.25, 1.25, .18, (i + k) % 2 ? '#d9bf98' : '#c08a68', { id: 'floor' + (i + k) % 2, flat: true });

const RAIL = 2.2;
function buildWall(side, id, planks, paint, flat) {
  const alongY = side % 2 === 1, at = side < 3 ? -.22 : W;
  const slab = (u, h, length, height, colour, from = at, deepness = .22, options) =>
    alongY ? box(from, u, h, deepness, length, height, colour, { flat, ...options }) : box(u, from, h, length, deepness, height, colour, { flat, ...options });
  const inside = d => (side < 3 ? 0 : W - d);
  for (let k = 0; k < 13; k++) slab(k * W / 13, 0, W / 13, RAIL, pick(planks, k), at, .22, { id });
  slab(0, RAIL, W, H - RAIL, paint, at, .22, { id: id + 'top' });
  slab(0, 0, W, .3, '#2f4a49', inside(.1), .1, { id: 'trim' });
  slab(0, RAIL - .08, W, .2, '#2f4a49', inside(.1), .1, { id: 'trim' });
  slab(-.26, H, W + .52, .22, '#4a2f28', side < 3 ? -.26 : W - .1, .36, { id: 'trim' });
}
const bulbs = side => { // a string of lights that sags between its hooks
  for (let k = 0; k <= 20; k++) {
    const u = .3 + k * .47, h = 5.75 - .32 * Math.sin((k % 5) / 5 * Math.PI), at = side === 1 ? [.2, u] : [u, .2];
    box(at[0] - .03, at[1] - .03, h, side === 1 ? .05 : .47, side === 1 ? .47 : .05, .05, '#4a2f28', { id: 'cord', flat: true });
    if (k % 2) box(at[0] - .09, at[1] - .09, h - .2, .2, .2, .2, '#ffe39a', { id: 'candle', flat: true });
  }
};
onWall(1, () => {
  buildWall(1, 'wall', ['#55807a', '#4d766f'], '#ecd9b4', false);
  // menu board: a cup, a cake, a book, each with chalk lines
  box(0, 5.35, 3.15, .12, 3.7, 2.1, dark, { id: 'board' });
  box(.06, 5.5, 3.3, .1, 3.4, 1.8, '#33403f', { id: 'slate', flat: true });
  const chalk = (y, h, rows, colour) => rows.forEach((row, r) => [...row].forEach((c, i) => c === '#' && box(.17, y - i * .125, h - r * .125, .03, .125, .125, colour, { id: 'detail', flat: true })));
  chalk(8.55, 4.75, ['.#.#...', '.......', '#####..', '#####.#', '######.', '.###...'], '#fff6e4');
  chalk(7.35, 4.75, ['..#....', '.###...', '#####..', '#####..', '#####..'], '#f0a8a0');
  chalk(6.3, 4.6, ['##.##', '#####', '#####', '##.##'], brass);
  for (const y of [8.55, 7.35, 6.3]) box(.17, y - .55, 3.62, .03, .65, .1, '#cfd8cf', { id: 'detail', flat: true });
  // shelf with cups and jars
  box(0, 4.7, 2.55, .5, 4.9, .14, dark, { id: 'shelf' });
  for (const [i, c] of ['#c85a4a', '#fff6e4', '#5f8fa8', '#efb552', '#fff6e4', '#7a9a55', '#c85a4a'].entries()) drum(.17, .14, .3, 7, c, [.28, 2.84, 5 + i * .66], { id: 'cup' + i % 2 });
  bulbs(1);
});
onWall(2, () => {
  buildWall(2, 'wallb', ['#4d766f', '#466c66'], '#e0cba4', false);
  // the shop window, nearly as wide as the wall
  box(2.0, 0, 2.3, 6.9, .1, 3.1, dark, { id: 'frame2' });
  box(2.2, .02, 2.5, 6.5, .12, 2.7, '#2b3f78', { id: 'sky', flat: true });
  for (const [x, w, h] of [[2.2, 1.7, .7], [3.7, 1.6, 1.05], [5.2, 1.5, .75], [6.6, 2.1, 1.2]]) box(x, .05, 2.5, w, .12, h, '#3d5a86', { id: 'hill', flat: true });
  drum(.27, .27, .06, 10, '#fff3c4', [4.7, 4.55, .17], { id: 'moon', flat: true }).rotation.x = Math.PI / 2;
  for (const x of [4.25, 6.45]) box(x, .06, 2.5, .13, .14, 2.7, dark, { id: 'bar' });
  box(1.9, .05, 2.2, 7.1, .5, .14, dark, { id: 'sill' });
  // striped awning over it
  for (let k = 0; k < 12; k++) {
    const colour = k % 2 ? cream : red, x = 1.7 + k * .625, awning = { id: 'awning', flat: true };
    const cloth = box(x, 0, 5.05, .625, .75, .12, colour, awning);
    cloth.rotation.x = .5;
    cloth.position.z = .36;
    box(x, .62, 4.68, .625, .1, .28, colour, awning);
  }
  for (const x of [2.7, 8.2]) {
    drum(.2, .16, .3, 7, '#c97a50', [x, 2.48, .34], { id: 'smallpot' });
    shape(new T.IcosahedronGeometry(.3, 0), '#77b058', [x, 2.8, .34], { id: 'smallplant' });
  }
});
onWall(3, () => {
  buildWall(3, 'wall', ['#55807a', '#4d766f'], '#ecd9b4', true);
  const flat = { flat: true };
  box(W - .12, 6.35, 0, .12, 2.7, 4.9, dark, flat);
  box(W - .18, 6.6, 0, .1, 2.2, 4.65, red, flat);
  box(W - .24, 6.95, 2.1, .08, 1.5, 2.1, '#bfe0e4', flat);
  box(W - .34, 6.8, 1.85, .16, .2, .2, brass, flat);
});
onWall(4, () => {
  buildWall(4, 'wallb', ['#4d766f', '#466c66'], '#e0cba4', true);
  for (const [x, colour] of [[1.6, '#7ba6b8'], [4.2, '#d98a94'], [6.8, brass]]) {
    box(x, W - .14, 3.2, 1.6, .14, 1.6, dark, { flat: true });
    box(x + .18, W - .2, 3.38, 1.24, .1, 1.24, colour, { flat: true });
  }
});

// ---- counter
soft(1.45, 4.9, 0, 1.15, 4.6, 1.75, '#7d4d38', .05, { id: 'counter' });
for (let k = 0; k < 5; k++) box(2.58, 5.02 + k * .89, .25, .07, .78, 1.2, pick(['#94614a', '#8a5842'], k), { id: 'panel' + k % 2 });
soft(1.3, 4.75, 1.75, 1.45, 4.9, .18, '#d9a878', .04, { id: 'top' });
{ // coffee machine
  const o = 1.93;
  soft(1.45, 8.05, o, .95, 1.35, 1.0, red, .1, { id: 'machine' });
  box(2.38, 8.2, o + .12, .06, 1.05, .5, '#3a3540', { id: 'mouth' });
  for (const y of [8.4, 8.85]) box(2.38, y, o + .5, .24, .18, .1, '#d8dde0', { id: 'detail' });
  drum(.12, .1, .2, 7, cream, [2.55, o + .1, 8.5], { id: 'cup0' });
  for (const y of [8.3, 8.6, 8.9]) drum(.13, .11, .2, 7, cream, [1.95, o + 1.1, y], { id: 'cup1' });
}
{ // cakes under glass, two shelves
  const o = 1.93;
  box(1.55, 5.0, o, .95, 1.75, .1, dark, { id: 'case' });
  box(1.55, 5.0, o + .95, .95, 1.75, .1, dark, { id: 'case' });
  for (const [x, y] of [[1.57, 5.02], [2.4, 5.02], [1.57, 6.65], [2.4, 6.65]]) box(x, y, o, .08, .08, 1, dark, { id: 'case' });
  for (const [y, sponge, icing] of [[5.35, '#f0a8a0', '#fff6e4'], [5.88, '#c98a4a', '#5a3426'], [6.4, '#8fb06a', '#fff6e4']]) {
    drum(.22, .22, .26, 9, sponge, [2.05, o + .23, y], { id: 'cake' + y });
    drum(.22, .22, .08, 9, icing, [2.05, o + .4, y], { id: 'icing' + y });
    box(1.99, y - .06, o + .44, .12, .12, .12, '#d8453f', { id: 'detail' });
  }
}

// ---- the two tables, a stool for each person
const table = (at, turn, tops, mugs) => moved([0, 0], at, { turn }, () => {
  soft(-2.6, -.65, 1.3, 5.2, 1.3, .2, '#b98660', .05, { id: 'table' + turn });
  for (const x of [-2.35, 2.1]) box(x, -.4, 0, .25, .8, 1.3, '#3a3540', { id: 'tableleg' });
  for (const [i, x] of [-1.35, 1.35].entries()) {
    drum(.42, .5, .72, 8, '#8f6040', [x, .36, -1.35], { id: 'stool' + turn + x });
    drum(.54, .54, .2, 10, tops[i], [x, .82, -1.35], { id: 'seat' + turn + x });
    const m = x + .72; // a cup beside each, with foam
    drum(.27, .27, .05, 9, cream, [m, 1.53, .1], { id: 'saucer', flat: true });
    drum(.2, .15, .28, 8, mugs[i], [m, 1.69, .1], { id: 'mug' + i });
    drum(.15, .15, .03, 8, '#f0d9b0', [m, 1.84, .1], { id: 'foam', flat: true });
  }
  drum(.13, .16, .32, 7, '#7fa6c9', [-.12, 1.66, -.25], { id: 'vase' });
  shape(new T.IcosahedronGeometry(.17, 0), '#f0a8a0', [-.12, 1.98, -.25], { id: 'flower' });
});
table(plan.window, 0, ['#c85a4a', brass], ['#5f8fa8', '#c85a4a']);
table(plan.wall, Math.PI / 2, ['#74a78e', '#6b8ca4'], ['#7a9a55', '#efb552']);

// ---- plants
for (const [x, y, s] of [[.95, .95, 1], [9.15, .95, .85]]) moved([0, 0], [x, y], { size: [s, s, s] }, () => {
  drum(.52, .38, .85, 8, '#b5653f', [0, .42, 0], { id: 'pot' });
  drum(.6, .6, .2, 8, '#c97a50', [0, .88, 0], { id: 'potrim' });
  for (let k = 0; k < 10; k++) {
    const leaf = new T.ConeGeometry(.2, 1.9 + roll() * .7, 4);
    leaf.scale(1, 1, .35);
    leaf.translate(0, 1.05, 0);
    const mesh = shape(leaf, k % 3 ? '#4f8a4a' : '#77b058', [0, .85, 0], { id: 'leaf' + k % 4 });
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(k < 2 ? .12 : .45 + (k % 3) * .16, k * 2.4, 0);
  }
});
joinStill(scene);

// ---- whoever makes the coffee
const stand = group(scene, [.72, .55, 7.35], Math.PI / 2), host = penguin(4, false, '', { wear: ['bow'] });
host.root.scale.setScalar(1.15);
stand.add(host.root);
host.move();

const sky = new T.HemisphereLight('#ffffff', '#888888', .8), sun = new T.DirectionalLight('#ffffff', .62);
sun.target.position.set(5, 0, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: .1, far: 40 });
sun.shadow.bias = -.0012;
sun.shadow.normalBias = .05;
const lamps = [[7.6, 4.6, 5.2], [7.2, 4.6, 7.4], [2.2, 4.4, 6.6]].map(at => { const l = new T.PointLight('#ffffff', 10, 0, 1.4); l.position.set(...at); return l; });
export const front = new T.PointLight('#ffffff', 15, 0, 1.5);
scene.add(sky, sun, sun.target, ...lamps, front);
const LIGHTS = {
  day: { sky: 1.7, ground: '#c09878', sun: 1.9, from: [13, 15, 8.5], lamp: 1.5, front: 0 },
  evening: { sky: 1.15, ground: '#a08478', sun: 1.35, from: [15, 9, 10], lamp: 6, front: 7 },
  night: { sky: .8, ground: '#888888', sun: .62, from: [11, 14, 9], lamp: 10, front: 14 },
};
export function light(time) {
  const now = LIGHTS[time];
  sky.intensity = now.sky;
  sky.groundColor.set(now.ground);
  sun.intensity = now.sun;
  sun.position.set(...now.from);
  front.intensity = now.front;
  for (const lamp of lamps) lamp.intensity = now.lamp;
}

export const outdoor = seats.map(() => group(scene)), pot = group(scene), plant = group(scene), radioModels = {};
export const flicker = () => {}, furnish = () => {};
