// Puts a built program on the site: node desktop/publish.mjs <Nearo.exe> <private key.pem> [build]
// The build number comes from main.cpp unless it is given.
import { createHash, sign } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const [program, key, given] = process.argv.slice(2), app = new URL('../public/app/', import.meta.url);
const build = Number(given ?? /#define BUILD (\d+)/.exec(readFileSync(new URL('main.cpp', import.meta.url), 'utf8'))[1]);
const bytes = readFileSync(program), sha256 = createHash('sha256').update(bytes).digest('hex');
const signature = sign('sha256', Buffer.from(`nearo-desktop ${build} ${sha256}`), { key: readFileSync(key), dsaEncoding: 'ieee-p1363' }).toString('hex');
writeFileSync(new URL('desktop.exe', app), bytes);
writeFileSync(new URL('desktop.json', app), JSON.stringify({ build, sha256, signature }) + '\n');
console.log(`build ${build}, ${bytes.length} bytes, ${sha256}`);
