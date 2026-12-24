// Draws one character from eight sides, next to the picture it should look like.
// Changes nothing in Nearo.
//   npm run character -- <out.png> [options]
//   --look wander          a preset in public/looks.js, or a look written as JSON
//   --poses walk,sit       any pose in public/room/people.js
//   --light day            day, evening or night
//   --people draft.js      a changed copy of public/room/people.js to try out
//   --view draft.js        a changed copy of public/room/view.js (the face)
//   --pixels draft.js      a changed copy of public/room/pixels.js (the fringe)
//   --ref picture.jpg      the picture it should look like, put on the left
//   --room sit,focus       also shows these poses in the real room, where they belong
//   --at .1,2.4            seconds into the movement; each one adds a row for every pose
// Rows: each pose close up, its outline alone, the first pose at the size of the whole room, then --room.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../test/helpers.js';

const [out, ...rest] = process.argv.slice(2);
if (!out) throw new Error('usage: npm run character -- <out.png> [options]');
const option = (name, otherwise) => { const i = rest.indexOf('--' + name); return i < 0 ? otherwise : rest[i + 1]; };

const server = await startServer();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', error => console.error(error.message));
  for (const name of ['people', 'view', 'pixels']) {
    const draft = option(name);
    if (draft) await page.route(`**/room/${name}.js*`, route => route.fulfill({ contentType: 'text/javascript', body: readFileSync(draft, 'utf8') }));
  }
  await page.route('**/__sheet', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(server.url + '/__sheet');
  const ref = option('ref'), wanted = option('look', 'wander');
  const url = await page.evaluate(async ({ wanted, poses, room, light, times, ref }) => {
    const view = await import('/room/view.js'), { scene } = await import('/room/shapes.js');
    const { spotFor, facing } = await import('/room/places.js'), { onFeet } = await import('/room/people.js'), { presets, cleanLook } = await import('/looks.js');
    if (!view.start()) throw new Error('no 3D here: ' + view.report);
    const look = presets[wanted] ?? cleanLook(JSON.parse(wanted));
    if (!look) throw new Error('unknown look: ' + wanted);
    view.setLight(light, light !== 'day');
    view.seat(0, null); view.seat(1, null);
    const before = new Map(scene.children.map(child => [child, child.children.length]));
    const W = 150, H = 160, SCALE = 2, SIDES = 8, MIDDLE = [5, 0, 5];
    const rows = poses.flatMap(pose => times.map(time => ({ pose, time })));
    const lines = [...rows, ...rows.map(row => ({ ...row, outline: true })), { ...rows[0], far: true }, ...room.map(pose => ({ pose, time: times[0], room: true }))];
    const picture = ref && await new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = fail; i.src = ref; });
    const tall = lines.length * H * SCALE, left = picture ? Math.round(picture.width * Math.min(900 / picture.width, tall / picture.height)) : 0;
    const sheet = Object.assign(document.createElement('canvas'), { width: left + SIDES * W * SCALE, height: tall }), ink = sheet.getContext('2d');
    ink.fillStyle = light === 'day' ? '#e9e4df' : '#3a3850';
    ink.fillRect(0, 0, sheet.width, sheet.height);
    if (picture) ink.drawImage(picture, 0, 0, left, picture.height * left / picture.width);
    ink.imageSmoothingEnabled = false;
    lines.forEach(({ pose, time, outline, far, room }, row) => {
      const place = spotFor(0, { pose });
      view.seat(0, null);
      if (room) view.seat(0, { look, pose }); else view.seat(0, { look, pose, stands: onFeet(pose) }, { at: MIDDLE, turn: 0, phase: 0 });
      view.moveAll(time, 0);
      const spot = scene.children.find(child => child.children.length > before.get(child));
      const others = room ? [] : scene.children.filter(child => !child.isLight && child !== spot && child.visible);
      others.forEach(child => { child.visible = false; });
      for (let side = 0; side < SIDES; side++) {
        view.draw({ angle: (room ? facing(place) : Math.PI / 2) + side * Math.PI / 4, around: room ? place : far ? undefined : [MIDDLE[0], 1.9, MIDDLE[2]], width: W, height: H });
        const one = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = one.getContext('2d');
        x.drawImage(view.canvas, 0, 0);
        if (outline) { x.globalCompositeOperation = 'source-in'; x.fillStyle = '#2a2730'; x.fillRect(0, 0, W, H); }
        ink.drawImage(one, left + side * W * SCALE, row * H * SCALE, W * SCALE, H * SCALE);
      }
      others.forEach(child => { child.visible = true; });
    });
    return sheet.toDataURL();
  }, {
    wanted, poses: option('poses', 'walk,sit').split(','), room: option('room', '').split(',').filter(Boolean), light: option('light', 'day'), times: option('at', '.1').split(',').map(Number),
    ref: ref && `data:image/${/\.png$/i.test(ref) ? 'png' : 'jpeg'};base64,` + readFileSync(ref, 'base64'),
  });
  writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
} finally { await browser.close(); await server.stop(); }
