import {test} from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {characterPrompt, scenePrompt, ImageJobs} from '../images.mjs';
import {loadPacks} from '../packs.mjs';
import * as provider from '../provider.mjs';

const root = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const basePacks = await loadPacks(root, {stylePack: 'default', speciesPack: 'default'});
const packs = {...basePacks, style: {...basePacks.style, useReferences: true}};
const male = (clan, over = {}) => ({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', sex: 'male', clan, stats: [4, 4, 4, 4, 4, 4, 4], appearanceFacts: {}, ...over });
const female = (over = {}) => ({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', sex: 'female', clan: 'Ursa', stats: [4, 4, 4, 4, 4, 4, 4], appearanceFacts: {}, ...over });
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64');

test('Nő: ember, állati jegyek nélkül, mell- és csípőfokozattal', () => {
  const { prompt } = characterPrompt(packs, female({ stats: [6, 7, 7, 4, 4, 4, 4] }));
  assert.match(prompt, /human woman/i);
  assert.match(prompt, /no animal ears or tail/i);
  assert.match(prompt, /very large heavy breasts/i);
  assert.match(prompt, /very wide hips/i);
  assert.doesNotMatch(prompt, /anthropomorphic/);
});

test('Öt férfi nép: mindegyik a saját faji alapját kapja', () => {
  const expected = { Ursa: /bear/i, Wulf: /wolf/i, Taur: /bull/i, Lio: /lion/i, Vulpi: /fox/i };
  for (const [clan, pattern] of Object.entries(expected)) {
    const { prompt } = characterPrompt(packs, male(clan));
    assert.match(prompt, /anthropomorphic/i, clan);
    assert.match(prompt, pattern, clan);
    assert.doesNotMatch(prompt, /human woman/i, clan);
  }
});

test('Hét teltségi fokozat külön szöveget kap, a szám is benne van', () => {
  const seen = new Set();
  for (let full = 1; full <= 7; full++) {
    const { prompt } = characterPrompt(packs, male('Ursa', { stats: [full, 4, 4, 4, 4, 4, 4] }));
    assert.match(prompt, new RegExp(`\\(fullness ${full} of 7`));
    const build = prompt.match(/\(([^)]+):1\.35\)/);
    assert.ok(build, 'van testalkat-tag');
    seen.add(build[1]);
  }
  assert.equal(seen.size, 7);
test('Faji fallosz leírás a faj szerint, csak meztelen módban', () => {
  const expect = { Ursa: /cylindrical bear penis/i, Wulf: /swollen knot at the base/i, Taur: /thick solid bull penis/i, Lio: /fleshy spikes around the glans rim/i, Vulpi: /narrow tapered shaft/i };
  for (const [clan, re] of Object.entries(expect)) {
    const nude = characterPrompt(packs, male(clan), { explicit: true }).prompt;
    assert.match(nude, re, clan);
    assert.match(nude, /animal penis|canine penis/, clan);
    const clothed = characterPrompt(packs, male(clan)).prompt;
    assert.doesNotMatch(clothed, /penis/i, clan);
  }
});

test('Közös jelenet-negatív: azonos alkatnál marad, ellentétesnél kimarad', () => {
  const neg = scenePrompt(packs, [male('Ursa', { stats: [7, 4, 4, 1, 1, 1, 1] }), male('Wulf', { stats: [7, 4, 4, 1, 1, 1, 1] })], { explicit: false }).negative;
  assert.match(neg, /slim/);
  const mixed = scenePrompt(packs, [male('Ursa', { stats: [7, 4, 4, 1, 1, 1, 1] }), male('Wulf', { stats: [1, 4, 4, 1, 1, 1, 1] })], { explicit: false }).negative;
  assert.doesNotMatch(mixed, /\bfat\b/);
  assert.doesNotMatch(mixed, /\bslim\b/);
});

test('Farokméret és fenék fokozat megjelenik, a nemnek megfelelően', () => {
  const small = characterPrompt(packs, male('Ursa', { stats: [4, 1, 1, 1, 1, 1, 1] }), { explicit: true }).prompt;
  const big = characterPrompt(packs, male('Ursa', { stats: [4, 7, 7, 1, 1, 1, 1] }), { explicit: true }).prompt;
  assert.match(small, /flat butt/i);
  assert.match(small, /short thin penis/i);
  assert.match(big, /huge spreading butt/i);
  assert.match(big, /very large thick heavy penis/i);
  const woman = characterPrompt(packs, female({ stats: [4, 1, 1, 1, 1, 1, 1] })).prompt;
  assert.match(woman, /flat butt/i);
  assert.match(woman, /barely there breasts/i);
  assert.doesNotMatch(woman, /penis/i);
});

test('A túloldali fokozatok a negatívba kerülnek', () => {
  const heavy = characterPrompt(packs, male('Ursa', { stats: [7, 7, 7, 1, 1, 1, 1] }), { explicit: true }).negative;
  assert.match(heavy, /slim, lean, athletic/);
  assert.match(heavy, /flat butt/);
  assert.match(heavy, /small penis/);
  const lean = characterPrompt(packs, female({ stats: [1, 1, 1, 1, 1, 1, 1] })).negative;
  assert.match(lean, /fat, overweight, big belly/);
  assert.match(lean, /big butt/);
  assert.match(lean, /large breasts/);
  const mid = characterPrompt(packs, female({ stats: [4, 4, 4, 1, 1, 1, 1] })).negative;
  assert.doesNotMatch(mid, /slim, lean, athletic/);
  assert.doesNotMatch(mid, /big butt/);
});

test('Természetes szöveges ág is kap farokméretet explicit módban', () => {
  const prompt = characterPrompt(packs, male('Wulf', { stats: [4, 6, 6, 1, 1, 1, 1] }), { explicit: true, natural: true }).prompt;
  assert.match(prompt, /penis/i);
  assert.match(prompt, /butt/i);
});

});

test('Alapból ruha, explicit módban meztelenség és anatómia', () => {
  const clothed = characterPrompt(packs, male('Wulf')).prompt;
  assert.match(clothed, /leather clothes/i);
  assert.doesNotMatch(clothed, /\bnude\b/);
  assert.doesNotMatch(clothed, /penis/i);
  const nude = characterPrompt(packs, male('Wulf'), { explicit: true }).prompt;
  assert.match(nude, /\bnude\b/);
  assert.match(nude, /canine penis/i);
  assert.doesNotMatch(nude, /leather clothes/i);
});


test('Hosszú leírás nem szorítja ki a fajt, az alkatot és a ruhát', () => {
  const long = 'x '.repeat(600);
  const { prompt } = characterPrompt(packs, male('Taur', { description: long }));
  assert.match(prompt, /bull/i);
  assert.match(prompt, /fullness 4 of 7/);
  assert.match(prompt, /leather clothes/i);
  assert.ok(prompt.split(/\s+/).length <= 125, 'a keret nem csúszik el: ' + prompt.split(/\s+/).length);
});

test('Jelenetnél a kézi prompt bekerül és megelőzi a helyszínt és a stílust', () => {
  const manual = 'they hold hands under a willow';
  const { prompt } = scenePrompt(packs, [male('Ursa'), male('Wulf')], { prompt: manual, action: 'walking', location: 'river', explicit: false });
  assert.ok(prompt.includes(manual));
  assert.ok(prompt.indexOf(manual) < prompt.toLowerCase().indexOf('river'));
  assert.match(prompt, /clothed/i);
  assert.match(prompt, /\(left:/);
});

test('Ismétlődő tag nem kerül kétszer a promptba', () => {
  const { prompt } = scenePrompt(packs, [male('Ursa')], { prompt: 'forest, forest, brown fur' });
  const tags = prompt.toLowerCase().split(/\s*,\s*/);
  assert.equal(tags.length, new Set(tags).size);
  assert.doesNotMatch(prompt, /\(\(/);
});

test('Referencia nélkül generálás, referenciával img2img, strength-tel', async () => {
  const calls = [];
  const providerStub = { generateImage: async a => { calls.push(['g', a]); return png; }, editImage: async a => { calls.push(['e', a]); return png; } };
  const jobs = new ImageJobs({ saves: 'x', provider: providerStub });
  const game = { id: 'g', playerId: 'p' };
  await jobs.start({ game, characters: [male('Ursa')], packs: { ...packs, style: { ...packs.style, useReferences: false } }, key: 'k', kind: 'character' });
  assert.equal(calls[0][0], 'g');
  await jobs.start({ game, characters: [male('Ursa')], packs, key: 'k', kind: 'character' });
  assert.equal(calls[1][0], 'e');
  assert.equal(calls[1][1].images.length, 1);
  assert.equal(calls[1][1].strength, 0.62);
});

test('Edit-only modell referencia nélkül a képmodellel generál', async () => {
  const models = [];
  const providerStub = { generateImage: async a => { models.push(a.model); return png; }, editImage: async a => { models.push('edit:' + a.model); return png; } };
  const jobs = new ImageJobs({ saves: 'x', provider: providerStub });
  const style = { ...packs.style, useReferences: false };
  await jobs.start({ game: { id: 'g', playerId: 'p' }, characters: [male('Ursa')], packs: { ...packs, style }, key: 'k', kind: 'character', model: 'qwen-edit-uncensored' });
  assert.equal(models[0], style.imageModel);
});

test('Hibanapló: modell, művelet, méret, referenciaszám, hiba; kulcs nélkül', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'earia07-log-'));
  const logFile = path.join(temp, 'image.log');
  try {
    const jobs = new ImageJobs({ saves: 'x', logFile, provider: { generateImage: async () => { throw Object.assign(Error('nope'), { status: 400, code: 'invalid_size' }); }, editImage: async () => png } });
    await assert.rejects(() => jobs.start({ game: { id: 'g', playerId: 'p' }, characters: [male('Lio')], packs: { ...packs, style: { ...packs.style, useReferences: false } }, key: 'SECRET-KEY', kind: 'character' }));
    const line = JSON.parse((await fs.readFile(logFile, 'utf8')).trim());
    assert.equal(line.kind, 'character');
    assert.equal(line.operation, 'generate');
    assert.equal(line.ok, false);
    assert.equal(line.code, 'invalid_size');
    assert.equal(line.size, packs.style.sizes.character);
    assert.equal(line.refs, 0);
    assert.ok(!JSON.stringify(line).includes('SECRET-KEY'));
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
});

test('Provider: negatív csak Civitai modellnél, méret-ellenőrzés', () => {
  assert.equal(provider.canUseNegative('pony-diffusion-v6'), true);
  assert.equal(provider.canUseNegative('wai-illustrious'), true);
  assert.equal(provider.canUseNegative('qwen-edit-uncensored'), false);
  assert.equal(provider.canUseNegative('z-image-turbo'), false);
  assert.doesNotThrow(() => provider.checkSize('1024x1536'));
  assert.throws(() => provider.checkSize('900x1200'), /Nem támogatott képméret/);
});
