import {promises as fs} from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {t as tr} from './i18n.mjs';
import {speciesFor,clothingFor} from './packs.mjs';
import * as provider from './provider.mjs';

// Seven step physical scales. Each step is a concrete description, not a bare number.
// HU: Hétfokozatú, konkrét leíró skálák; a szám csak kiegészítés.
const builds=[
 'bony, flat belly, narrow waist, ribs showing',
 'slim, slight hollow belly, narrow waist',
 'slightly soft, small lower belly, rounded waist',
 'average build, round belly, visible waist',
 'plump, soft hanging belly, wider waist',
 'heavyset, big round belly, wide waist, heavy body',
 'extremely heavy, huge protruding belly, deep folds, massive body'
];
const buttWords=[
 'flat butt, narrow hips','small tight butt','round but modest butt','average full butt','round protruding butt','big wide heavy butt','huge spreading butt, very wide hips'
];
const bustWords=[
 'barely there breasts','small breasts','modest breasts','average breasts','full breasts','large heavy breasts','very large heavy breasts'
];
const cockWords=[
 'short thin penis','small penis','below average penis','average penis','thick long penis','big heavy penis','very large thick heavy penis'
];
const naturalBuilds=[
 'very lean, slender athletic frame with a flat stomach',
 'lean, slim frame with minimal body fat',
 'slightly soft, balanced build with a small rounded belly',
 'average sturdy build with a softly rounded belly',
 'plump, heavyset build with a soft round belly and thick limbs',
 'heavyset, large muscular-and-fat build with a big round belly, broad chest, and heavy thighs',
 'massive, very heavyset build with a huge round belly, broad heavy chest, and thick powerful limbs'
];
const words=t=>String(t??'').replace(/\s+/g,' ').trim();
const fact=(c,k)=>words(c?.appearanceFacts?.[k]);
const BOORU=/^(pony-|wai-illustrious|hassaku|noobai)/i;
export const isBooruModel=model=>BOORU.test(String(model||''));
const unweight=s=>String(s??'').replace(/\(([^():]+):[0-9.]+\)/g,'$1').replace(/\s+/g,' ').trim();
const FUR_MENTION=/\b(white|snow|grey|gray|black|brown|tan|red|orange|golden|silver|cream|tawny|spotted|striped|fehér|hófehér|szürke|fekete|barna|vörös|arany|ezüst)\b.*\b(fur|coat|bunda|szőr)\b|\b(fur|coat|bunda|szőr)\b.*\b(white|snow|grey|gray|black|brown|tan|red|orange|golden|silver|cream|tawny|fehér|hófehér|szürke|fekete|barna|vörös|arany|ezüst)\b/i;
const hasCustomFur=(c,extra='')=>Boolean(fact(c,'furColor'))||FUR_MENTION.test([c?.description,fact(c,'appearanceNotes'),extra].join(' '));
const NEEDS_HU=/[áéíóöőúüűÁÉÍÓÖŐÚÜŰ]|\b(bunda|szem|szempár|haj|heg|folt|farkas|medve|bika|oroszlán|róka|erdő|tó|falu|barlang|házikó|meztelen|csók|mosakszik|ül|áll|fekszik)\b/i;

const HU_GLOSSARY=[
 [/\bhófehér\b/gi,'snow-white'],[/\bfehér\b/gi,'white'],[/\bszürke\b/gi,'grey'],[/\bfekete\b/gi,'black'],
 [/\bbarna\b/gi,'brown'],[/\bvörös\b/gi,'red'],[/\barany\b/gi,'golden'],[/\bezüst\b/gi,'silver'],
 [/\bragyogó\b/gi,'bright'],[/\bkék\b/gi,'blue'],[/\bzöld\b/gi,'green'],
 [/\bbunda\b/gi,'fur'],[/\bszőrzet\b|\bszőr\b/gi,'fur'],[/\bszempár\b|\bszem\b/gi,'eyes'],
 [/\bhaj\b/gi,'hair'],[/\brégi heg\b/gi,'old scar'],[/\bheg\b/gi,'scar'],
 [/\bmellkasán\b/gi,'across chest'],[/\bbal pofáján\b/gi,'on left cheek'],[/\bfolton\b|\bfolt\b/gi,'patch'],
 [/\bmeztelen\b/gi,'nude'],[/\bcsók\b/gi,'kiss'],[/\berdő\b/gi,'forest'],[/\btóparti\b/gi,'lakeside'],[/\bházikó\b/gi,'cottage'],[/\bfalu\b/gi,'village']
];
function huFallback(text){
 let out=words(text);
 for(const [re,rep] of HU_GLOSSARY)out=out.replace(re,rep);
 return out;
}

