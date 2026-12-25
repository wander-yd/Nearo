// Redraws public/cafe/pictures from the 3D café: the empty room at each time of day, for devices
// that cannot draw it, and the looks a friend can pick. Run it after changing the café or its light: npm run cafe-pictures
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../test/helpers.js';

const server = await startServer();
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
await page.route('**/__pictures', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
await page.goto(server.url + '/__pictures');
for (const time of ['night', 'evening', 'day']) {
  const data = await page.evaluate(async time => {
    const view = await import('/cafe/room/view.js'), { DIAGONAL, SHEET: { width, height } } = await import('/cafe/room/places.js');
    window.ready ??= view.start();
    if (!window.ready) throw new Error('no 3D here: ' + view.report);
    view.setLight(time, true);
    view.draw({ angle: DIAGONAL, width, height });
    const copy = Object.assign(document.createElement('canvas'), { width, height });
    copy.getContext('2d').drawImage(view.canvas, 0, 0);
    return copy.toDataURL('image/webp', 1).split(',')[1];
  }, time);
  writeFileSync(new URL(`../public/cafe/pictures/${time}.webp`, import.meta.url), Buffer.from(data, 'base64'));
}
for (const [i, data] of (await page.evaluate(async () => {
  const view = await import('/cafe/room/view.js'), { guestLooks } = await import('/looks.js');
  view.setLight('day', true);
  return guestLooks.map(look => {
    view.seat(0, null);
    view.seat(2, { look, pose: 'sit' });
    view.moveAll(.5);
    view.draw({ angle: .3, around: 'seat2', width: 72, height: 72 });
    const copy = Object.assign(document.createElement('canvas'), { width: 72, height: 72 });
    copy.getContext('2d').drawImage(view.canvas, 0, 0);
    return copy.toDataURL('image/webp', 1).split(',')[1];
  });
})).entries()) writeFileSync(new URL(`../public/cafe/pictures/look-${i}.webp`, import.meta.url), Buffer.from(data, 'base64'));
await browser.close();
await server.stop();
