// Makes the app's assets: the live room's page (the desktop program's page, with a line to this app)
// and the stored pictures for power saving, drawn here for every look, time of day and pretend status.
// node android-float/build-assets.mjs
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url)), assets = join(root, 'android-float/assets'), site = join(assets, 'page');
rmSync(assets, { recursive: true, force: true });
execFileSync(process.execPath, [join(root, 'desktop/build-page.mjs'), site], { stdio: 'inherit' });

const index = join(site, 'index.html'), first = "<script>\n", page = readFileSync(index, 'utf8').replaceAll('\r\n', '\n');
if (page.split(first).length !== 2) throw new Error('index.html changed: no single place for the line to the app');
writeFileSync(index, page.replace(first, () => `<script>
if (window.Float) {
  (window.chrome ??= {}).webview = { postMessage: text => Float.tell(text), addEventListener() {} };
  const room = document.getElementById('room'), wait = setInterval(() => {
    if (room.dataset.kind === 'pictures') Float.tell('no3d'); else if (!room.dataset.drawn) return;
    else Float.tell('drawn');
    clearInterval(wait);
  }, 100);
}
</script>
<script>
`));

const java = readFileSync(join(root, 'android-float/src/main/java/app/nearo/floating/Scenes.java'), 'utf8');
const statuses = [...java.matchAll(/\{ ("\w+"), ("(?:[^"\\]|\\.)*") \}/g)].map(match => match.slice(1).map(JSON.parse));
if (statuses.length !== 4) throw new Error('Scenes.java changed');
const hours = { day: '10:10', evening: '18:10', night: '22:10' }; // on the wall clock

const server = createServer((request, response) => {
  try {
    const path = new URL(request.url, 'http://x').pathname, body = readFileSync(join(site, path));
    response.writeHead(200, { 'Content-Type': path.endsWith('.js') ? 'text/javascript' : 'text/html' }).end(body);
  } catch { response.writeHead(404).end(); }
}).listen(0);
const address = `http://localhost:${server.address().port}/index.html`;
mkdirSync(join(assets, 'sheets'));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const jobs = ['floor', 'cabin', 'duo'].flatMap(look => Object.keys(hours).flatMap(time => statuses.map(([status, seats]) => ({ look, time, status, seats }))));
await Promise.all([1, 2, 3].map(async () => {
  for (let job; (job = jobs.shift());) {
    const { look, time, status, seats } = job, tab = await browser.newPage();
    await tab.clock.setFixedTime(new Date(`2026-01-01T${hours[time]}:00`));
    const scene = `{"time":"${time}","lampOn":${time !== 'day'},"seats":[${seats}]}`;
    await tab.goto(`${address}?look=${look}&saver=1&key=x&scene=${encodeURIComponent(scene)}`);
    await tab.waitForFunction(() => window.told?.some(text => text.startsWith('picture')), null, { timeout: 90_000, polling: 200 });
    const [size, webp] = await tab.evaluate(async () => {
      const png = window.told.find(text => text.startsWith('picture')).split(' ')[2];
      const image = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob());
      const all = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
      all.getContext('2d').drawImage(image, 0, 0);
      return [image.width + 'x' + image.height, all.toDataURL('image/webp', 1).split(',')[1]]; // 1: without loss
    });
    writeFileSync(join(assets, 'sheets', `${look}-${time}-${status}.webp`), Buffer.from(webp, 'base64'));
    console.log(look, time, status, size);
    await tab.close();
  }
}));
await browser.close();
server.close();