async function translateVisualFields(fields,{key,textModel,chat}={}){
 const entries=Object.entries(fields).filter(([,v])=>words(v)&&NEEDS_HU.test(v));
 if(!entries.length)return fields;
 if(typeof chat==='function'&&key){
  try{
   const obj=Object.fromEntries(entries);
   const schema={type:'object',properties:Object.fromEntries(entries.map(([k])=>[k,{type:'string',maxLength:800}])),required:entries.map(([k])=>k),additionalProperties:false};
   const res=await chat({
    key,model:textModel||'deepseek-v4.1-flash-1017-uncensored',temperature:0.1,maxTokens:600,
    system:'Translate visual descriptions from Hungarian into concise, vivid English phrases for an AI image generator. Keep all colors, fur markings, scars, clothing, poses, settings, and explicit anatomical terms literal and direct without censoring or adding new details. Return only JSON matching the schema.',
    user:JSON.stringify(obj),schema
   });
   if(res&&typeof res==='object'){
    const merged={...fields};
    for(const [k] of entries)if(typeof res[k]==='string'&&res[k].trim())merged[k]=res[k].trim();
    return merged;
   }
  }catch{}
 }
 const out={...fields};
 for(const [k,v] of entries)out[k]=huFallback(v);
 return out;
}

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
function identity(packs,c,{extra=''}={}){
 if(c.sex==='male'){
  const fur=fact(c,'furColor')||(hasCustomFur(c,extra)?'':(packs.species.furDefault[c.clan]||''));
  return [speciesFor(packs,c).base,fur].filter(Boolean).join(', ');
 }
 const skin=fact(c,'skinColor')||'human skin tone';
 return [packs.species.female,skin].filter(Boolean).join(', ');
}

function build(c,explicit=false){
 const full=clamp7(c.stats?.[0]);
 const butt=clamp7(c.stats?.[1]);
 const out=[`(fullness ${full} of 7:1.2)`,`(${builds[full-1]}:1.35)`,`(${buttWords[butt-1]}:1.2)`];
 if(c.sex==='female')out.push(`(${bustWords[clamp7(c.stats?.[2])-1]}:1.2)`);
 else if(explicit)out.push(`(${cockWords[clamp7(c.stats?.[2])-1]}:1.15)`);
 if(fact(c,'hairColor'))out.push(fact(c,'hairColor'));
 if(fact(c,'eyeColor'))out.push(fact(c,'eyeColor')+' eyes');
 return out.join(', ');
}

// Negative neighbours: a selected step excludes the two steps on the opposite end.
// HU: A szomszédos fokozatok kizárása: a kiválasztott érték a túloldaliakat tiltja.
function bodyNegative(c,explicit=false){
 const full=clamp7(c.stats?.[0]);
 const butt=clamp7(c.stats?.[1]);
 const bust=clamp7(c.stats?.[2]);
 const out=[];
 if(full>=6)out.push('slim','lean','athletic');
 else if(full<=2)out.push('fat','overweight','big belly');
 if(butt>=6)out.push('flat butt');
 else if(butt<=2)out.push('big butt','huge ass');
 if(c.sex==='female'){
  if(bust>=6)out.push('small breasts');
  else if(bust<=2)out.push('large breasts');
 }else if(explicit){
  if(bust>=6)out.push('small penis','short penis');
  else if(bust<=2)out.push('large penis');
 }
 return out;
}
const negText=tags=>tags.length?', '+tags.join(', '):'';
// A scene shares one negative, so only the tags common to every character apply.
// HU: A jelenetnek közös negatívja van, ezért csak a mindenkire érvényes tagek maradnak.
const sharedNegative=(characters,explicit)=>{
 const lists=characters.map(c=>bodyNegative(c,explicit));
 return lists.length?lists[0].filter(t=>lists.every(l=>l.includes(t))):[];
};

