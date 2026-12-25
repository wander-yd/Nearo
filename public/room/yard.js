// The yard behind the cabin. Seats, fire, tables and the radio stand where they do indoors, so every pose and
// every walk works in both places. view.js fetches this file when someone first goes out, so a home that stays
// indoors pays nothing for it. Only one of the two places is ever seen.
import { T, scene, group, another, box, soft, drum, shape, onWall, joinParts, dyed, dye } from './shapes.js';
import { flames, pot, radioModels } from './furniture.js';
import { plan, seats } from './places.js';

const W = 10, snow = '#eef2f6', bark = '#6a4634', log = '#8a5f42', plank = '#a87650', iron = '#3a3540';
const shared = new Set([...flames, pot, ...Object.values(radioModels)]); // in both places
const home = group(scene), yard = group(scene), winter = group(yard), spring = group(yard), stand = group(yard), rainy = group(yard);
for (const o of scene.children.slice()) if (!o.isLight && o !== yard && o !== home && !shared.has(o) && !o.userData.person) home.add(o);
scene.updateMatrixWorld(true);
for (const flame of flames) scene.attach(flame); // out of the fireplace, so it burns in both places
const flameAt = flames.map(flame => flame.position.x);

const falls = [], umbrellas = [], WIDE = 1.45; // how far an umbrella reaches
another(() => {
  const ground = dyed('ground', snow), path = dyed('path', '#ccd6e0');
  const to = yard, flat = { to, flat: true }, white = { to: winter, flat: true }, small = { flat: true, id: 'detail' };
  box(0, 0, -.9, W, W, .5, '#5a4238', { to, id: 'earth' });
  box(0, 0, -.42, W, W, .42, ground, { ...flat, id: 'ground' });
  // trodden: from the door to the fire, the bench, the table and the radio
  for (const [x, y, dx, dy] of [[3.0, .3, 1.35, 7.3], [4.3, 2.45, 3.9, .95], [7.15, 3.3, 1, 4.6], [4.3, 6.4, 2.9, .8], [2.2, 7.4, 1.2, .9]]) box(x, y, 0, dx, dy, .03, path, { ...flat, id: 'path' });

  // ---- the cabin from outside: its door, a lit window and little lamps under the roof
  onWall(2, () => {
    for (let k = 0; k < 10; k++) box(2.2, -.22, k * .5, 7.8, .3 + (k % 2) * .05, .5, k % 2 ? '#8a5a40' : '#96653f', { ...flat, id: 'logs' + k % 2 });
    box(1.9, -.3, 4.86, 8.3, 1.05, .16, '#6a4030', { to, id: 'eave' });
    box(1.9, -.3, 5.02, 8.3, 1.1, .16, '#7a4c38', { to, id: 'roof' });
    box(1.9, -.3, 5.12, 8.3, 1.2, .26, snow, { ...white, id: 'roofsnow' });
    box(2.92, .05, 0, 1.56, .16, 3.75, '#6a4030', { ...flat, id: 'doorframe' });
    box(3.08, .12, 0, 1.24, .14, 3.58, '#b98252', { ...flat, id: 'door' });
    box(3.36, .2, 2.05, .68, .1, .95, '#ffd98a', { ...flat, id: 'shade' });
    box(3.66, .26, 2.05, .09, .07, .95, '#6a4030', { ...flat, id: 'doorframe' });
    box(4.08, .24, 1.6, .14, .12, .16, '#efb552', { to, ...small });
    box(2.95, .1, 0, 1.5, .75, .1, '#8f6040', { ...flat, id: 'step' });
    box(5.6, .06, 2.75, 2.5, .12, 1.75, '#6a4030', { ...flat, id: 'window' });
    box(5.78, .1, 2.92, 2.14, .12, 1.4, '#ffd98a', { ...flat, id: 'shade' });
    box(6.78, .16, 2.92, .13, .1, 1.4, '#6a4030', { ...flat, id: 'window' });
    box(5.78, .16, 3.55, 2.14, .1, .12, '#6a4030', { ...flat, id: 'window' });
    for (let k = 0; k < 11; k++) { const x = 2.3 + k * .73; box(x, .8, 4.62 - Math.abs(Math.sin(k * .785)) * .34, .22, .22, .24, ['#ffe08a', '#ffb56a', '#fff0c0'][k % 3], { ...flat, id: 'shade' }); }
    for (let k = 0; k < 8; k++) box(2.7 + k * .93, .78, 4.5 - (k % 3) * .1, .12, .12, .36 + (k % 3) * .1, '#bcd4e6', { ...white, ...small });
  });

  // ---- a fence all round, each side gone when it would be in the way
  const fence = (wall, from) => onWall(wall, () => {
    const alongY = wall % 2 === 1, at = wall < 3 ? .02 : W - .22;
    const put = (u, out, h, length, deep, tall, colour, options) => (alongY ? box(at + out, u, h, deep, length, tall, colour, options) : box(u, at + out, h, length, deep, tall, colour, options));
    for (let u = from; u < W; u += 1.24) {
      put(u, 0, 0, .26, .2, 1.55, log, { ...flat, id: 'post' });
      put(u - .04, -.03, 1.55, .34, .26, .13, snow, { ...white, id: 'cap' });
    }
    for (const h of [.5, 1.05]) put(0, .05, h, W, .1, .2, '#9a6d4c', { ...flat, id: 'rail' });
  });
  fence(1, .5); fence(3, .5); fence(4, .5);

  const fir = (x, y, size, n, flat = false) => {
    drum(.16 * size, .2 * size, .7 * size, 6, bark, [x, .35 * size, y], { to, flat, id: 'trunk' + n });
    for (const [i, [r, h, tall]] of [[1.15, .5, 1.5], [.9, 1.4, 1.35], [.6, 2.25, 1.2]].entries()) {
      shape(new T.ConeGeometry(r * size, tall * size, 8), i % 2 ? '#4a7f5f' : '#3f6f55', [x, (h + tall / 2) * size, y], { to, flat, id: 'fir' + n + i });
      shape(new T.ConeGeometry(r * size * .57, tall * size * .5, 8), snow, [x, (h + tall * .775) * size, y], { ...white, id: 'firsnow' + n + i });
    }
  };
  onWall(1, () => { fir(.95, .9, 1.2, 'a'); fir(.8, 4.45, .85, 'b'); });
  // hidden in the first view, where a shadow of nothing would look like a hole
  onWall(3, () => fir(9.1, 4.3, 1.15, 'c', true));
  onWall(4, () => fir(2.6, 9.3, .9, 'd', true));

  // ---- the camp fire, with an iron stand for the pot
  for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; soft(1.55 + Math.cos(a) * .85 - .2, plan.fire + Math.sin(a) * .85 - .2, 0, .42, .42, .32, k % 2 ? '#94806f' : '#a88f7e', .08, { to, id: 'ring' + k % 3 }); }
  for (const turn of [.5, -.6, 1.6]) drum(.12, .12, 1.35, 6, bark, [1.55, .22, plan.fire], { to, id: 'firelog' + turn }).rotation.set(Math.PI / 2, 0, turn);
  box(.42, plan.fire - .15, 0, .1, .1, 1.86, iron, { to: stand, id: 'stand' });
  box(.42, plan.fire - .14, 1.74, 1, .08, .08, iron, { to: stand, id: 'stand' });

  // ---- a bench with a blanket, where the sofa is
  {
    const [x, y] = plan.sofa.at;
    soft(x - 2.3, y - .75, .42, 4.6, 1.5, .5, plank, .1, { to, id: 'bench' });
    soft(x - 2.3, y - .9, .9, 4.6, .3, 1.0, '#94633f', .08, { to, id: 'benchback' });
    for (const k of [-1.8, 1.4]) box(x + k, y - .5, 0, .4, 1, .45, bark, { to, id: 'leg' });
    box(x - 2.3, y - .92, 1.88, 4.6, .34, .1, snow, { ...white, id: 'cap' });
    for (let i = 0; i < 4; i++) for (let k = 0; k < 5; k++) box(x + 1.3 + i * .24, y - .5 + k * .26, .92, .24, .26, .05, i % 2 && k % 2 ? '#a8483f' : i % 2 || k % 2 ? '#d58a70' : '#f3e3c3', { to, id: 'blanket' });
  }
  { // a seat from a tree trunk
    const [x, y] = plan.chair.at, seat = group(yard, [x, 0, y], plan.chair.turn);
    soft(-.95, -.8, 0, 1.9, 1.6, .7, log, .16, { to: seat, id: 'stump' });
    soft(-.95, -.95, .5, 1.9, .4, 1.5, '#94633f', .1, { to: seat, id: 'stumpback' });
    soft(-.8, -.5, .68, 1.6, 1.2, .12, '#5f8f8a', .05, { to: seat, id: 'cushion' });
  }
  { // a crate with two mugs
    const [x, y] = plan.table.at;
    soft(x - .95, y - .65, 0, 1.9, 1.3, .62, log, .05, { to, id: 'crate' });
    for (const [a, b, colour] of [[-.45, .1, '#5f8fa8'], [.4, -.1, '#c85a4a']]) {
      drum(.2, .17, .36, 8, colour, [x + a, .8, y + b], { to, id: 'mug' + (a > 0) });
      drum(.15, .15, .03, 8, '#fff6e4', [x + a, .98, y + b], { ...flat, id: 'milk' });
    }
  }
  { // a picnic table with a lantern, where the desk is
    const [x, y] = plan.desk.at;
    soft(x - 2.2, y - .6, 1.3, 4.4, 1.2, .2, plank, .05, { to, id: 'tabletop' });
    for (const k of [-1.7, 1.45]) box(x + k, y - .5, 0, .25, 1, 1.3, bark, { to, id: 'leg' });
    for (const k of [-1.05, 1.05]) drum(.5, .55, .92, 9, log, [x + k, .46, y - 1.35], { to, id: 'stool' + (k > 0) });
    drum(.17, .2, .42, 7, '#ffd98a', [x, 1.75, y], { ...flat, id: 'shade' });
    drum(.22, .22, .08, 7, iron, [x, 2, y], { ...flat, id: 'lanterntop' });
  }
  { // a wooden box for the radio, and logs for the fire
    const [x, y] = plan.radio.at;
    soft(x - .6, y - 1.15, 0, 1.2, 2.3, 1.35, '#8f6040', .05, { to, id: 'radiobox' });
    for (const [a, h] of [[-.28, .15], [.02, .15], [.32, .15], [-.13, .41], [.17, .41]]) drum(.15, .15, .95, 7, h > .3 ? '#9a6d4c' : log, [plan.books[0] + .3 + a, h, plan.books[1] + .35], { to, id: 'wood' + h }).rotation.x = Math.PI / 2;
  }
  { // a lamp post where the lamp is
    const [x, y] = [9.25, 1.35];
    box(x - .09, y - .09, 0, .18, .18, 2.5, bark, { to, id: 'lamppost' });
    drum(.24, .28, .5, 7, '#ffeeb0', [x, 2.72, y], { ...flat, id: 'shade' });
    shape(new T.ConeGeometry(.42, .3, 7), iron, [x, 3.12, y], { to, id: 'lampcap' });
  }

  // ---- only when it snows: a snowman
  {
    const man = { to: winter }, x = 8.85, y = 8.95;
    for (const [i, [r, h]] of [[.7, .55], [.52, 1.36], [.4, 2.02]].entries()) shape(new T.IcosahedronGeometry(r, 2), '#f6f8fb', [x, h, y], { ...man, id: 'man' + i });
    drum(.44, .44, .17, 9, '#c8443f', [x, 1.72, y], { ...man, id: 'scarf' });
    box(x + .34, y - .28, 1.18, .12, .24, .5, '#c8443f', { ...man, id: 'scarf' });
    const nose = shape(new T.ConeGeometry(.09, .42, 5), '#e8873f', [x + .36, 2.0, y - .36], { ...man, ...small });
    nose.rotation.set(-Math.PI / 2, 0, -Math.PI / 4, 'YXZ');
    for (const [a, b] of [[.4, -.08], [.08, -.4]]) box(x + a - .06, y + b - .06, 2.1, .13, .13, .13, '#33313c', { ...man, ...small });
    drum(.27, .3, .42, 8, '#33313c', [x, 2.55, y], { ...man, id: 'hat' });
    drum(.48, .48, .08, 8, '#33313c', [x, 2.35, y], { ...man, id: 'hat' });
    for (const [px, py, r] of [[5.2, 5.6, .5], [9.3, 6.1, .42], [.7, 7.1, .4]]) { const heap = shape(new T.IcosahedronGeometry(r, 1), snow, [px, 0, py], { ...man, id: 'heap', flat: true }); heap.scale.y = .4; }
  }
  // ---- and when it does not: flowers and tufts of grass
  {
    const bloom = { to: spring, flat: true };
    for (let k = 0; k < 26; k++) {
      const x = 8.4 + (k * .618 % 1) * 1.35, y = 8.3 + (k * .382 % 1) * 1.4;
      box(x - .03, y - .03, 0, .07, .07, .32 + (k % 3) * .09, '#5f9a50', { ...bloom, id: 'stalk' });
      if (k % 2) box(x - .1, y - .1, .34 + (k % 3) * .09, .2, .2, .18, ['#f08aa0', '#ffd95e', '#fff6f0'][k % 3], { ...bloom, ...small });
    }
    for (const [x, y] of [[5.1, 5.5], [5.9, 5.9], [9.3, 6.2], [9.0, 2.9], [.7, 7.1], [2.4, 5.0], [6.4, 7.6], [9.5, 7.2], [4.9, 7.6], [2.5, .5]]) for (const s of [-.12, .03, .16]) box(x + s, y + s * .6, 0, .08, .08, .24 + s, '#86b562', { ...bloom, id: 'tuft' });
  }
  for (const [x, y, r] of [[3.6, 5.2, .5], [7.7, 5.3, .42], [6.3, 6.9, .38], [9.2, 7.3, .36]]) drum(r, r, .03, 10, '#8fb4cc', [x, .035, y], { to: rainy, flat: true, id: 'puddle' });

  // ---- an umbrella for everyone: held on the way, else its long pole stands in the ground
  seats.forEach((_, i) => {
    const all = group(yard), top = group(all), pole = group(all), to = top, id = 'umbrella' + i, [light, dark] = [['#6f9fc4', '#4d7aa3'], ['#e08a7a', '#c2625a']][i % 2];
    for (let k = 0; k < 8; k++) shape(new T.ConeGeometry(WIDE, .75, 1, 1, true, k * Math.PI / 4, Math.PI / 4), k % 2 ? light : dark, [0, .3, 0], { to, id });
    drum(.05, .07, .3, 5, bark, [0, .8, 0], { to, id: 'handle' });
    box(.72, -.5, -2.2, .1, .1, 2.4, bark, { to, id: 'handle' });
    box(.72, -.5, -4.4, .1, .1, 2.3, bark, { to: pole, id: 'handle' });
    umbrellas.push({ all, pole });
    yard.remove(all);
  });

  // ---- what falls: many small pieces in one shape
  let seed = 7;
  const next = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (const [name, many, wide, tall, step, colour] of [['snow', 70, .13, .13, .42, '#ffffff'], ['rain', 80, .06, .5, 1.7, '#a9cbe2']]) {
    const to = group(yard), pieces = [];
    for (let k = 0; k < many; k++) pieces.push(box(0, 0, 0, wide, wide, tall, colour, { to, ...small }));
    joinParts(to);
    const place = to.children[0].geometry.attributes.position, shapeOf = place.array.slice(), each = place.count / many, spot = pieces.map(() => [next() * W, next() * 8, next() * W]);
    Object.assign(to.children[0], { frustumCulled: false }).userData.own = true; // it moves by itself
    falls.push({ name, to, move(beat) {
      for (let k = 0; k < many; k++) {
        const [x, h, y] = spot[k], down = 8 - ((h + beat * step * (.8 + (k % 5) * .1)) % 8), side = name === 'snow' ? Math.sin(beat * .5 + k) * .16 : 0;
        const dry = umbrellas.some(({ all, at }) => all.visible && down < at[1] + .6 && Math.hypot(x + side - at[0], y - at[2]) < WIDE) ? -50 : 0; // out of sight
        for (let i = k * each; i < (k + 1) * each; i++) place.setXYZ(i, shapeOf[i * 3] + x + side, shapeOf[i * 3 + 1] + down + dry, shapeOf[i * 3 + 2] + y);
      }
      place.needsUpdate = true;
    } });
  }
});
joinParts(yard);
for (const { all } of umbrellas) { joinParts(all); all.visible = false; }
yard.visible = false;

