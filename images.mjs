import {promises as fs} from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {t as tr} from './i18n.mjs';
import {speciesFor,clothingFor} from './packs.mjs';
import * as provider from './provider.mjs';

const builds=['very lean, flat belly','lean, slight frame','slightly soft, small belly','average build, rounded belly','plump, soft round belly','heavyset, big round belly','very heavyset, huge round belly'];
const words=t=>String(t??'').replace(/\s+/g,' ').trim();
const bustWords=['very small breasts','small breasts','modest breasts','average breasts','full breasts','large breasts','very large heavy breasts'];
const hipWords=['very narrow hips','narrow hips','slim hips','average hips','rounded hips','wide hips','very wide hips'];
const fact=(c,k)=>words(c?.appearanceFacts?.[k]);

// Tag lists are grouped by importance. Earlier groups always survive the token budget.
// HU: A tagek fontossági csoportokban vannak; a korábbi csoportok mindig túlélik a keretet.
const LIMIT=150;
// Split on commas that are outside parentheses so weighted multi-word tags stay intact.
// HU: Csak zárójelen kívüli vesszőnél vágunk, így a súlyozott, több szavas tag egyben marad.
function tags(text){
 const out=[];let depth=0,cur='';
 for(const ch of String(text??'')){
  if(ch==='(')depth++;
  else if(ch===')')depth=Math.max(0,depth-1);
  if(ch===','&&depth===0){out.push(cur);cur='';continue;}
  cur+=ch;
 }
 out.push(cur);
 return out.map(t=>t.replace(/\s+/g,' ').trim()).filter(Boolean);
}
function fit(groups,limit=LIMIT){
 const seen=new Set(),all=[];
 for(const group of groups)for(const tag of tags(group)){
  if(seen.has(tag.toLowerCase()))continue;
  seen.add(tag.toLowerCase());all.push(tag);
 }
 const kept=[];let used=0;
 for(const tag of all){
  const n=tag.split(' ').length;
  if(used+n>limit)break;
  kept.push(tag);used+=n;
 }
 return kept.join(', ');
}
const clamp7=v=>Math.max(1,Math.min(7,Number(v)||4));

// Identity keeps species and colour first so a long description never pushes them out.
// HU: Az azonosság a fajt és a színt előre teszi, hogy a hosszú leírás ne szorítsa ki.
function identity(packs,c){
 if(c.sex==='male'){
  const fur=fact(c,'furColor')||packs.species.furDefault[c.clan]||'';
  return [speciesFor(packs,c).base,fur].filter(Boolean).join(', ');
 }
 const skin=fact(c,'skinColor')||'human skin tone';
 return [packs.species.female,skin].filter(Boolean).join(', ');
}

function build(c){
 const full=clamp7(c.stats?.[0]);
 const out=[`(fullness ${full} of 7:1.2)`,`(${builds[full-1]}:1.35)`];
 if(c.sex==='female')out.push(bustWords[clamp7(c.stats?.[2])-1],hipWords[clamp7(c.stats?.[1])-1]);
 if(fact(c,'hairColor'))out.push(fact(c,'hairColor'));
 if(fact(c,'eyeColor'))out.push(fact(c,'eyeColor')+' eyes');
 return out.join(', ');
}

function appearance(c){
 const out=[];
 if(fact(c,'heightCm'))out.push(fact(c,'heightCm')+' cm tall');
 if(fact(c,'appearanceNotes'))out.push(fact(c,'appearanceNotes'));
 if(words(c.description))out.push(words(c.description).split(' ').slice(0,25).join(' '));
 return out.join(', ');
}

function variables(packs,c,explicit){
 const full=Math.max(1,Math.min(7,Number(c.stats?.[0])||4));
 const out=[`(fullness ${full} of 7:1.2)`,`(${builds[full-1]}:1.35)`];
 if(c.sex==='male')out.push(fact(c,'furColor')||packs.species.furDefault[c.clan]||'');
 else{
  out.push(fact(c,'skinColor')||'human skin tone');
  if(!explicit)out.push(clothingFor(packs,c));
  out.push(bustWords[Math.max(1,Math.min(7,Number(c.stats?.[2])||4))-1]);
  out.push(hipWords[Math.max(1,Math.min(7,Number(c.stats?.[1])||4))-1]);
 }
 out.push(fact(c,'hairColor')||packs.species.hairDefault[c.clan]||'');
 if(fact(c,'eyeColor'))out.push(fact(c,'eyeColor')+' eyes');
 if(fact(c,'heightCm'))out.push(fact(c,'heightCm')+' cm tall');
 if(fact(c,'appearanceNotes'))out.push(fact(c,'appearanceNotes'));
 return out.filter(Boolean).join(', ');
}

