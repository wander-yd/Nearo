// Where people sit, and how the camera looks at the room. Plain numbers with no
// 3D library, so the picture version can use them too.
import { hoodUp, onHead, presets } from '../looks.js';

export const TAU = Math.PI * 2;
export const DIAGONAL = Math.PI / 4;
export const STEP = TAU / 40; // 9 degrees: the first view and all four corners are stops

// Where the furniture stands: at [x, y] is its middle, turn the way it faces, size makes it smaller.
// The fire and the window are on the walls people see first, so nothing tall stands in front of them.
export const plan = {
  fire: 2.6,
  radio: { at: [.72, 8.72], size: .78 },
  sofa: { at: [6.2, 1.28] },
  lamp: { at: [9.25, .75], size: .9 },
  table: { at: [5.7, 4.35], size: .75 },
  rug: [3, 2.6, 5.4, 3.8], // x, y, length, width
  chair: { at: [1.42, 6.07], turn: Math.PI / 2 },
  desk: { at: [5, 9.25] },
  books: [2.05, 8.9],
  plant: { at: [8.05, 9.3], size: .8 },
};

// The radios to choose from; the first is the usual one, and the one in the stored pictures of the room.
export const radios = ['tapes', 'boombox', 'wooden'];

// Things in the room that can be tapped. The page has an element for each, with its
// name in data-object; room.js lays it over the thing. at: the middle, [x, height, y];
// size: [length along the wall, height, depth]; wall: 1 to 4 as in furniture.js, it hides together with it.
// Without a wall it stands free along wall 1 and can be tapped from every side.
// seen: how far the view can turn from straight in front of the wall, either way, before
// something else on the wall is in the way.
// inside: not in the yard.
export const objects = {
  fire: { wall: 1, at: [1.5, .95, plan.fire], size: [1.7, 1.5] },
  clock: { inside: true, wall: 1, at: [1.18, 4.75, plan.fire], size: [1.8, 1.8] },
  album: { inside: true, wall: 1, at: [.13, 4.1, 4.88], size: [2.24, 1.74], seen: [-1, 1.15] }, // the two of you, between the chimney and the shelves
  books: { inside: true, wall: 1, at: [.3, 4.25, 7.75], size: [2.95, 2.4, .6] }, // both shelves
  radio: { at: [.72, 2.2, plan.radio.at[1]], size: [2.05, 1.7, .85] }, // holds every one of `radios`, on its cabinet
};

// Every spot a person can be on. at: [x, height, y], turn: which way they face.
// A seat also says how far forward people sit, so their feet reach past its front edge,
// and how high its top is.
export const spots = {
  chair: { at: [1.42, 0, 6.07], turn: Math.PI / 2, forward: .5, top: .8 },
  sofaLeft: { at: [5.15, 0, 1.28], turn: 0, forward: .62, top: .92 },
  sofaRight: { at: [7.25, 0, 1.28], turn: 0, forward: .62, top: .92 },
  deskLeft: { at: [3.95, 0, 7.9], turn: 0, forward: .35, top: .92 },
  deskRight: { at: [6.05, 0, 7.9], turn: 0, forward: .35, top: .92 },
  // on their feet, on either side of the pot
  fireLeft: { at: [2.8, 0, 1.2], turn: -.15, standing: true },
  fireRight: { at: [2.7, 0, 3.95], turn: -2.5, standing: true },
  // ready to go out, by the shoes
  outLeft: { at: [7.9, 0, 5.4], turn: .3, standing: true },
  outRight: { at: [7.95, 0, 7.6], turn: .3, standing: true },
  // room to exercise, beside each other as the room is first seen
  fitLeft: { at: [7.65, 0, 7.25], turn: .75, standing: true },
  fitRight: { at: [8.3, 0, 4.35], turn: .75, standing: true },
};
export const CAT = .35; // the cat curls up further back
// Where each seat's person goes for each pose, so two people never share a spot.
// On the free floor by the door the first person stays in front and the second behind, whatever each does.
const goes = [
  { sit: 'chair', rest: 'sofaLeft', eat: 'sofaLeft', phone: 'chair', laptop: 'deskLeft', focus: 'deskLeft', cook: 'fireLeft', out: 'outRight', walk: 'fitLeft', gym: 'fitLeft', yoga: 'fitLeft', draw: 'fitLeft', clean: 'fitLeft', water: 'fitLeft', bath: 'fitLeft', code: 'deskLeft', nap: 'deskLeft' },
  { sit: 'sofaRight', rest: 'sofaRight', eat: 'sofaRight', phone: 'sofaRight', laptop: 'deskRight', focus: 'deskRight', cook: 'fireRight', out: 'outLeft', walk: 'fitRight', gym: 'fitRight', yoga: 'fitRight', draw: 'fitRight', clean: 'fitRight', water: 'fitRight', bath: 'fitRight', code: 'deskRight', nap: 'deskRight' },
];
export const spotFor = (index, who) => goes[index][who?.pose] ?? goes[index].sit; // cats and empty seats: the usual spot
export const atDesk = spot => spot.startsWith('desk');

