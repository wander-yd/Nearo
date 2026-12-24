// Redraws public/room/pictures from the 3D room: 40 angles on one sheet, for
// each time of day: the empty room, rain and snow in its window, the other radios, and whoever can sit in each chair.
// Run it after changing the room, the people or the light: npm run pictures
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from '../test/helpers.js';

const folder = new URL('../public/room/pictures/', import.meta.url);
mkdirSync(folder, { recursive: true });
const server = await startServer();
async function redraw(time) {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  await page.route('**/__pictures', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
  await page.goto(server.url + '/__pictures');
  await page.evaluate(async () => {
    window.view = await import('/room/view.js');
    const places = await import('/room/places.js'), { cleanLook, presets } = await import('/looks.js');
    window.looks = { buzz: presets.black, short: cleanLook({ hair: 'short', shirt: 0 }), long: presets.white, messy: presets.wander };
    if (!view.start()) throw new Error('no 3D here: ' + view.report);
    const { width: w, height: h, across, angles } = places.SHEET;
    const who = kind => kind === 'cat' || kind === 'capybara' ? { cat: kind, asleep: false } : kind && { look: looks[kind], pose: 'sit' };
    const shoot = (angle, a, b) => {
      view.seat(0, who(a)); view.seat(1, who(b));
      view.draw({ angle, near: false, width: w, height: h });
      const c = Object.assign(document.createElement('canvas'), { width: w, height: h }), x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(view.canvas, 0, 0);
      return x.getImageData(0, 0, w, h);
    };
    window.sheets = time => {
      view.setLight(time, time !== 'day');
      const names = ['', 'rain', 'snow', ...places.radios.slice(1), ...['0', '1'].flatMap(seat => [...Object.keys(looks), 'cat', 'capybara'].map(kind => seat + '-' + kind))];
      const out = names.map(() => { const c = document.createElement('canvas'); c.width = w * across; c.height = h * angles / across; return c.getContext('2d'); });
      for (let n = 0; n < angles; n++) {
        const angle = places.DIAGONAL + n * places.STEP, at = [n % across * w, Math.floor(n / across) * h], empty = shoot(angle, null, null);
        out[0].putImageData(empty, ...at);
        names.slice(1).forEach((name, i) => {
          const [slot, kind] = name.split('-');
          view.setWeather(name);
          view.showRadio(places.radios.includes(name) ? name : places.radios[0]);
          const full = shoot(angle, slot === '0' ? kind : null, slot === '1' ? kind : null);
          view.setWeather('clear');
          view.showRadio(places.radios[0]);
          const a = new Uint32Array(empty.data.buffer), b = new Uint32Array(full.data.buffer);
          for (let k = 0; k < b.length; k++) if (a[k] === b[k]) b[k] = 0; // keep only what this person, weather or radio changes
          out[i + 1].putImageData(full, ...at);
        });
      }
      return names.map((name, i) => [name, out[i].canvas.toDataURL('image/webp', 1).split(',')[1]]);
    };
  });
  // Someone doing each thing, one row for each hairstyle; always by day.
  if (time === 'day') for (const [name, data] of await page.evaluate(async () => {
    const { TILE, tiles } = await import('/room/places.js'), names = Object.keys(tiles);
    return Object.entries(looks).map(([hair, look]) => {
      const row = Object.assign(document.createElement('canvas'), { width: TILE.width * names.length, height: TILE.height }), ink = row.getContext('2d');
      names.forEach((name, i) => ink.drawImage(view.tile(look, name), i * TILE.width, 0, TILE.width, TILE.height));
      return ['tiles-' + hair, row.toDataURL('image/webp', 1).split(',')[1]];
    });
  })) writeFileSync(new URL(name + '.webp', folder), Buffer.from(data, 'base64'));
  if (process.argv[2] === 'tiles') return browser.close();
  for (const [name, data] of await page.evaluate(time => window.sheets(time), time)) {
    writeFileSync(new URL([time, name].filter(Boolean).join('-') + '.webp', folder), Buffer.from(data, 'base64'));
  }
  console.log(time, 'done');
  await browser.close();
}
// npm run pictures tiles: only the small pictures of someone doing each thing
await Promise.all((process.argv[2] === 'tiles' ? ['day'] : ['night', 'evening', 'day']).map(redraw)); // side by side: each keeps one processor busy
await server.stop();
