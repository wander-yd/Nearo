// Writes nearo.rc: the page's files, the pictures for the panel, the icon and the manifest, all inside the one program.
// node desktop/resources.mjs <page folder>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
const page = resolve(process.argv[2]), here = import.meta.dirname, quote = path => JSON.stringify(path);
const files = readdirSync(page, { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => join(f.parentPath, f.name));
const names = files.map(f => f.slice(page.length + 1).replaceAll('\\', '/'));
writeFileSync(join(here, 'nearo.rc'), [
  '#pragma code_page(65001)', `1 ICON ${quote(join(here, 'nearo.ico'))}`, `1 24 ${quote(join(here, 'nearo.manifest'))}`,
  ...['floor', 'cabin', 'duo'].map((name, i) => `${10 + i} RCDATA ${quote(join(here, 'looks', `${name}.png`))}`), // the panel's pictures
  ...files.map((f, i) => `${100 + i} RCDATA ${quote(f)}`),
].join('\n') + '\n');
writeFileSync(join(here, 'files.h'), `#define ROOM_INSIDE L"${readFileSync(page + '-hash', 'utf8')}"\nstatic const struct { const wchar_t *name; int id; } files[] = {\n${names.map((n, i) => `  { L"/${n}", ${100 + i} },`).join('\n')}\n};\n`);