function appearance(c){
 const out=[];
 if(fact(c,'heightCm'))out.push(fact(c,'heightCm')+' cm tall');
 if(fact(c,'appearanceNotes'))out.push(fact(c,'appearanceNotes'));
 if(words(c.description))out.push(words(c.description).split(' ').slice(0,25).join(' '));
 return out.join(', ');
}

function naturalCharacterText(packs,c,{extra='',styleText='',explicit=false,hasReference=false}={}){
 const full=clamp7(c.stats?.[0]);
 const speciesDesc=c.sex==='male'
  ?unweight(speciesFor(packs,c).base)
  :'human woman, completely human head, face, ears, and smooth human skin with no animal ears, no fur, and no tail';
 const fur=c.sex==='male'?(fact(c,'furColor')||(hasCustomFur(c,extra)?'':(packs.species.furDefault[c.clan]||''))):'';
 const skin=c.sex==='female'?(fact(c,'skinColor')||'human skin tone'):'';
 const bodyParts=[naturalBuilds[full-1],buttWords[clamp7(c.stats?.[1])-1]];
 if(c.sex==='female')bodyParts.push(bustWords[clamp7(c.stats?.[2])-1]);
 else if(explicit)bodyParts.push(cockWords[clamp7(c.stats?.[2])-1]);
 const details=[
  fur,
  skin,
  fact(c,'hairColor')?`${fact(c,'hairColor')} hair`:'',
  fact(c,'eyeColor')?`${fact(c,'eyeColor')} eyes`:'',
  fact(c,'heightCm')?`${fact(c,'heightCm')} cm tall`:'',
  fact(c,'appearanceNotes'),
  words(c.description).slice(0,500),
  words(extra).slice(0,500)
 ].filter(Boolean).join(', ');
 const attire=explicit
  ?['completely nude, no clothing',unweight(speciesFor(packs,c).anatomy)].filter(Boolean).join(', ')
  :`wearing ${clothingFor(packs,c)}`;
 const refGuide=hasReference
  ?'Create a new character sheet preserving the exact clean digital comic illustration art style, crisp dark ink outlines, smooth cel-and-soft-gradient shading, warm lighting, and species head-and-limb design of the reference image. Remove all text, numbers, lines, and species labels from the image.'
  :'';
 const styleDesc=styleText||packs.style.naturalStyle||packs.style.style;
 const poseDesc=packs.style.naturalCharacterPose||packs.style.characterPose;
 return [
  styleDesc,
  refGuide,
  `Subject: ${speciesDesc}.`,
  `Build and proportions: ${bodyParts.join(', ')}.`,
  details?`Distinctive features and markings: ${details}.`:'',
  `Attire and anatomy: ${attire}.`,
  poseDesc
 ].filter(Boolean).join(' ');
}

