// How people move: hold a pose, move quickly to the next, hold again. Slow drifting
// would make single pixels flicker, and nothing has to be drawn during a hold.
import { T } from './shapes.js';

export const soften = k => k * k * (3 - 2 * k);

// list: [second, value] pairs. The value at second s, and a call to onWay while it is between two.
export function track(s, list, onWay = () => {}) {
  const next = list.findIndex(([at]) => at > s);
  if (next < 0) return list.at(-1)[1];
  if (!next) return list[0][1];
  const [a, from] = list[next - 1], [b, to] = list[next];
  if (from !== to) onWay();
  return from + (to - from) * soften((s - a) / (b - a));
}
// 0, then 1 from second a to b, then 0 again.
export const hold = (s, a, b, onWay, quick = .3) => track(s, [[a, 0], [a + quick, 1], [b, 1], [b + quick, 0]], onWay);

// Puts a hand on a point in the space the arm hangs in. side: 1 or -1, out: how far the elbow turns outwards.
const UPPER = .45, LOWER = .48, SHOULDER = [.47, .84];
const reach = new T.Vector3(), straight = new T.Vector3(), swing = new T.Quaternion();
export function handTo({ upper, lower }, side, [x, y, z], out) {
  reach.set(x - side * SHOULDER[0], y - SHOULDER[1], z);
  const far = Math.min(UPPER + LOWER - .02, Math.max(.2, reach.length()));
  const bend = Math.acos(Math.max(-1, Math.min(1, (far * far - UPPER * UPPER - LOWER * LOWER) / (2 * UPPER * LOWER))));
  lower.rotation.set(-bend, 0, 0);
  straight.set(0, -UPPER - LOWER * Math.cos(bend), LOWER * Math.sin(bend)).normalize();
  reach.normalize();
  upper.quaternion.setFromUnitVectors(straight, reach).premultiply(swing.setFromAxisAngle(reach, -side * out));
}
