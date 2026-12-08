import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newDividerIndex} from '../public/chat-marks.js';

const p = 'player-id';

test('Új üzenet jelölő: az első nem saját, látatlan üzenet előtt',()=>{
 const messages = [{speaker: p}, {speaker: 'npc'}, {speaker: p}, {speaker: 'npc'}];
 assert.equal(newDividerIndex(messages, 1, p), 1);
 assert.equal(newDividerIndex(messages, 2, p), 3);
});

test('Nincs jelölő első megnyitáskor vagy ha nincs új',()=>{
 assert.equal(newDividerIndex([{speaker: 'npc'}], 0, p), -1);
 assert.equal(newDividerIndex([{speaker: 'npc'}], 1, p), -1);
});

test('Csak saját új üzenet esetén nincs jelölő',()=>{
 assert.equal(newDividerIndex([{speaker: p}, {speaker: p}], 1, p), -1);
});
