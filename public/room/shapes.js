// Building blocks for the 3D room. Every shape carries its colour and an object
// number, so pixels.js can tell where one thing ends and the next begins.
// Coordinates: x and y run along the floor (0 to 10), h is height.
import * as T from '/vendor/three.module.js';
import { seats } from './places.js';

T.ColorManagement.enabled = false; // colours stay exactly as written
export { T };
export const scene = new T.Scene();
export const material = new T.MeshLambertMaterial({ color: '#ffffff', flatShading: true, side: T.DoubleSide });

// Repeatable randomness, so the room and the hair look the same on every visit.
export function dice(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// The first number of each person's head, and the number of their hood. The home seats two, the café four.
export const heads = [200, 206, 216, 222].slice(0, seats.length), hoods = [233, 235, 231, 232].slice(0, seats.length);

// Object numbers pixels.js treats in a special way. Everything else gets the next free one.
const ids = {
  ...Object.fromEntries(heads.flatMap((head, i) => [...['head', 'ear1', 'ear-1', 'hand1', 'hand-1', 'hair'].map((name, k) => ['p' + i + name, head + k]), ['p' + i + 'hoodup', hoods[i]]])),
  wall: 212, wallb: 213, floor: 214,
  detail: 236, // small things that must survive the pixel step
  sky: 246, hill: 247, moon: 248, flame1: 249, flame2: 250, candle: 251, shade: 252, // give light themselves
};
const fixed = new Set(Object.keys(ids)), taken = new Set(Object.values(ids)), free = [], shared = new Set();
const LAST = 245; // the numbers after it give light
let next = 1;
function numberFor(name) {
  if (name in ids) return ids[name];
  if (free.length) return (ids[name] = free.pop());
  while (taken.has(next)) next++;
  if (next <= LAST) return (ids[name] = next++);
  // None left, when both wear nearly everything: shares one with a thing of the room. Only the line between the two is missing.
  shared.add(name);
  return (ids[name] = 1 + shared.size % 100);
}
export const objectCount = () => next - free.length;
// Someone who gets up gives their numbers back, so trying on every piece of clothing never runs out.
export function giveBack(start) {
  for (const name of Object.keys(ids)) if (name.startsWith(start) && !fixed.has(name)) { if (!shared.delete(name)) free.push(ids[name]); delete ids[name]; }
}

// Builds a place that is never seen together with the cabin, so its things may use the cabin's numbers again.
// The people who are there by now keep theirs. What does not fit gets new numbers.
export function another(build) {
  const cabin = Object.entries(ids).filter(([name]) => !fixed.has(name) && !/^[pc]\d/.test(name)), numbers = cabin.map(([, number]) => number);
  for (const [name] of cabin) delete ids[name];
  const before = new Set(Object.keys(ids));
  free.push(...numbers);
  build();
  for (const name of Object.keys(ids)) if (!before.has(name)) delete ids[name];
  free.splice(0, free.length, ...free.filter(number => !numbers.includes(number)));
  Object.assign(ids, Object.fromEntries(cabin));
}

// Which wall new shapes hang on (1 to 4), so they dissolve together with it. 0 is no wall.
let wall = 0;
export function onWall(number, build) {
  wall = number;
  build();
  wall = 0;
}

// Moves everything built inside so that the point `from` lands on `to`, then turns and scales it around there.
let holder = null;
export const holding = () => holder; // for a group inside moved()
export function moved(from, to, { turn = 0, size = [1, 1, 1] } = {}, build) {
  const outer = group(scene, [to[0], 0, to[1]], turn);
  holder = group(outer, [-from[0] * size[0], 0, -from[1] * size[2]]);
  holder.scale.set(...size);
  build();
  holder = null;
}

// Colours that can change later. dyed() gives a name to use as a shape's colour; dye() repaints everything
// that has it, also after the shapes were joined.
const dyes = new Map();
export function dyed(name, colour) {
  dyes.set(name, { colour, places: [] });
  return name;
}
export function dye(name, colour) {
  const c = new T.Color(colour);
  for (const { attribute, from, count } of dyes.get(name).places) {
    for (let i = from; i < from + count; i++) attribute.setXYZ(i, c.r, c.g, c.b);
    attribute.needsUpdate = true;
  }
}

// Options: id (object name), to (parent), flat (casts no shadow), own (moves by itself, so it is never merged).
export function shape(geometry, colour, at, { id = 'n' + next, to = holder ?? scene, flat = false, own = false, keepNormals = false } = {}) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (!keepNormals) g.computeVertexNormals();
  const n = g.attributes.position.count, c = new T.Color(dyes.get(colour)?.colour ?? colour), number = numberFor(id);
  const colours = new Float32Array(n * 3), tags = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    colours.set([c.r, c.g, c.b], i * 3);
    tags.set([number, wall], i * 2);
  }
  g.setAttribute('aCol', new T.BufferAttribute(colours, 3));
  g.setAttribute('aTag', new T.BufferAttribute(tags, 2));
  const mesh = new T.Mesh(g, material);
  mesh.castShadow = !flat;
  mesh.receiveShadow = true;
  mesh.userData.own = own;
  mesh.userData.dye = dyes.get(colour);
  if (at) mesh.position.set(...at);
  to.add(mesh);
  return mesh;
}

