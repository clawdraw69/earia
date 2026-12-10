import {test} from 'node:test';
import assert from 'node:assert/strict';
import {promises as fs} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import dict from '../locales/en.mjs';
import {loadPacks,speciesFor} from '../packs.mjs';
import {characterPrompt,scenePrompt} from '../images.mjs';
import {saveSetup,DEFAULTS} from '../config.mjs';
import * as provider from '../provider.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const packs=await loadPacks(root,DEFAULTS);
const char=(over={})=>({id:'11111111-1111-4111-8111-111111111111',name:'A',age:30,clan:'Ursa',sex:'male',stats:[5,4,5,5,5,5,5],appearanceFacts:{},...over});

test('Csomagok: faji alap, nő ember, anatómia',()=>{
 assert.match(speciesFor(packs,char()).base,/bear head/);
 assert.match(speciesFor(packs,char()).anatomy,/cylindrical bear penis/);
 const female=speciesFor(packs,char({sex:'female'}));
 assert.match(female.base,/human woman/);
 assert.match(female.anatomy,/vulva/);
 assert.equal(female.ref,'human.png');
});

test('Karakterprompt: meztelen, anatómia, póz; jelenet: két test',()=>{
 const p=characterPrompt(packs,char({clan:'Wulf'}),{explicit:true});
 assert.match(p.prompt,/score_9/);assert.match(p.prompt,/nude/);assert.match(p.prompt,/swollen knot/);assert.match(p.prompt,/full body/);
 assert.match(p.negative,/score_6/);
 const s=scenePrompt(packs,[char({id:'a'}),char({id:'b',clan:'Wulf'})],{action:'kissing',location:'forest',explicit:true});
 assert.match(s.prompt,/\(left:/);assert.match(s.prompt,/two characters/);assert.match(s.prompt,/kissing/);
 assert.ok(s.prompt.split(/\\s+/).length<=160);
});

test('Beállítás: kulcs nélkül hiba, kulccsal ment',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'earia07-'));
 const file=path.join(dir,'config.json');
 try{
  await assert.rejects(saveSetup(file,{language:'hu'},DEFAULTS),/API key|API-kulcs/);
  const saved=await saveSetup(file,{language:'hu',apiKey:'ou-test-123'},DEFAULTS);
  assert.equal(saved.language,'hu');assert.ok(saved.apiKeyEncrypted);
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});

test('Provider: fejléc, JSON-mód visszaesés',async()=>{
 const calls=[];const real=globalThis.fetch;
 globalThis.fetch=async(url,opts)=>{calls.push({url,opts});if(calls.length===1)return new Response('{"error":"response_format unsupported"}',{status:400});return new Response(JSON.stringify({choices:[{message:{content:'{"ok":true}'}}]}));};
 try{
  const out=await provider.chat({key:'ou-k',model:'m',system:'s',user:'u',schema:{type:'object',properties:{ok:{type:'boolean'}},required:['ok']}});
  assert.deepEqual(out,{ok:true});
  assert.equal(calls[0].opts.headers['X-Title'],'Earia');
  assert.equal(calls[1].opts.body.includes('"response_format"'),false);
 }finally{globalThis.fetch=real;}
});

test('Fordítás: minden felületi kulcs megvan',async()=>{
 const files=(await fs.readdir(path.join(root,'public'))).filter(f=>f.endsWith('.js'));
 const missing=[];
 for(const f of files){
  const src=await fs.readFile(path.join(root,'public',f),'utf8');
  for(const m of src.matchAll(/[^A-Za-z]t\('([^']+)'\)/g))if(!Object.hasOwn(dict,m[1]))missing.push(f+': '+m[1]);
 }
 for(const f of ['server.mjs','config.mjs','packs.mjs','images.mjs','provider.mjs']){
  const src=await fs.readFile(path.join(root,f),'utf8');
  for(const m of src.matchAll(/tr\('([^']+)'\)/g))if(!Object.hasOwn(dict,m[1]))missing.push(f+': '+m[1]);
 }
 assert.deepEqual([...new Set(missing)],[]);
});

test('Szerver: állapot, statikus oldal, játék létrehozás, kulcs nélküli kép',async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'earia07-srv-'));const port=44000+Math.floor(Math.random()*900);
 const config=path.join(temp,'config.json');
 const child=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,EARIA_PORT:String(port),EARIA_CONFIG:config,EARIA_SAVES:path.join(temp,'saves')},stdio:'ignore'});
 try{
  const base=`http://127.0.0.1:${port}`;let ready=false;
  for(let i=0;i<60;i++){try{if((await fetch(base+'/api/status')).ok){ready=true;break;}}catch{}await delay(50);}
  assert.ok(ready);
  const st=await (await fetch(base+'/api/status')).json();
  assert.equal(st.needsSetup,true);assert.equal(st.version,'0.7.0');
  assert.equal((await fetch(base+'/')).status,200);
  const page=await (await fetch(base+'/app.js')).text();assert.match(page,/languageReady/);
  const created=await fetch(base+'/api/games',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({player:{name:'Teszt',age:25,clan:'Wulf',sex:'male',stats:[5,4,5,6,5,2,6],orientation:5,blessings:[]}})});
  assert.equal(created.status,200);
  const game=await created.json();
  const gen=await fetch(base+`/api/images/${game.id}/generate`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({characterId:game.playerId})});
  assert.equal(gen.status,400);assert.match((await gen.json()).error,/API key|API-kulcs/);
 }finally{const exited=new Promise(r=>child.once('exit',r));child.kill();await Promise.race([exited,delay(2000)]);await fs.rm(temp,{recursive:true,force:true});}
});
