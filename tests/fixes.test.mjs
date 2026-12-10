import { test } from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { validateCharacter, startScene, stepScene, seedDesire, initialStamina } from '../rules.mjs';
import { ImageJobs, scenePrompt } from '../images.mjs';
import { loadPacks } from '../packs.mjs';
import { DEFAULTS } from '../config.mjs';
import { isOocCorrection } from '../ooc.mjs';
import dict from '../locales/en.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const packs = await loadPacks(root, DEFAULTS);
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=', 'base64');

const makeChar = (over = {}) => {
  const v = validateCharacter({
    name: 'Test',
    age: 30,
    clan: 'Wulf',
    sex: 'male',
    stats: [5, 4, 5, 6, 5, 2, 6],
    orientation: 4,
    blessings: [],
    ...over
  });
  return { ...v, id: over.id || crypto.randomUUID(), state: { vf: 4, vn: 4 }, ...(over.visual ? { visual: over.visual } : {}) };
};

test('stepScene: partner pull is independent of character array order', () => {
  const a1 = makeChar({ id: '11111111-1111-4111-8111-111111111111' });
  const b1 = makeChar({ id: '22222222-2222-4222-8222-222222222222' });
  const g1 = { minutes: 0, characters: [a1, b1], scene: { active: false, round: 0, members: [] } };
  startScene(g1);
  g1.scene.round = 2;
  g1.scene.members[0].stamina = 1;
  g1.scene.members[0].due = true;
  g1.scene.members[1].stamina = 2;
  const log1 = stepScene(g1, [
    { id: a1.id, contacts: { penis: 1 }, directions: ['female'] },
    { id: b1.id, contacts: { vaginal: 1 }, directions: ['male'] }
  ]);

  const a2 = makeChar({ id: '11111111-1111-4111-8111-111111111111' });
  const b2 = makeChar({ id: '22222222-2222-4222-8222-222222222222' });
  const g2 = { minutes: 0, characters: [b2, a2], scene: { active: false, round: 0, members: [] } };
  startScene(g2);
  g2.scene.round = 2;
  g2.scene.members[0].stamina = 2;
  g2.scene.members[1].stamina = 1;
  g2.scene.members[1].due = true;
  const log2 = stepScene(g2, [
    { id: b2.id, contacts: { vaginal: 1 }, directions: ['male'] },
    { id: a2.id, contacts: { penis: 1 }, directions: ['female'] }
  ]);

  assert.equal(g1.scene.members[0].completed, true);
  assert.equal(g1.scene.members[1].completed, true);
  assert.equal(g2.scene.members[0].completed, true);
  assert.equal(g2.scene.members[1].completed, true);
  assert.equal(log1.length, log2.length);
});

test('stepScene rejects mismatched member IDs cleanly', () => {
  const a = makeChar();
  const g = { minutes: 0, characters: [a], scene: { active: false, round: 0, members: [] } };
  startScene(g);
  assert.throws(() => stepScene(g, [{ id: 'other-id', contacts: {} }]), /Hiányzó köradatok/);
});

test('seedDesire handles null and initialStamina handles non-numeric desire', () => {
  const c = makeChar({ orientation: 4 });
  assert.deepEqual(seedDesire(c, null), { vf: 1, vn: 1 });
  assert.equal(Number.isFinite(initialStamina(c, undefined)), true);
});

