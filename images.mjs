import {promises as fs} from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {t as tr} from './i18n.mjs';
import {speciesFor,clothingFor} from './packs.mjs';

const builds=['very lean, flat belly','lean, slight frame','slightly soft, small belly','average build, rounded belly','plump, soft round belly','heavyset, big round belly','very heavyset, huge round belly'];
const words=t=>String(t??'').replace(/\s+/g,' ').trim();
const bustWords=['very small breasts','small breasts','modest breasts','average breasts','full breasts','large breasts','very large heavy breasts'];
const hipWords=['very narrow hips','narrow hips','slim hips','average hips','rounded hips','wide hips','very wide hips'];
const fact=(c,k)=>words(c?.appearanceFacts?.[k]);

function fit(parts,limit=95){
 const kept=[];let used=0;
 for(const part of parts){
  for(const tag of words(part).split(/\s*,\s*/)){
   if(!tag)continue;
   const n=tag.split(' ').length;
   if(used+n>limit)return kept.join(', ');
   kept.push(tag);used+=n;
  }
 }
 return kept.join(', ');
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

export function characterPrompt(packs,c,{extra='',styleText=''}={}){
 const s=speciesFor(packs,c);
 const parts=[packs.style.quality,styleText||packs.style.style||'','masterpiece, best quality, detailed fur',s.anatomy,'nude',s.base,variables(packs,c,true),packs.style.characterPose];
 if(extra)parts.push(extra);
 const full=Math.max(1,Math.min(7,Number(c.stats?.[0])||4));
 const negExtra=full>=6?', slim, lean, athletic':(full<=2?', fat, overweight, big belly':'');
 return {prompt:fit(parts),negative:packs.style.negative+', cropped head, head out of frame'+negExtra};
}

export function scenePrompt(packs,characters,{action='',location='',explicit=false,prompt=''}={}){
 const two=characters.length===2;
 const parts=[packs.style.quality];
 if(two)parts.push('(two characters, side by side, clear gap:1.35)');
 characters.forEach((c,i)=>{
  const s=speciesFor(packs,c);
  const short=s.base.split(', ').slice(0,6).join(', ');parts.push((two?(i===0?'(left: ':'(right: '):'')+short+(two?')':''),variables(packs,c,explicit));
 });
 if(action)parts.push(action);
 if(location)parts.push(location);
 if(explicit){characters.forEach(c=>parts.push(speciesFor(packs,c).anatomy));parts.push('nude, aroused');}
 const f0=Number(characters[0]?.stats?.[0])||4;
 const negExtra=f0>=6?', slim, lean, athletic':(f0<=2?', fat, overweight, big belly':'');
 return {prompt:fit(parts),negative:packs.style.negative+', cropped head, head out of frame'+negExtra};
}

export class ImageJobs{
 constructor({saves,provider,files={}}={}){this.saves=saves;this.provider=provider;this.files=files;this.active=null;this.jobs=new Map();}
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
   ?characterPrompt(packs,characters[0],{styleText,extra:[action,characters[0].description].filter(Boolean).join(', ')})
   :scenePrompt(packs,characters,{action,location:game.location,explicit,prompt:manualPrompt});
  const job={id,gameId:game.id,kind,phase:'starting',createdAt:new Date().toISOString(),options:{characterId,characterIds:characters.map(c=>c.id),prompt:promptSet.prompt,negative:promptSet.negative,imageModel:kind==='character'?(model||style.imageModel):style.imageModel,editModel:style.editModel}};
  this.active=job;this.jobs.set(game.id,job);
  try{
   if(kind==='character'){
    let ref=null;if(style.useReferences!==false&&canEdit!==false)try{ref=await this.speciesRef(packs,speciesFor(packs,characters[0]).ref);}catch{}
    const model2=model||style.imageModel;
    job.buffer=ref
     ?await this.provider.editImage({key,model:model2,prompt:promptSet.prompt,images:[ref],size:style.sizes.character,strength:strength||0.7})
     :await this.provider.generateImage({key,model:model2,prompt:promptSet.prompt,negative:promptSet.negative,size:style.sizes.character});
   }else{
    const refs=[];
    if(style.useReferences!==false)for(const c of characters){const file=c.visual?.referenceFile;if(!file)throw Error(tr('A karakterképet előbb fogadd el.'));refs.push(await fs.readFile(path.join(this.saves,game.id,c.id===game.playerId?'player':path.join('npcs',c.id),file)));}
    job.buffer=refs.length
     ?await this.provider.editImage({key,model:style.editModel,prompt:promptSet.prompt,images:refs,size:style.sizes.scene})
     :await this.provider.generateImage({key,model:style.imageModel,prompt:promptSet.prompt,negative:promptSet.negative,size:style.sizes.scene});
   }
   job.phase='done';job.message=tr('A kép elkészült.');
   return this.publicJob(job);
  }catch(error){job.phase='error';job.message=error.message;throw error;}
  finally{if(this.active===job)this.active=null;}
 }
 async preview(gameId,jobId){
  const job=this.jobs.get(gameId);
  if(job&&job.id===jobId&&job.gameId===gameId&&job.buffer)return job.buffer;
  return null;
 }
}
