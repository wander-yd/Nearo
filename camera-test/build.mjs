// Puts Nearo's room and the test into one page that needs no server.
// Usage: node build.mjs, after npm ci in the repo and npm install esbuild here.
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const here = fileURLToPath(new URL('.', import.meta.url));
const { outputFiles: [script] } = await build({
  entryPoints: [here + 'page.js'], bundle: true, write: false, minify: true, format: 'iife', charset: 'utf8',
  nodePaths: [here + '../node_modules'],
  plugins: [{ name: 'three', setup(b) { b.onResolve({ filter: /^\/vendor\/three/ }, () => ({ path: here + '../node_modules/three/build/three.module.js' })); } }],
});
const page = readFileSync(here + 'page.html', 'utf8').replace('/*PAGE*/', () => script.text.replaceAll('</script', '<\\/script'));
mkdirSync(here + 'phone/app/src/main/assets', { recursive: true });
for (const to of ['phone/app/src/main/assets/index.html', 'laptop/page.html']) writeFileSync(here + to, page);
