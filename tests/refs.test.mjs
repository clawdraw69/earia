import {test} from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {ImageJobs} from '../images.mjs';
import {loadPacks} from '../packs.mjs';

const basePacks=await loadPacks(path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')),'..'),{stylePack:'default',speciesPack:'default'});

test('Jelenetgenerálás: két karakterreferenciát ad át az edit-hívásnak',async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'earia07-refs-'));
 const saves=path.join(temp,'saves');const gameId='44444444-4444-4444-8444-444444444444';
 try{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=','base64');
  await fs.mkdir(path.join(saves,gameId,'player'),{recursive:true});
  await fs.mkdir(path.join(saves,gameId,'npcs','22222222-2222-4222-8222-222222222222'),{recursive:true});
  await fs.writeFile(path.join(saves,gameId,'player','reference-a.png'),png);
  await fs.writeFile(path.join(saves,gameId,'npcs','22222222-2222-4222-8222-222222222222','reference-b.png'),png);
  const packs={...basePacks,style:{...basePacks.style,useReferences:true}};const calls=[];const provider={editImage:async a=>{calls.push(a);return png;},generateImage:async a=>{calls.push(a);return png;}};
  const jobs=new ImageJobs({saves,provider});
  const game={id:gameId,playerId:'11111111-1111-4111-8111-111111111111',location:'forest'};
  const a={id:'11111111-1111-4111-8111-111111111111',sex:'male',clan:'Ursa',stats:[5],appearanceFacts:{},visual:{referenceFile:'reference-a.png'}};
  const b={id:'22222222-2222-4222-8222-222222222222',sex:'male',clan:'Wulf',stats:[5],appearanceFacts:{},visual:{referenceFile:'reference-b.png'}};
  const job=await jobs.start({game,characters:[a,b],packs,key:'k',kind:'scene',action:'kissing',explicit:true});
  assert.equal(job.phase,'done');
  assert.equal(calls[0].images.length,2);
  assert.match(calls[0].prompt,/Left character:/);assert.match(calls[0].prompt,/Right character:/);
  assert.equal(calls[0].size,packs.style.sizes.scene);
 }finally{await fs.rm(temp,{recursive:true,force:true});}
});
test('Referencia nélkül: szöveges generálás, refek nélkül',async()=>{
 const jobs=new ImageJobs({saves:'x',provider:{generateImage:async () => Buffer.from('x'),editImage:async()=>{throw Error('nem kene');}}});
 const packs={...basePacks,style:{...basePacks.style,useReferences:false}};
 const game={id:'g',playerId:'p',location:'forest'};
 const c={id:'p',sex:'female',clan:'Ursa',stats:[5],appearanceFacts:{}};
 const job=await jobs.start({game,characters:[c],packs,key:'k',kind:'character'});
 assert.equal(job.phase,'done');
});
