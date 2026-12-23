// Where people sit, and how the camera looks at the room. Plain numbers with no
// 3D library, so the picture version can use them too.
export const TAU = Math.PI * 2;
export const DIAGONAL = Math.PI / 4;
export const STEP = TAU / 40; // 9 degrees: the first view and all four corners are stops

// at: [x, height, y] of the middle of each armchair, turn: which way it faces.
export const seats = [
  { at: [8.25, 0, 5.5], turn: 0, chair: ['#5f9079', '#74a78e'], hair: ['#6b4030', '#87563c'], look: { hair: 'short', shirt: 0 } },
  { at: [2.85, 0, 7.35], turn: Math.PI / 2, chair: ['#56748c', '#6b8ca4'], hair: ['#4a2f38', '#66444d'], look: { hair: 'long', shirt: 1 } },
];
export const cushion = .92; // height of the armchair seat

// Shirt colours a person can pick: green, purple, blue, orange.
export const shirts = ['#8fb06a', '#b48aa8', '#7fa6c9', '#e0a066'];

// Pixels per unit of length, before the picture is enlarged.
const UNIT = 12.4 * Math.sqrt(1.5);
export const FULL = { width: 232, height: 226 }; // the whole room at any angle fits in this
export const SHEET = { width: 244, height: 236, across: 8, angles: 40 }; // one stored picture

export function camera(angle, near) {
  const c = Math.cos(angle), s = Math.sin(angle), l = Math.sqrt(1.5);
  return {
    target: near ? [5.3, 1.7, 5.7] : [5, 2.25, 5],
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

// The point just above a seated person's (or cat's) head, for the bubble.
export function overHead(index, cat) {
  const { at, turn } = seats[index], forward = .35;
  return [at[0] + Math.sin(turn) * forward, cat ? 2.3 : 3.75, at[2] + Math.cos(turn) * forward];
}