test('ImageJobs forwards manual prompt on character, respects scene model, and logs actual edit model', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'earia07-fix-'));
  const logFile = path.join(temp, 'image.log');
  const saves = path.join(temp, 'saves');
  const gameId = '44444444-4444-4444-8444-444444444444';
  try {
    const calls = [];
    const providerStub = {
      canUseNegative: () => false,
      generateImage: async a => { calls.push(['g', a]); return png; },
      editImage: async a => { calls.push(['e', a]); return png; }
    };
    const jobs = new ImageJobs({ saves, logFile, provider: providerStub });
    const c = makeChar({ id: '11111111-1111-4111-8111-111111111111', visual: { referenceFile: 'ref.png' } });
    await fs.mkdir(path.join(saves, gameId, 'player'), { recursive: true });
    await fs.writeFile(path.join(saves, gameId, 'player', 'ref.png'), png);
    const game = { id: gameId, playerId: c.id, location: 'forest' };

    await jobs.start({
      game,
      characters: [c],
      packs: { ...packs, style: { ...packs.style, useReferences: false } },
      key: 'k',
      kind: 'character',
      action: 'scarred brow',
      prompt: 'silver earring'
    });
    assert.match(calls[0][1].prompt, /silver earring/);

    await jobs.start({
      game,
      characters: [c],
      packs: { ...packs, style: { ...packs.style, useReferences: false } },
      key: 'k',
      kind: 'scene',
      model: 'lustify-sdxl'
    });
    assert.equal(calls[1][1].model, 'lustify-sdxl');

    await jobs.start({
      game,
      characters: [c],
      packs,
      key: 'k',
      kind: 'scene'
    });
    const lines = (await fs.readFile(logFile, 'utf8')).trim().split('\n').map(JSON.parse);
    assert.equal(lines.at(-1).operation, 'edit');
    assert.equal(lines.at(-1).model, packs.style.editModel);
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
});

test('scenePrompt omits contradictory body-type negative when two characters have opposite builds', () => {
  const heavy = makeChar({ clan: 'Ursa', stats: [7, 5, 6, 4, 6, 4, 1] });
  const lean = makeChar({ clan: 'Vulpi', stats: [1, 2, 2, 2, 2, 2, 2] });
  const { negative } = scenePrompt(packs, [heavy, lean], { location: 'forest' });
  assert.doesNotMatch(negative, /\bslim\b/);
  assert.doesNotMatch(negative, /\bfat\b/);
});

test('style.css contains no literal backslash-n escapes and preserves message newlines', async () => {
  const css = await fs.readFile(path.join(root, 'public', 'style.css'), 'utf8');
  assert.equal(css.includes('\\n'), false);
  assert.match(css, /\.msg p\{[^}]*white-space:pre-wrap/);
});

test('buildSystem translates CONTRACT in English mode', async () => {
  const { withLanguage } = await import('../i18n.mjs');
  const { buildSystem } = await import('../prompt.mjs');
  const out = withLanguage({ headers: { 'x-earia-language': 'en' } }, () => buildSystem({ name: 'Earia' }, 'Rules'));
  assert.match(out, /WORLD DATA/);
  assert.match(out, /DATA CONTRACT/);
});

test('isOocCorrection recognizes English corrections', () => {
  assert.equal(isOocCorrection("Kait's eyes should be green"), true);
  assert.equal(isOocCorrection('Actually Baal does not know Kait'), true);
});