export function characterPrompt(packs,c,{extra='',styleText='',explicit=false}={}){
 // Explicit mode adds nudity and species anatomy; otherwise the clan clothing is shown.
 // HU: Explicit módban meztelenség és anatómia; egyébként a klán ruházata látszik.
 const wear=[explicit?'nude':clothingFor(packs,c),explicit?speciesFor(packs,c).anatomy:''].filter(Boolean).join(', ');
 const full=clamp7(c.stats?.[0]);
 const negExtra=full>=6?', slim, lean, athletic':(full<=2?', fat, overweight, big belly':'');
 return {
  prompt:fit([packs.style.quality,identity(packs,c),build(c),appearance(c),wear,packs.style.characterPose,styleText||packs.style.style,extra]),
  negative:packs.style.negative+(packs.style.characterNegative||'')+negExtra
 };
}

export function scenePrompt(packs,characters,{action='',location='',explicit=false,prompt=''}={}){
 const two=characters.length===2;
 const sides=characters.map((c,i)=>{
  const wear=explicit?speciesFor(packs,c).anatomy:clothingFor(packs,c);
  const label=two?(i===0?'left':'right'):'';
  return [label?`(${label}:`:'',identity(packs,c),build(c),wear,label?')':''].filter(Boolean).join(' ');
 });
 const anatomy=characters.map(c=>speciesFor(packs,c).anatomy).join(', ');
 // The manual prompt comes before action, location and style so it survives the budget.
 // HU: A kézi prompt az akció, helyszín és stílus elé kerül, így nem esik ki.
 const parts=[
  packs.style.quality,
  two?'(two characters, side by side, clear gap:1.35)':'',
  sides.join(', '),
  words(prompt).slice(0,600),
  action,
  explicit&&anatomy?`nude, aroused, ${anatomy}`:'clothed',
  location,
  packs.style.scenePrompt,
  packs.style.style
 ];
 const full=clamp7(characters[0]?.stats?.[0]);
 const negExtra=full>=6?', slim, lean, athletic':(full<=2?', fat, overweight, big belly':'');
 return {prompt:fit(parts),negative:packs.style.negative+(packs.style.sceneNegative||'')+negExtra};
}

