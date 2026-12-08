import {test} from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';

const src = await fs.readFile(new URL('../public/app.js', import.meta.url), 'utf8');

test('Faj/nem szerinti kezdő vonzalom: Ursa homo, Wulf férfi bi, nő hetero, többi hetero', () => {
  assert.match(src, /Ursa: \{ male: 1, female: 1 \}/);
  assert.match(src, /Wulf: \{ male: 4, female: 7 \}/);
  assert.match(src, /\?\? 7/);
  assert.match(src, /orientation: defaultOrientation\(clan, sex\)/);
});

test('Klán- és nemváltás visszaállítja az alapértéket', () => {
  assert.match(src, /draft\.orientation = defaultOrientation\(draft\.clan, draft\.sex\)/);
  assert.equal((src.match(/defaultOrientation\(draft\.clan, draft\.sex\)/g) || []).length >= 2, true);
});
