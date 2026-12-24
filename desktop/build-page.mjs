// Gathers the desktop trial's page: Nearo's own room files
// plus index.html and desk.js. The room's files are changed only in the copy, so the site stays as it is.
// node desktop/build-page.mjs <output folder>
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), out = process.argv[2] ?? join(root, 'desktop/build');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'room'), { recursive: true });
mkdirSync(join(out, 'vendor'));
for (const name of ['animals', 'clock', 'furniture', 'motion', 'people', 'pixels', 'places', 'room', 'shapes', 'view', 'walks', 'wardrobe']) cpSync(join(root, 'public/room', name + '.js'), join(out, 'room', name + '.js'));
for (const name of ['looks.js', 'pets.js']) cpSync(join(root, 'public', name), join(out, name));
for (const name of ['three.module.js', 'three.core.js']) cpSync(join(root, 'node_modules/three/build', name), join(out, 'vendor', name));
for (const name of ['index.html', 'desk.js']) cpSync(join(root, 'desktop/page', name), join(out, name));

function change(file, ...pairs) {
  let text = readFileSync(join(out, 'room', file), 'utf8').replaceAll('\r\n', '\n'); // Windows may check files out with other line ends
  for (const [from, to] of pairs) {
    if (text.split(from).length !== 2) throw new Error(`${file}: "${from}" should be there exactly once`);
    text = text.replace(from, () => to);
  }
  writeFileSync(join(out, 'room', file), text);
}
change('room.js',
  ['let angle = DIAGONAL,', 'let angle = desk.angle,'],
  ['const { pose, where, walks } = walkers[i].now(t);', 'if (desk.look === "duo") walkers[i].settle(); // no floor to walk on\n      const { pose, where, walks } = walkers[i].now(t);'],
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
change('places.js',
  ['goes[index][who?.pose] ?? goes[index].sit;', "(desk.look === 'duo' && desk.spot?.(index, who)) || (goes[index][who?.pose] ?? goes[index].sit);"],
  ['  fireLeft: { at: [2.8, 0, 1.2]', '  deskCat: { at: [6.05, .8, 7.9], turn: 0, forward: .35, top: .92 },\n  fireLeft: { at: [2.8, 0, 1.2]'],
  ['target: at ?', "target: desk.look === 'duo' ? [5, 1.75, 5] : at ?"],
  ['zoom: near || around ? 1.6 : 1,', "zoom: near || around || desk.look === 'duo' ? 1.6 : 1,"],
  ['unit: UNIT * (near || around ? 1.6 : 1),', "unit: UNIT * (near || around || desk.look === 'duo' ? 1.6 : 1),"]);
console.log('page in', out);
