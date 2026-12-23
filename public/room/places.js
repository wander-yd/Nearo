// Where people sit, and how the camera looks at the room. Plain numbers with no
// 3D library, so the picture version can use them too.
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

// Every spot a person can sit on. at: [x, height, y], turn: which way they face.
export const spots = {
  chair: { at: [1.42, 0, 6.07], turn: Math.PI / 2 },
  sofaLeft: { at: [5.15, 0, 1.28], turn: 0 },
  sofaRight: { at: [7.25, 0, 1.28], turn: 0 },
  deskLeft: { at: [3.95, 0, 7.9], turn: 0 },
  deskRight: { at: [6.05, 0, 7.9], turn: 0 },
};
// Where each seat's person goes for each pose, so two people never share a spot.
const goes = [
  { sit: 'chair', rest: 'sofaLeft', eat: 'sofaLeft', phone: 'chair', laptop: 'deskLeft', focus: 'deskLeft' },
  { sit: 'sofaRight', rest: 'sofaRight', eat: 'sofaRight', phone: 'sofaRight', laptop: 'deskRight', focus: 'deskRight' },
];
export const spotFor = (index, who) => goes[index][who?.pose] ?? goes[index].sit; // cats and empty seats: the usual spot
export const atDesk = spot => spot.startsWith('desk');

export const seats = [
  { hair: ['#6b4030', '#87563c'], look: { hair: 'short', shirt: 0 } },
  { hair: ['#4a2f38', '#66444d'], look: { hair: 'long', shirt: 1 } },
];
export const cushion = .92; // height of every seat

// Shirt colours a person can pick: green, purple, blue, orange.
export const shirts = ['#8fb06a', '#b48aa8', '#7fa6c9', '#e0a066'];

// Pixels per unit of length, before the picture is enlarged.
const UNIT = 12.4 * Math.sqrt(1.5);
export const FULL = { width: 232, height: 226 }; // the whole room at any angle fits in this
export const SHEET = { width: 244, height: 236, across: 8, angles: 40 }; // one stored picture

export function camera(angle, near) {
  const c = Math.cos(angle), s = Math.sin(angle), l = Math.sqrt(1.5);
  return {
    target: near ? [5.4, 1.7, 4.6] : [5, 2.25, 5],
    zoom: near ? 1.6 : 1,
    unit: UNIT * (near ? 1.6 : 1),
    toward: [c / l, Math.SQRT1_2 / l, s / l],
    right: [s, 0, -c],
    up: [-c * Math.SQRT1_2 / l, 1 / l, -s * Math.SQRT1_2 / l],
  };
}

// Where a point of the room lands, in pixels right of and above the middle of the picture.
export function project(view, point) {
  const d = point.map((v, i) => v - view.target[i]);
  const dot = axis => d.reduce((sum, v, i) => sum + v * axis[i], 0) * view.unit;
  return [dot(view.right), dot(view.up)];
}

// The point just above the head of whoever sits on this spot, for the bubble.
export function overHead(spot, cat) {
  const { at, turn } = spots[spot], forward = .35;
  return [at[0] + Math.sin(turn) * forward, cat ? 2.3 : 3.75, at[2] + Math.cos(turn) * forward];
}