test('i18n dictionaries cover all tr() and t() literals', async () => {
  const pubI18n = await fs.readFile(path.join(root, 'public', 'i18n.js'), 'utf8');
  const mjsFiles = (await fs.readdir(root)).filter(f => f.endsWith('.mjs'));
  const missingServer = [];
  for (const f of mjsFiles) {
    const src = await fs.readFile(path.join(root, f), 'utf8');
    for (const m of src.matchAll(/\btr\((['"`])((?:\\.|(?!\1).)+)\1\)/g)) {
      const key = m[2].replace(/\\n/g, '\n');
      if (!Object.hasOwn(dict, key)) missingServer.push(`${f}: ${key}`);
    }
  }
  assert.deepEqual(missingServer, []);
  const jsFiles = (await fs.readdir(path.join(root, 'public'))).filter(f => f.endsWith('.js') && f !== 'i18n.js');
  const missingClient = [];
  for (const f of jsFiles) {
    const src = await fs.readFile(path.join(root, 'public', f), 'utf8');
    for (const m of src.matchAll(/[^A-Za-z_]t\((['"])((?:\\.|(?!\1).)+)\1\)/g)) {
      if (!Object.hasOwn(dict, m[2])) missingClient.push(`locales/en.mjs -> ${f}: ${m[2]}`);
      if (!pubI18n.includes(JSON.stringify(m[2])) && !pubI18n.includes(`'${m[2]}'`)) missingClient.push(`public/i18n.js -> ${f}: ${m[2]}`);
    }
  }
  assert.deepEqual(missingClient, []);
});

test('Server scene step stores stepScene log and clears pendingEvents; undo cannot repeat', async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'earia07-srv-fix-'));
  const port = 45000 + Math.floor(Math.random() * 900);
  const saves = path.join(temp, 'saves');
  const config = path.join(temp, 'config.json');
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: { ...process.env, EARIA_PORT: String(port), EARIA_CONFIG: config, EARIA_SAVES: saves },
    stdio: 'ignore'
  });
  try {
    const base = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let i = 0; i < 60; i++) {
      try { if ((await fetch(base + '/api/status')).ok) { ready = true; break; } } catch {}
      await delay(50);
    }
    assert.ok(ready);
    const created = await (await fetch(base + '/api/games', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ player: { name: 'Teszt', age: 25, clan: 'Wulf', sex: 'male', stats: [5, 4, 5, 6, 5, 2, 6], orientation: 5, blessings: [] } })
    })).json();
    const gameFile = path.join(saves, created.id, 'game.json');
    const saved = JSON.parse(await fs.readFile(gameFile, 'utf8'));
    saved.started = true;
    saved.pendingEvents = [{ characterId: saved.playerId, contacts: { penis: 1 }, directions: ['female'], ejaculations: 1 }];
    await fs.writeFile(gameFile, JSON.stringify(saved, null, 2));

    const started = await (await fetch(base + `/api/games/${created.id}/scene`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'start' })
    })).json();
    started.scene.round = 2;
    const raw2 = JSON.parse(await fs.readFile(gameFile, 'utf8'));
    raw2.scene.round = 2;
    raw2.scene.members[0].stamina = 1;
    raw2.scene.members[0].due = true;
    await fs.writeFile(gameFile, JSON.stringify(raw2, null, 2));

    const stepped = await (await fetch(base + `/api/games/${created.id}/scene`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'step', members: [{ id: saved.playerId, contacts: { penis: 1 }, directions: ['female'], ejaculations: 1 }] })
    })).json();
    assert.equal(stepped.pendingEvents.length, 0);
    assert.ok(stepped.scene.log.some(line => line.includes('küszöbesemény')));

    await fs.writeFile(path.join(saves, created.id, 'undo.json'), JSON.stringify(raw2));
    const undo1 = await fetch(base + `/api/games/${created.id}/undo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(undo1.status, 200);
    const undo2 = await fetch(base + `/api/games/${created.id}/undo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(undo2.status, 400);

    const coreRes = await (await fetch(base + `/api/games/${created.id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Earia-Language': 'en' },
      body: JSON.stringify({ text: '+CORE Teszt wears a silver ring' })
    })).json();
    assert.deepEqual(coreRes.coreFacts, ['Teszt wears a silver ring']);
    assert.match(coreRes.messages.at(-1).text, /Core fact recorded/);

    const moonRes = await (await fetch(base + `/api/games/${created.id}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Earia-Language': 'en' },
      body: JSON.stringify({ text: 'MOON' })
    })).json();
    assert.match(moonRes.messages.at(-1).text, /Gold:/);
    assert.match(moonRes.messages.at(-1).text, /Teszt: Vf=/);
  } finally {
    const exited = new Promise(r => child.once('exit', r));
    child.kill();
    await Promise.race([exited, delay(2000)]);
    await fs.rm(temp, { recursive: true, force: true });
  }
});