export const box = (x, y, h, dx, dy, dh, colour, options) =>
  shape(new T.BoxGeometry(dx, dh, dy), colour, [x + dx / 2, h + dh / 2, y + dy / 2], options);

// A box with cut edges, for cushions and furniture.
export function soft(x, y, h, dx, dy, dh, colour, edge = .14, options) {
  const s = new T.Shape(), a = dx / 2 - edge, b = dy / 2 - edge;
  s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, b); s.lineTo(-a, b); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: dh - 2 * edge, bevelEnabled: true, bevelThickness: edge, bevelSize: edge, bevelSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, edge, 0);
  return shape(g, colour, [x + dx / 2, h, y + dy / 2], options);
}

export const drum = (top, bottom, height, sides, colour, at, options) =>
  shape(new T.CylinderGeometry(top, bottom, height, sides), colour, at, options);

export function group(to, at = [0, 0, 0], turn = 0) {
  const g = new T.Group();
  g.position.set(...at);
  g.rotation.y = turn;
  to.add(g);
  return g;
}

// Joins meshes into one, so a frame needs few draw calls.
function join(meshes, to, matrixOf) {
  for (const cast of [true, false]) {
    const list = meshes.filter(mesh => mesh.castShadow === cast);
    if (!list.length) continue;
    const joined = new T.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['aCol', 3], ['aTag', 2]]) {
      const all = new Float32Array(list.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count * size, 0)), attribute = new T.BufferAttribute(all, size);
      let at = 0;
      for (const mesh of list) {
        const values = mesh.geometry.attributes[name].clone();
        if (name === 'position') values.applyMatrix4(matrixOf(mesh));
        if (name === 'normal') values.applyNormalMatrix(new T.Matrix3().getNormalMatrix(matrixOf(mesh)));
        all.set(values.array, at);
        if (name === 'aCol') mesh.userData.dye?.places.push({ attribute, from: at / size, count: values.count });
        at += values.array.length;
      }
      joined.setAttribute(name, attribute);
    }
    for (const mesh of list) { mesh.parent.remove(mesh); mesh.geometry.dispose(); }
    const mesh = new T.Mesh(joined, material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    to.add(mesh);
  }
}

// Everything in the room that never moves becomes one mesh.
export function joinStill(root) {
  root.updateMatrixWorld(true);
  const all = [];
  root.traverse(o => { if (o.isMesh && !o.userData.own) all.push(o); });
  join(all, root, mesh => mesh.matrixWorld);
}

// A box with round corners: pillows, bodies, bread.
export const brick = (x, y, z, square = .62) => {
  const g = new T.IcosahedronGeometry(1, 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...[p.getX(i) , p.getY(i), p.getZ(i)].map((v, k) => Math.sign(v) * Math.abs(v) ** square * [x, y, z][k]));
  return g;
};

// A person or cat keeps its joints: only the meshes on the same joint are joined.
export function joinParts(root) {
  const joints = [];
  root.traverse(o => { if (!o.isMesh) joints.push(o); });
  for (const joint of joints) {
    const parts = joint.children.filter(o => o.isMesh && !o.userData.own);
    for (const part of parts) part.updateMatrix();
    if (parts.length) join(parts, joint, mesh => mesh.matrix);
  }
}

export function discard(root) {
  root.removeFromParent();
  root.traverse(o => o.geometry?.dispose());
}
