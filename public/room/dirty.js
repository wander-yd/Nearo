// Which parts of the picture differ from the one before, so that only those are drawn again:
// most of the time only the fire burns, which is a hundredth of the room.
import { T } from './shapes.js';

const EDGE = 3; // pixels around a shape that its outline, its smoothed light and the clean-up can reach
const PASS = 4000; // drawing one more part costs about as much as this many pixels
const MOST = .7; // of the picture; above this it is drawn whole

const corner = new T.Vector3();
// The pixels a box in the room covers: [left, bottom, right, top].
export function boxOf({ min, max }, matrix, camera, w, h) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
    if (matrix) corner.applyMatrix4(matrix);
    corner.project(camera);
    const x = (corner.x + 1) / 2 * w, y = (corner.y + 1) / 2 * h;
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
  }
  return [Math.max(0, Math.floor(box[0]) - EDGE), Math.max(0, Math.floor(box[1]) - EDGE), Math.min(w, Math.ceil(box[2]) + EDGE), Math.min(h, Math.ceil(box[3]) + EDGE)];
}
const area = ([a, b, c, d]) => Math.max(0, c - a) * Math.max(0, d - b);
const both = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

// Puts boxes together where one larger part is cheaper than two. null: draw the picture whole.
export function parts(boxes, w, h) {
  const list = [];
  for (let box of boxes) {
    if (!area(box)) continue;
    for (let i = 0; i < list.length; i++) {
      const joined = both(box, list[i]);
      if (area(joined) > area(box) + area(list[i]) + PASS) continue;
      box = joined;
      list.splice(i, 1);
      i = -1; // the larger one may now reach others
    }
    list.push(box);
  }
  return list.reduce((sum, box) => sum + area(box) + PASS, 0) > w * h * MOST ? null : list;
}

// Remembers where every shape was in the last picture.
export class Before {
  seen = new Map();
  // The boxes of what moved, came or went since the last call. Call once for every picture.
  since(scene, camera, w, h) {
    const boxes = [], now = new Map();
    scene.traverseVisible(o => {
      if (!o.isMesh) return;
      const { elements } = o.matrixWorld, before = this.seen.get(o);
      if (before && before.at.every((v, i) => v === elements[i])) { now.set(o, before); return; }
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const one = { at: elements.slice(), box: boxOf(o.geometry.boundingBox, o.matrixWorld, camera, w, h) };
      boxes.push(one.box);
      if (before) boxes.push(before.box);
      now.set(o, one);
    });
    for (const [o, { box }] of this.seen) if (!now.has(o)) boxes.push(box);
    this.seen = now;
    return boxes;
  }
}
