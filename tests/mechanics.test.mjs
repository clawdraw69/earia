import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateCharacter, startScene, stepScene, applySceneEffects} from '../rules.mjs';

const STATS = { 'Wulf|male': [5, 4, 5, 6, 5, 2, 6], 'Ursa|male': [6, 5, 6, 4, 6, 4, 1], 'Ursa|female': [6, 5, 6, 4, 2, 4, 2] };
const make = (over) => {
  const base = { name: 'X', age: 30, clan: 'Wulf', sex: 'male', orientation: 1, blessings: [], ...over };
  base.stats = base.stats || STATS[base.clan + '|' + base.sex];
  const v = validateCharacter(base);

  return { ...v, id: Math.random().toString(36).slice(2), state: { vf: 4, vn: 4 } };
}
const game = (chars, minutes = 0) => ({ minutes, characters: chars, scene: { active: false, round: 0, members: [] } });

test('Hold-éhség: teliholdkor 7 stamina, 3 leadás alatt nem csökken a vágy', () => {
  const w = make({ sex: 'female', clan: 'Ursa', blessings: ['Hold-éhség'] });
  const g = game([w], 27 * 1440);
  startScene(g);
  const m = g.scene.members[0];
  assert.equal(m.stamina, 7);
  assert.equal(m.holdHunger, true);
  g.scene.round = 2;
  m.due = true;
  stepScene(g, [{ id: m.id, contacts: { vaginal: 1 }, directions: ['male'] }]);
  assert.equal(m.completed, false);
  assert.equal(m.due, false);
  g.scene.round = 4;
  m.due = true;
  stepScene(g, [{ id: m.id, contacts: { vaginal: 1 }, directions: ['male'], ejaculations: 3 }]);
  assert.equal(m.completed, true);
  assert.equal(w.state.vf, 1);
});

test('Dupla ejakuláció: első orgazmus után stamina 4, nem zár le', () => {
  const mchar = make({ blessings: ['Dupla ejakuláció'] });
  const g = game([mchar]);
  startScene(g);
  const m = g.scene.members[0];
  g.scene.round = 2;
  m.stamina = 2;
  m.due = true;
  stepScene(g, [{ id: m.id, contacts: { penis: 1 }, directions: ['female'] }]);
  assert.equal(m.stamina, 4);
  assert.equal(m.completed, false);
  assert.equal(m.firstOrgasm, true);
  g.scene.round = 4;
  m.stamina = 1;
  m.due = true;
  stepScene(g, [{ id: m.id, contacts: { penis: 1 }, directions: ['female'] }]);
  assert.equal(m.completed, true);
});

test('Az orgazmus magával húzza a 2 staminás partnert', () => {
  const a = make({});
  const b = make({});
  const g = game([a, b]);
  startScene(g);
  const [ma, mb] = g.scene.members;
  g.scene.round = 2;
  ma.stamina = 1;
  ma.due = true;
  mb.stamina = 2;
  stepScene(g, [
    { id: ma.id, contacts: { penis: 1 }, directions: ['female'] },
    { id: mb.id, contacts: { vaginal: 1 }, directions: ['male'] }
  ]);
  assert.equal(ma.completed, true);
  assert.equal(mb.completed, true);
});

test('Mell-érzékenység: elsődleges zóna, hüvellyel összeadódik', () => {
  const w = make({ sex: 'female', clan: 'Ursa', blessings: ['Mell-érzékenység'] });
  const g = game([w]);
  startScene(g);
  const m = g.scene.members[0];
  m.stamina = 5;
  g.scene.round = 2;
  stepScene(g, [{ id: m.id, contacts: { nipple: 1 }, directions: ['male'] }]);
  assert.equal(m.stamina, 4);
  m.stamina = 5;
  stepScene(g, [{ id: m.id, contacts: { nipple: 1, vaginal: 1 }, directions: ['male'] }]);
  assert.equal(m.stamina, 3);
});

test('Varázslatok: érvényes hatás rögzül, feral por csak wulf férfin', () => {
  const w = make({ clan: 'Wulf', sex: 'male' });
  const u = make({ clan: 'Ursa', sex: 'male' });
  const g = game([w, u]);
  startScene(g);
  const log = applySceneEffects(g, [
    { spell: 'tagito' },
    { spell: 'feral_por', targetId: w.id },
    { spell: 'feral_por', targetId: u.id },
    { spell: 'ismeretlen' }
  ]);
  assert.equal(g.scene.effects.tagito, true);
  assert.equal(g.scene.members.find(m => m.id === w.id).feral, true);
  assert.equal(g.scene.members.find(m => m.id === u.id).feral, undefined);
  assert.equal(log.length, 2);
});
