import {promises as fs} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const root = 'c:/games/e/07/earia/';
const src06 = await import(pathToFileURL('c:/games/e/06/earia/locales/en.mjs').href);
const dict = src06.default;
const clientFile = path.join(root, 'public/i18n.js');
let txt = await fs.readFile(clientFile, 'utf8');
const have = new Set([...txt.matchAll(/^\s{2}"((?:[^"\\]|\\.)*)":/gm)].map(m => JSON.parse('"' + m[1] + '"')));

const files = [...(await fs.readdir(path.join(root, 'public'))).filter(f => f.endsWith('.js'))
  .map(f => 'public/' + f), 'server.mjs', 'config.mjs', 'packs.mjs', 'images.mjs', 'provider.mjs'];
const missing = new Set();
for (const f of files) {
  const s = await fs.readFile(path.join(root, f), 'utf8');
  for (const m of s.matchAll(/[^A-Za-z]t\('([^']+)'\)/g)) if (!have.has(m[1]) && !(m[1] in dict)) missing.add(m[1]);
  for (const m of s.matchAll(/\btr\('([^']+)'\)/g)) if (!have.has(m[1]) && !(m[1] in dict)) missing.add(m[1]);
}
const added = [];
for (const key of missing) if (key in dict) { have.add(key); added.push(key); }
const lines = added.map(k => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(dict[k])).join(',\n');
if (lines) txt = txt.replace(/\n};/, '\n' + lines + '\n};');
await fs.writeFile(clientFile, txt, 'utf8');
console.log('hozzaadva', added.length);
console.log('maradt', [...missing].filter(k => !(k in dict)).map(k => JSON.stringify(k)).join('\n'));
