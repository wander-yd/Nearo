// Makes the desktop program's page: Nearo's own room files plus index.html and desk.js.
// The room's files are changed only in the copy, so the site stays as it is.
// The site hands it out as /app/room.json, so a new look of the room reaches the desktop without a new program;
// the program also has a copy inside, for the first start.
// node desktop/build-page.mjs <output folder>
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The oldest program (BUILD in main.cpp) that can show this page. Raise it when desk.js starts to
// use messages or parts of a scene that older programs do not know.
const NEEDS = 5;
const root = fileURLToPath(new URL('..', import.meta.url));

// { hash, needs, files: { '/desk.js': text, ... } }
export function buildPage() {
  const files = {};
  // Everything desk.js uses, and whatever that uses in turn.
  const places = [['/vendor/', 'node_modules/three/build'], ['/desk.js', 'desktop/page/desk.js'], ['/index.html', 'desktop/page/index.html'], ['/', 'public']];
  const wanted = ['/index.html', '/desk.js'];
  for (const name of wanted) {
    const [start, place] = places.find(([start]) => name.startsWith(start));
    files[name] = readFileSync(join(root, place, name.slice(start.length)), 'utf8').replaceAll('\r\n', '\n'); // Windows may check files out with other line ends
    if (!name.endsWith('.js')) continue;
    for (const [, from] of files[name].matchAll(/(?:^(?:import|export)\b[^'"\n]*?|\bimport\()['"]([./][^'"]+)['"]/gm)) {
      const next = new URL(from, 'http://x' + name).pathname;
      if (!wanted.includes(next)) wanted.push(next);
    }
  }

  function change(file, ...pairs) {
    let text = files['/room/' + file];
    for (const [from, to] of pairs) {
      if (text.split(from).length !== 2) throw new Error(`${file}: "${from}" should be there exactly once`);
      text = text.replace(from, () => to);
    }
    files['/room/' + file] = text;
  }
  change('room.js',
    ['let angle = DIAGONAL,', 'let angle = desk.angle,'],
    ['const { pose, where, walks, about } = walkers[i].now(t);', 'if (desk.look === "duo") walkers[i].settle(); // no floor to walk on\n      const { pose, where, walks, about } = walkers[i].now(t);'],
    ['    // After the room has moved to another window or back.', '    turn(by) { ease = null; angle += by; wake(); return stop(); },\n    // After the room has moved to another window or back.']);
  // Which parts of the room are there: see desk.js.
  change('furniture.js', ['joinStill(scene);\n', `
export const pieces = {};
if (desk.look !== 'cabin') {
  const areas = { sofa: [3.6, 8.9, -.1, 2.7], desk: [2.7, 7.3, 7.3, 9.99] }, floor = desk.look === 'floor', gone = [];
  scene.updateMatrixWorld(true);
  for (const name in areas) pieces[name] = group(scene);
  scene.traverse(o => {
    if (!o.isMesh) return;
    const b = new T.Box3().setFromObject(o), onAWall = o.geometry.attributes.aTag.getY(0) > 0;
    if (floor) { if (onAWall) gone.push(o); return; }
    const name = !onAWall && b.max.y > .2 && b.max.y < 4 && Object.keys(areas).find(n => b.min.x >= areas[n][0] && b.max.x <= areas[n][1] && b.min.z >= areas[n][2] && b.max.z <= areas[n][3]);
    gone.push(name ? [o, name] : o);
  });
  for (const o of gone) {
    if (!Array.isArray(o)) { o.parent.remove(o); continue; }
    o[0].userData.own = true;
    pieces[o[1]].attach(o[0]);
  }
  if (!floor) for (const o of outdoor) o.scale.setScalar(0);
}
joinStill(scene);
`]);
  change('clock.js', ['const face = group(scene, objects.clock.at), hands = [];', "const face = group(scene, objects.clock.at), hands = [];\nface.visible = desk.look === 'cabin';"]);
  change('view.js', ['[SHEET.width, SHEET.height]', '[SHEET.width, SHEET.height + 36]']); // room for looking from high up
  change('places.js',
    ['  const c = Math.cos(angle), s = Math.sin(angle), l = Math.sqrt(1.5),', '  const c = Math.cos(angle), s = Math.sin(angle), l = Math.sqrt(1.5), high = desk.tilt ? Math.sin(desk.tilt * TAU / 360) : Math.SQRT1_2 / l, flat = desk.tilt ? Math.cos(desk.tilt * TAU / 360) : 1 / l,'],
    ['toward: [c / l, Math.SQRT1_2 / l, s / l],', 'toward: [c * flat, high, s * flat],'],
    ['up: [-c * Math.SQRT1_2 / l, 1 / l, -s * Math.SQRT1_2 / l],', 'up: [-c * high, flat, -s * high],'],
    ['goes[index][who?.pose] ?? goes[index].sit;', "(desk.look === 'duo' && desk.spot?.(index, who)) || (goes[index][who?.pose] ?? goes[index].sit);"],
    ['  fireLeft: { at: [2.8, 0, 1.2]', '  deskCat: { at: [6.05, .8, 7.9], turn: 0, forward: .35, top: .92 },\n  fireLeft: { at: [2.8, 0, 1.2]'],
    ['target: at ?', "target: desk.look === 'duo' ? [5, 1.75, 5] : at ?"],
    ['zoom: near || around ? 1.6 : 1,', "zoom: near || around || desk.look === 'duo' ? 1.6 : 1,"],
    ['unit: UNIT * (near || around ? 1.6 : 1),', "unit: UNIT * (near || around || desk.look === 'duo' ? 1.6 : 1),"]);
  return { hash: createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12), needs: NEEDS, files };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = process.argv[2] ?? join(root, 'desktop/build'), page = buildPage();
  rmSync(out, { recursive: true, force: true });
  for (const [name, text] of Object.entries(page.files)) {
    mkdirSync(dirname(join(out, name)), { recursive: true });
    writeFileSync(join(out, name), text);
  }
  writeFileSync(out + '-hash', page.hash);
  console.log('page', page.hash, 'in', out);
}