function naturalSceneText(packs,characters,{action='',location='',explicit=false,prompt='',hasReference=false}={}){
 const two=characters.length===2;
 const charLines=characters.map((c,i)=>{
  const label=two?(i===0?'Left character':'Right character'):'Character';
  const full=clamp7(c.stats?.[0]);
  const speciesDesc=c.sex==='male'
   ?unweight(speciesFor(packs,c).base)
   :'human woman with completely human face, ears, and skin, no animal ears or tail';
  const fur=c.sex==='male'?(fact(c,'furColor')||(hasCustomFur(c)?'':(packs.species.furDefault[c.clan]||''))):'';
  const body=[naturalBuilds[full-1],buttWords[clamp7(c.stats?.[1])-1],...(c.sex==='female'?[bustWords[clamp7(c.stats?.[2])-1]]:(explicit?[cockWords[clamp7(c.stats?.[2])-1]]:[]))].join(', ');
  const traits=[fur,fact(c,'hairColor')?`${fact(c,'hairColor')} hair`:'',fact(c,'eyeColor')?`${fact(c,'eyeColor')} eyes`:'',fact(c,'appearanceNotes'),words(c.description).slice(0,220)].filter(Boolean).join(', ');
  const wear=explicit?`completely nude, ${unweight(speciesFor(packs,c).anatomy)}`:`wearing ${clothingFor(packs,c)}`;
  return `${label}: ${speciesDesc}; ${body}${traits?`; ${traits}`:''}; ${wear}.`;
 });
 const refGuide=hasReference
  ?'Keep the exact character designs, fur or skin colors, facial markings, builds, and clean digital comic lineart-and-shading style of the provided character references.'
  :'';
 const framing=two?'Two distinct characters clearly visible side by side with natural interaction and clear visual separation.':'';
 const sceneAction=[words(prompt).slice(0,600),words(action)].filter(Boolean).join('. ');
 const env=words(location)?`Setting: ${words(location)}.`:'';
 const stateDesc=explicit?'Explicit adult scene, aroused, nude bodies clearly rendered.':'Clothed characters.';
 return [
  packs.style.naturalScenePrompt||packs.style.scenePrompt,
  packs.style.naturalStyle||packs.style.style,
  refGuide,
  framing,
  charLines.join(' '),
  sceneAction?`Action and pose: ${sceneAction}.`:'',
  stateDesc,
  env
 ].filter(Boolean).join(' ');
}

export function characterPrompt(packs,c,{extra='',styleText='',explicit=false,model='',natural=null,hasReference=false}={}){
 const useNatural=natural!==null?Boolean(natural):(Boolean(model)&&!isBooruModel(model));
 const full=clamp7(c.stats?.[0]);
 const negExtra=negText(bodyNegative(c,explicit));
 if(useNatural){
  return {
   prompt:naturalCharacterText(packs,c,{extra,styleText,explicit,hasReference}),
   negative:packs.style.negative+(packs.style.characterNegative||'')+negExtra
  };
 }
 // Explicit mode adds nudity and species anatomy; otherwise the clan clothing is shown.
 // HU: Explicit módban meztelenség és anatómia; egyébként a klán ruházata látszik.
 const wear=[explicit?'nude':clothingFor(packs,c),explicit?speciesFor(packs,c).anatomy:''].filter(Boolean).join(', ');
 return {
  prompt:fit([packs.style.quality,identity(packs,c,{extra}),build(c,explicit),appearance(c),wear,packs.style.characterPose,styleText||packs.style.style,extra]),
  negative:packs.style.negative+(packs.style.characterNegative||'')+negExtra
 };
}

