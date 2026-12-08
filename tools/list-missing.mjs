import {promises as fs} from 'node:fs';
const root = 'c:/games/e/07/earia/';
const client = await fs.readFile(root + 'public/i18n.js', 'utf8');
const have = new Set([...client.matchAll(/^\s{2}"((?:[^"\\]|\\.)*)":/gm)].map(m => m[1]));
const files = [...(await fs.readdir(root + 'public')).filter(f => f.endsWith('.js')).map(f => 'public/' + f), 'server.mjs', 'config.mjs', 'packs.mjs', 'images.mjs', 'provider.mjs'];
const miss = new Set();
for (const f of files) {
  const s = await fs.readFile(root + f, 'utf8');
  for (const m of s.matchAll(/[^A-Za-z]t\('([^']+)'\)/g)) if (!have.has(m[1])) miss.add(m[1]);
  for (const m of s.matchAll(/\btr\('([^']+)'\)/g)) if (!have.has(m[1])) miss.add(m[1]);
}
console.log([...miss].join('\n'));
