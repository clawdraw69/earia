import {test} from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';

const root = new URL('..', import.meta.url);
const hu = JSON.parse(await fs.readFile(new URL('../data/world.json', import.meta.url), 'utf8'));
const en = JSON.parse(await fs.readFile(new URL('../data/world.en.json', import.meta.url), 'utf8'));

test('Kánon: a kehely és a Jégkarom külön helyszín', () => {
  assert.match(hu.geography[0].description, /barlang mélyén.*Kehely/);
  assert.match(hu.geography[0].description, /hegycsúcson.*Jégkarom/);
  assert.match(hu.extra, /Jégkarom.*Kehely|Kehely.*Jégkarom/);
});

test('Kánon: feral napok 8, 15, 22; az 1. napon nincs', () => {
  assert.deepEqual(hu.moons.feralEligible, [8, 15, 22]);
  assert.match(hu.moons.feral, /8\., 15\. és 22\./);
  assert.match(hu.moons.feral, /1\. napon.*nincs feral/);
});

test('Kánon: hat varázslat és hét áldás, a párok alap vonzalma', () => {
  assert.equal(hu.magic.spells.length, 6);
  assert.equal(Object.keys(hu.blessings.list).length, 7);
  assert.deepEqual(hu.clans.Ursa.orientationDefault, {male: 'homo', female: 'homo'});
  assert.deepEqual(hu.clans.Wulf.orientationDefault, {male: 'bi', female: 'hetero'});
  assert.equal(hu.clans.Taur.orientationDefault.male, 'hetero');
});

test('Kánon: stamina képlet és felső vágy', () => {
  assert.match(hu.stamina.formula, /S = K − \(Vf \+ Vn\) \/ 2/);
  assert.equal(hu.desire.scale.includes('1–10'), true);
});

test('A magyar és angol világfájl szerkezete egyezik', () => {
  assert.deepEqual(Object.keys(hu).sort(), Object.keys(en).sort());
  assert.deepEqual(Object.keys(hu.clans).sort(), Object.keys(en.clans).sort());
  assert.equal(en.magic.spells.length, hu.magic.spells.length);
  assert.equal(en.geography.length, hu.geography.length);
});