export function scenePrompt(packs,characters,{action='',location='',explicit=false,prompt='',model='',natural=null,hasReference=false}={}){
 const useNatural=natural!==null?Boolean(natural):(Boolean(model)&&!isBooruModel(model));
 const fulls=characters.map(c=>clamp7(c?.stats?.[0]));
 const allHeavy=fulls.length>0&&fulls.every(f=>f>=6);
 const allLean=fulls.length>0&&fulls.every(f=>f<=2);
 const negExtra=negText(sharedNegative(characters,explicit));
 if(useNatural){
  return {
   prompt:naturalSceneText(packs,characters,{action,location,explicit,prompt,hasReference}),
   negative:packs.style.negative+(packs.style.sceneNegative||'')+negExtra
  };
 }
 const two=characters.length===2;
 const sides=characters.map((c,i)=>{
  const wear=explicit?speciesFor(packs,c).anatomy:clothingFor(packs,c);
  const label=two?(i===0?'left':'right'):'';
  return [label?`(${label}:`:'',identity(packs,c),build(c,explicit),wear,label?')':''].filter(Boolean).join(' ');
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
 async prepareInputs(characters,game,action,manualPrompt,{key,textModel}){
  const raw={action:action||'',location:game.location||'',prompt:manualPrompt||''};
  characters.forEach((c,i)=>{
   raw[`d${i}`]=c.description||'';
   raw[`n${i}`]=c.appearanceFacts?.appearanceNotes||'';
   raw[`f${i}`]=c.appearanceFacts?.furColor||'';
   raw[`h${i}`]=c.appearanceFacts?.hairColor||'';
   raw[`e${i}`]=c.appearanceFacts?.eyeColor||'';
   raw[`s${i}`]=c.appearanceFacts?.skinColor||'';
  });
  const trMap=await translateVisualFields(raw,{key,textModel,chat:this.provider?.chat});
  const translatedChars=characters.map((c,i)=>({
   ...c,
   description:trMap[`d${i}`],
   appearanceFacts:{
    ...(c.appearanceFacts||{}),
    ...(c.appearanceFacts?.appearanceNotes?{appearanceNotes:trMap[`n${i}`]}:{}),
    ...(c.appearanceFacts?.furColor?{furColor:trMap[`f${i}`]}:{}),
    ...(c.appearanceFacts?.hairColor?{hairColor:trMap[`h${i}`]}:{}),
    ...(c.appearanceFacts?.eyeColor?{eyeColor:trMap[`e${i}`]}:{}),
    ...(c.appearanceFacts?.skinColor?{skinColor:trMap[`s${i}`]}:{})
   }
  }));
  return {characters:translatedChars,action:trMap.action,location:trMap.location,prompt:trMap.prompt};
 }
 async start({game,characters,packs,key,kind,characterId,action,explicit,model,strength,styleText,prompt:manualPrompt,canEdit=true,textModel=''}){
  if(this.active)throw Error(tr('Előbb fejezd be a képgenerálást.'));
  const id=randomUUID(),style=packs.style;
  const chosenImageModel=model||style.imageModel;
  let operation=null,activeModel=chosenImageModel,size=kind==='character'?style.sizes.character:style.sizes.scene,refs=0;
  const job={id,gameId:game.id,kind,phase:'starting',createdAt:new Date().toISOString(),options:{characterId,characterIds:characters.map(c=>c.id),prompt:'',negative:'',imageModel:chosenImageModel,editModel:style.editModel,explicit:Boolean(explicit)}};
  this.active=job;this.jobs.set(game.id,job);
  const buildPrompt=(prepared,targetModel,hasRef)=>kind==='character'
   ?characterPrompt(packs,prepared.characters[0],{styleText,explicit,extra:[prepared.action,prepared.prompt].filter(Boolean).join(', '),model:targetModel,hasReference:hasRef})
   :scenePrompt(packs,prepared.characters,{action:prepared.action,location:prepared.location,explicit,prompt:prepared.prompt,model:targetModel,hasReference:hasRef});
  let prepared=null,promptSet=null;
  try{
   prepared=await this.prepareInputs(characters,game,action,manualPrompt,{key,textModel});
   if(kind==='character'){
    let ref=null;if(style.useReferences!==false&&canEdit!==false)try{ref=await this.speciesRef(packs,speciesFor(packs,characters[0]).ref);}catch{}
    // An edit-only model cannot generate from text alone; fall back to the image model.
    // HU: Csak editelni tudó modell szövegből nem generál; ilyenkor a képmodellel megyünk.
    const model2=!ref&&/edit/.test(job.options.imageModel)?style.imageModel:job.options.imageModel;refs=ref?1:0;
    activeModel=model2;
    promptSet=buildPrompt(prepared,activeModel,Boolean(ref));
    job.options.prompt=promptSet.prompt;job.options.negative=promptSet.negative;
    if(ref){
     operation='img2img';
     try{job.buffer=await this.provider.editImage({key,model:model2,prompt:promptSet.prompt,negative:promptSet.negative,images:[ref],size,strength:strength||style.referenceStrength||0.62});}
     catch(error){if(error.code!=='model_cannot_edit')throw error;refs=0;operation='generate';activeModel=/edit/.test(model2)?style.imageModel:model2;promptSet=buildPrompt(prepared,activeModel,false);job.options.prompt=promptSet.prompt;job.options.negative=promptSet.negative;job.buffer=await this.provider.generateImage({key,model:activeModel,prompt:promptSet.prompt,negative:promptSet.negative,size});}
    }else{operation='generate';job.buffer=await this.provider.generateImage({key,model:model2,prompt:promptSet.prompt,negative:promptSet.negative,size});}
   }else{
    const images=[];
    if(style.useReferences!==false)for(const c of characters){const file=c.visual?.referenceFile;if(!file)throw Error(tr('A karakterképet előbb fogadd el.'));images.push(await fs.readFile(path.join(this.saves,game.id,c.id===game.playerId?'player':path.join('npcs',c.id),file)));}
    refs=images.length;
    if(images.length){
     operation='edit';activeModel=style.editModel;
     promptSet=buildPrompt(prepared,activeModel,true);
     job.options.prompt=promptSet.prompt;job.options.negative=promptSet.negative;
     try{job.buffer=await this.provider.editImage({key,model:style.editModel,prompt:promptSet.prompt,images,size});}
     catch(error){if(error.code!=='model_cannot_edit')throw error;operation='generate';activeModel=chosenImageModel;promptSet=buildPrompt(prepared,activeModel,false);job.options.prompt=promptSet.prompt;job.options.negative=promptSet.negative;job.buffer=await this.provider.generateImage({key,model:chosenImageModel,prompt:promptSet.prompt,negative:promptSet.negative,size});}
    }else{
     operation='generate';activeModel=chosenImageModel;
     promptSet=buildPrompt(prepared,activeModel,false);
     job.options.prompt=promptSet.prompt;job.options.negative=promptSet.negative;
     job.buffer=await this.provider.generateImage({key,model:chosenImageModel,prompt:promptSet.prompt,negative:promptSet.negative,size});
    }
   }
   job.phase='done';job.message=tr('A kép elkészült.');
   await this.log({kind,operation,model:activeModel,size,refs,ok:true});
   return this.publicJob(job);
  }catch(error){
   // Civitai outages: retry once on the configured fallback model (non Civitai).
   // HU: Civitai kiesésnél egyszer újrapróbáljuk a beállított tartalék modellen (nem Civitai).
   const civitaiDown=(error.status===502||error.status===503)&&provider.canUseNegative(activeModel)&&style.fallbackModel;
   if(civitaiDown&&!job.fallbackTried){
    job.fallbackTried=true;operation='fallback';
    const fbPrompt=prepared?buildPrompt(prepared,style.fallbackModel,false):(promptSet||{prompt:'',negative:''});
    await this.log({kind,operation,model:style.fallbackModel,size,refs,ok:null,code:error.code||null,note:'civitai kiesés'});
    try{
     job.buffer=await this.provider.generateImage({key,model:style.fallbackModel,prompt:fbPrompt.prompt,negative:fbPrompt.negative,size});
     job.options.prompt=fbPrompt.prompt;job.options.negative=fbPrompt.negative;
     job.phase='done';job.message=tr('A kép elkészült (tartalék modell).');
     await this.log({kind,operation:'fallback',model:style.fallbackModel,size,refs,ok:true});
     return this.publicJob(job);
    }catch(second){error=second;}
   }
   job.phase='error';job.message=error.message;
   await this.log({kind,operation,model:activeModel,size,refs,ok:false,status:error.status||null,code:error.code||null,error:String(error.message).slice(0,300),detail:String(error.detail||'').slice(0,300)});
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