let outside = false, wet = false, beats = 0;
export function showYard(on) {
  outside = on;
  yard.visible = on; home.visible = !on;
  flames.forEach((flame, i) => { flame.position.x = flameAt[i] + (on ? .5 : 0); });
}
// index: whose. height: of the top of their head, or 0 for an empty seat. forward: how far in front of the spot they are.
export function shelter(index, spot, height, { at, turn }, forward, walks) {
  const { all, pole } = umbrellas[index], over = umbrellas[index];
  if (all.parent !== spot) spot.add(all);
  all.visible = outside && wet && height > 0;
  all.position.set(0, height + .35, forward);
  pole.visible = !walks;
  over.at = [at[0] + Math.sin(turn) * forward, at[1] + height + .35, at[2] + Math.cos(turn) * forward];
}
export const isOutside = () => outside;
export function yardWeather(weather) {
  const cold = weather === 'snow';
  wet = weather !== 'clear';
  winter.visible = cold; spring.visible = !cold; rainy.visible = weather === 'rain';
  dye('ground', cold ? snow : weather === 'rain' ? '#7d9c5c' : '#93b36a');
  dye('path', cold ? '#ccd6e0' : weather === 'rain' ? '#a88a66' : '#cbb083');
  for (const { name, to, move } of falls) { to.visible = name === weather; if (to.visible) move(beats); }
}
export function fall(beat) { beats = beat % 5040; if (outside) for (const { to, move } of falls) if (to.visible) move(beats); }
export const yardPot = on => { stand.visible = on; };
