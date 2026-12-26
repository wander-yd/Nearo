// Runs in the page, beside the 3D room: how deep people, animals and what they hold stand inside the furniture.
// Used by clipping.test.js.
import { names, scene } from '/room/shapes.js';
const CELL = .5, AXES = [[0, 1, 2], [1, 2, 0], [2, 0, 1]];

function trianglesOf(root, skip) {
  const triangles = [];
  (function look(o) {
    if (!o.visible || skip(o)) return;
    const at = o.isMesh && o.geometry.attributes.position, tags = o.geometry?.attributes.aTag, index = o.geometry?.index;
    if (at) {
      const corner = i => { const n = index ? index.getX(i) : i; return { n, p: o.position.clone().fromBufferAttribute(at, n).applyMatrix4(o.matrixWorld).toArray() }; };
      for (let i = 0; i < (index ?? at).count; i += 3) {
        const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
        triangles.push({ points: [a.p, b.p, c.p], tag: tags ? tags.getX(a.n) : 0 });
      }
    }
    o.children.forEach(look);
  })(root);
  return triangles;
}

// Gives back a function that says how far a point is from the way out, and of what: null when it is in the open.
function solid(triangles, thin) {
  const columns = AXES.map(([, u, v]) => {
    const all = new Map();
    for (const one of triangles) {
      const cells = [u, v].map(k => [Math.min(...one.points.map(p => p[k])), Math.max(...one.points.map(p => p[k]))].map(x => Math.floor(x / CELL)));
      for (let i = cells[0][0]; i <= cells[0][1]; i++) for (let j = cells[1][0]; j <= cells[1][1]; j++) {
        const key = i + ',' + j;
        if (!all.has(key)) all.set(key, []);
        all.get(key).push(one);
      }
    }
    return all;
  });
  return point => {
    let nearest = null, up = null;
    for (const [axis, [k, u, v]] of AXES.entries()) {
      const x = point[u] + 1.3e-4, y = point[v] + 2.1e-4, z = point[k], hits = []; // a little aside, so as not to hit an edge
      for (const { points: [a, b, c], tag } of columns[axis].get(Math.floor(x / CELL) + ',' + Math.floor(y / CELL)) ?? []) {
        const area = (b[u] - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (b[v] - a[v]);
        if (Math.abs(area) < 1e-9) continue;
        const s = ((x - a[u]) * (c[v] - a[v]) - (c[u] - a[u]) * (y - a[v])) / area, t = ((b[u] - a[u]) * (y - a[v]) - (x - a[u]) * (b[v] - a[v])) / area;
        if (s >= 0 && t >= 0 && s + t <= 1) hits.push({ far: a[k] * (1 - s - t) + b[k] * s + c[k] * t - z, out: Math.sign(area), tag });
      }
      const ahead = hits.filter(hit => hit.far > 0).sort((a, b) => a.far - b.far), behind = hits.filter(hit => hit.far <= 0).sort((a, b) => b.far - a.far);
      // How many things the point is in: every one ends once more ahead than it begins there.
      const inside = ahead.reduce((sum, hit) => sum + hit.out, 0);
      if (inside <= 0) return null;
      if (axis === 1) up = ahead.find(hit => hit.out > 0);
      for (const [way, sign] of [[ahead, -1], [behind, 1]]) {
        let left = inside;
        for (const hit of way) {
          left += sign * hit.out;
          if (left > 0) continue;
          if (!nearest || Math.abs(hit.far) < nearest.deep) nearest = { deep: Math.abs(hit.far), tag: hit.tag };
          break;
        }
      }
    }
    // The desk's top is thin, so whatever sinks into it is never far from the way out: there the way up counts.
    return up?.tag === thin ? { deep: up.far, tag: thin } : nearest;
  };
}

const isPerson = o => o.userData.person === true;
let room = null;
// The furniture that is there now. To be called again when it moved.
export function furniture() {
  scene.updateMatrixWorld(true);
  room = solid(trianglesOf(scene, isPerson), Number(Object.entries(names()).find(([, name]) => name === 'desktop')?.[0]));
}
// For each of the two: { 'part in thing': depth }, from `least` on.
export function inside(least) {
  scene.updateMatrixWorld(true);
  const called = names();
  return scene.children.filter(isPerson).map(one => {
    const found = {}, seen = new Set();
    for (const { points, tag } of trianglesOf(one, () => false)) for (const point of points) {
      const key = tag + ':' + point.map(x => x.toFixed(3));
      if (seen.has(key) || point[1] < .12) continue; // the floor and the rug
      seen.add(key);
      const hit = room(point);
      if (!hit || hit.deep < least) continue;
      const name = (called[tag] ?? tag).replace(/^[pc]\d/, '') + ' in ' + (called[hit.tag] ?? hit.tag);
      found[name] = Math.max(found[name] ?? 0, Number(hit.deep.toFixed(2)));
    }
    return found;
  });
}