export class ImageJobs{
 constructor({saves,provider,files={},logFile=null}={}){this.saves=saves;this.provider=provider;this.files=files;this.logFile=logFile;this.active=null;this.jobs=new Map();}
 // Never logs the key, only model, operation, size, reference count and error text.
 // HU: Soha nem naplóz kulcsot, csak modellt, műveletet, méretet, referenciaszámot és hibát.
 async log(entry){if(!this.logFile)return;try{await fs.appendFile(this.logFile,JSON.stringify({at:new Date().toISOString(),...entry})+'\n');}catch{}}
 publicJob(job){
  if(!job)return null;
  const {buffer,...safe}=job;
  return {...safe,previewUrl:job.phase==='done'?`/api/images/preview?game=${job.gameId}&job=${job.id}`:null};
 }
 async speciesRef(packs,file){
  const dir=this.files?.dir||packs.speciesDir;
  try{return await fs.readFile(path.join(dir,'padded',file));}catch{return fs.readFile(path.join(dir,file));}
 }
 async start({game,characters,packs,key,kind,characterId,action,explicit,model,strength,styleText,prompt:manualPrompt,canEdit=true}){
  if(this.active)throw Error(tr('Előbb fejezd be a képgenerálást.'));
  const id=randomUUID(),style=packs.style;
  const promptSet=kind==='character'
   ?characterPrompt(packs,characters[0],{styleText,explicit,extra:action||''})
   :scenePrompt(packs,characters,{action,location:game.location,explicit,prompt:manualPrompt});
  let operation=null,size=kind==='character'?style.sizes.character:style.sizes.scene,refs=0;
  const job={id,gameId:game.id,kind,phase:'starting',createdAt:new Date().toISOString(),options:{characterId,characterIds:characters.map(c=>c.id),prompt:promptSet.prompt,negative:promptSet.negative,imageModel:kind==='character'?(model||style.imageModel):style.imageModel,editModel:style.editModel,explicit:Boolean(explicit)}};
  this.active=job;this.jobs.set(game.id,job);
  try{
   if(kind==='character'){
    let ref=null;if(style.useReferences!==false&&canEdit!==false)try{ref=await this.speciesRef(packs,speciesFor(packs,characters[0]).ref);}catch{}
    // An edit-only model cannot generate from text alone; fall back to the image model.
    // HU: Csak editelni tudó modell szövegből nem generál; ilyenkor a képmodellel megyünk.
    const model2=!ref&&/edit/.test(job.options.imageModel)?style.imageModel:job.options.imageModel;refs=ref?1:0;
    if(ref){
     operation='img2img';
     try{job.buffer=await this.provider.editImage({key,model:model2,prompt:promptSet.prompt,negative:promptSet.negative,images:[ref],size,strength:strength||style.referenceStrength||0.62});}
     catch(error){if(error.code!=='model_cannot_edit')throw error;refs=0;operation='generate';job.buffer=await this.provider.generateImage({key,model:model2,prompt:promptSet.prompt,negative:promptSet.negative,size});}
    }else{operation='generate';job.buffer=await this.provider.generateImage({key,model:model2,prompt:promptSet.prompt,negative:promptSet.negative,size});}
   }else{
    const images=[];
    if(style.useReferences!==false)for(const c of characters){const file=c.visual?.referenceFile;if(!file)throw Error(tr('A karakterképet előbb fogadd el.'));images.push(await fs.readFile(path.join(this.saves,game.id,c.id===game.playerId?'player':path.join('npcs',c.id),file)));}
    refs=images.length;
    if(images.length){
     operation='edit';
     try{job.buffer=await this.provider.editImage({key,model:style.editModel,prompt:promptSet.prompt,images,size});}
     catch(error){if(error.code!=='model_cannot_edit')throw error;operation='generate';job.buffer=await this.provider.generateImage({key,model:style.imageModel,prompt:promptSet.prompt,negative:promptSet.negative,size});}
    }else{operation='generate';job.buffer=await this.provider.generateImage({key,model:style.imageModel,prompt:promptSet.prompt,negative:promptSet.negative,size});}
   }
   job.phase='done';job.message=tr('A kép elkészült.');
   await this.log({kind,operation,model:job.options.imageModel,size,refs,ok:true});
   return this.publicJob(job);
  }catch(error){
   // Civitai outages: retry once on the configured fallback model (non Civitai).
   // HU: Civitai kiesésnél egyszer újrapróbáljuk a beállított tartalék modellen (nem Civitai).
   const civitaiDown=(error.status===502||error.status===503)&&provider.canUseNegative(job.options.imageModel)&&style.fallbackModel;
   if(civitaiDown&&!job.fallbackTried){
    job.fallbackTried=true;operation='fallback';
    await this.log({kind,operation,model:style.fallbackModel,size,refs,ok:null,code:error.code||null,note:'civitai kiesés'});
    try{
     job.buffer=await this.provider.generateImage({key,model:style.fallbackModel,prompt:promptSet.prompt,negative:promptSet.negative,size});
     job.phase='done';job.message=tr('A kép elkészült (tartalék modell).');
     await this.log({kind,operation:'fallback',model:style.fallbackModel,size,refs,ok:true});
     return this.publicJob(job);
    }catch(second){error=second;}
   }
   job.phase='error';job.message=error.message;
   await this.log({kind,operation,model:job.options.imageModel,size,refs,ok:false,status:error.status||null,code:error.code||null,error:String(error.message).slice(0,300),detail:String(error.detail||'').slice(0,300)});
   throw error;
  }
  finally{if(this.active===job)this.active=null;}
 }
 async preview(gameId,jobId){
  const job=this.jobs.get(gameId);
  if(job&&job.id===jobId&&job.gameId===gameId&&job.buffer)return job.buffer;
  return null;
 }
}