// The small pictures of someone doing each thing, in the order they are stored in.
// middle: where the picture's middle is, seen from their spot: [x, height, y]; from: the angle it is seen from, else from in front of them; time: else by day.
export const TILE = { width: 80, height: 80 };
export const tiles = {
  here: { pose: 'sit', middle: [0, 1.75, .2] }, rest: { pose: 'rest', middle: [0, 1.75, .45] }, eat: { pose: 'eat', middle: [0, 1.75, .45] },
  cook: { pose: 'cook', from: DIAGONAL }, phone: { pose: 'phone' }, laptop: { pose: 'laptop', middle: [0, 1.4, .5] },
  sleep: { pose: 'sleep', time: 'evening', middle: [.35, 1.75, 0] }, out: { pose: 'out', middle: [.25, 1.7, -.2], from: DIAGONAL }, read: { pose: 'read', middle: [.4, 1.45, 0] }, drink: { pose: 'drink' },
  gym: { pose: 'gym', middle: [0, 1.75, 0] }, yoga: { pose: 'yoga', middle: [0, 1.6, 0] }, write: { pose: 'focus', middle: [0, 1.4, .5] },
  draw: { pose: 'draw', middle: [.35, 1.6, -.2], from: DIAGONAL }, game: { pose: 'game', middle: [.4, 1.55, 0] }, guitar: { pose: 'guitar', middle: [.4, 1.55, 0] },
  clean: { pose: 'clean', middle: [.1, 1.15, .1] }, water: { pose: 'water', middle: [.3, 1.35, .3] }, bath: { pose: 'bath', middle: [0, 1.55, 0] },
  code: { pose: 'code', middle: [0, 1.5, .4] }, music: { pose: 'music', middle: [.2, 1.8, 0] }, knit: { pose: 'knit', middle: [.4, 1.55, 0] }, nap: { pose: 'nap', middle: [0, 1.4, .5] },
  walk: { pose: 'walk', middle: [0, 1.7, 0] },
};
// The angle that shows the face of whoever is on this spot.
export const facing = spot => TAU / 4 - spots[spot].turn + (spots[spot].turn ? 2 : -2) * STEP;

// What people wear until they pick something themselves.
export const seats = [{ look: presets.black }, { look: presets.white }];

// Pixels per unit of length, before the picture is enlarged.
const UNIT = 12.4 * Math.sqrt(1.5);
export const FULL = { width: 232, height: 226 }; // the whole room at any angle fits in this
export const LIFTS = [-15, 0, 15]; // looking from lower, as usual or higher, in degrees; the outer two are the limits
const USUAL = Math.asin(1 / Math.sqrt(3)); // about 35 degrees above the floor
export const fullHeight = lift => FULL.height + Math.max(0, lift) * 2.4; // from higher up the floor reaches further up and down
export const SHEET = { width: 244, height: 236, across: 8, angles: 40 }; // one stored picture

// near: closer to the two people. around: closer, with this spot or this [x, height, y] in the middle.
// lift: how many degrees higher than usual, see LIFTS.
export function camera(angle, near, around, lift = 0) {
  const c = Math.cos(angle), s = Math.sin(angle), high = Math.sin(USUAL + lift * TAU / 360), flat = Math.cos(USUAL + lift * TAU / 360), at = Array.isArray(around) ? around : around && spots[around].at;
  return {
    target: at ? [at[0], Array.isArray(around) ? at[1] : 2.05, at[2]] : near ? [5.4, 1.7, 4.6] : [5, 2.25, 5],
    zoom: near || around ? 1.6 : 1,
    unit: UNIT * (near || around ? 1.6 : 1),
    toward: [c * flat, high, s * flat],
    right: [s, 0, -c],
    up: [-c * high, flat, -s * high],
  };
}

// Where a point of the room lands, in pixels right of and above the middle of the picture.
export function project(view, point) {
  const d = point.map((v, i) => v - view.target[i]);
  const dot = axis => d.reduce((sum, v, i) => sum + v * axis[i], 0) * view.unit;
  return [dot(view.right), dot(view.up)];
}

// The box around an object on the picture, or null when its wall has dissolved or the
// object cannot be seen from there.
export function objectBox(view, angle, { wall, at, size: [length, height, depth = 0], seen: [from, to] = [-1.32, 1.32] }) {
  const side = angle - (wall - 1) * Math.PI / 2, turned = side - Math.round(side / TAU) * TAU;
  if (wall && (turned < from || turned > to)) return null;
  const [x, z] = wall % 2 === 0 ? [length, depth] : [depth, length];
  const corners = [-.5, .5].flatMap(a => [-.5, .5].flatMap(b => [-.5, .5].map(c => project(view, [at[0] + a * x, at[1] + b * height, at[2] + c * z]))));
  const [xs, ys] = [0, 1].map(i => corners.map(corner => corner[i]));
  return { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) };
}

// The point just above the head of whoever is there, for the bubble. where: a spot, or a place on the way.
export function overHead({ at, turn, forward = 0 }, who) {
  if (who.cat) forward = CAT;
  return [at[0] + Math.sin(turn) * forward, at[1] + (who.cat ? (who.cat !== 'cat' || who.plans ? 2.95 : 2.3) + (who.style?.wear.length ? .3 : 0) : who.look && (hoodUp(who.look) || who.look.extras.some(name => onHead.includes(name))) ? 4 : 3.75), at[2] + Math.cos(turn) * forward];
}
