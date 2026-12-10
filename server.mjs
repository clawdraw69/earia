import http from 'node:http';
import {promises as fs} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {language,withLanguage,t as tr} from './i18n.mjs';
import {loadConfig,publicConfig,saveSetup,DEFAULTS} from './config.mjs';
import {revealKey} from './key.mjs';
import * as provider from './provider.mjs';
import {loadPacks} from './packs.mjs';
import {ImageJobs} from './images.mjs';
import {loadRules,buildSystem} from './prompt.mjs';
import {narratorCharacters,narratorTurn,characterAppearance} from './narrator.mjs';
import {applyOocPlan,OOC_SYSTEM,oocSchema,isOocCorrection,directOocPlan} from './ooc.mjs';
import {validateCharacter,calendar,advanceTime,startScene,stepScene,desiredState,seedDesire,applyDesireEvents,applySceneEffects,initialStamina} from './rules.mjs';
import {responseSchema} from './response-schema.mjs';
import {applyRoundEvents} from './auto-rounds.mjs';
import {atomicJson} from './storage.mjs';

const ROOT=path.dirname(fileURLToPath(import.meta.url));
const SAVES=process.env.EARIA_SAVES||path.join(ROOT,'saves');
const CONFIG_FILE=process.env.EARIA_CONFIG||path.join(ROOT,'config.json');
const PORT=Number(process.env.EARIA_PORT||43201);
const VERSION='0.7.0';
const world=JSON.parse(await fs.readFile(path.join(ROOT,'data','world.json'),'utf8'));
const worldEn=JSON.parse(await fs.readFile(path.join(ROOT,'data','world.en.json'),'utf8'));
await fs.mkdir(SAVES,{recursive:true});await fs.mkdir(path.join(ROOT,'logs'),{recursive:true});

let config=await loadConfig(CONFIG_FILE);
config.language=config.language==='hu'?'hu':'en';
let packs=await loadPacks(ROOT,config);
let key=config.apiKeyEncrypted?await revealKey(config.apiKeyEncrypted):'';
let busy=false;
let shuttingDown=false;
const jobs=new ImageJobs({saves:SAVES,provider,logFile:path.join(ROOT,'logs','image.log')});

const rulesFile=()=>path.join(ROOT,'prompts',language()==='en'?'narrator.en.md':'narrator.hu.md');
const systemRules=()=>loadRules(rulesFile());
const system=()=>buildSystem(language()==='en'?worldEn:world,systemRules().text);

function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req){let n=0,chunks=[];for await(const chunk of req){n+=chunk.length;if(n>10_000_000)throw Error(tr('Túl nagy kérés.'));chunks.push(chunk);}try{return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}catch{throw Error(tr('Érvénytelen kérés.'));}}

const gameDir=id=>{if(!/^[a-f0-9-]{36}$/.test(id))throw Error(tr('Érvénytelen mentésazonosító.'));return path.join(SAVES,id);};
const readGame=async id=>JSON.parse(await fs.readFile(path.join(gameDir(id),'game.json'),'utf8'));
async function writeGame(g){await fs.mkdir(path.join(gameDir(g.id),'images'),{recursive:true});g.updatedAt=new Date().toISOString();await atomicJson(path.join(gameDir(g.id),'game.json'),g);}
async function publicGame(g){const {privateStory,adminState,undo,...safe}=g;return {...safe,calendar:calendar(g.minutes),characters:g.characters.map(c=>({...c,avatarUrl:`/avatar/${g.id}/${c.id}?v=${g.updatedAt}`}))};}
async function mutate(id,fn){const g=await readGame(id);await fn(g);await writeGame(g);return publicGame(g);}

function validMessages(data,g){
 if(!Array.isArray(data.messages)||!data.messages.length)throw Error(tr('Érvénytelen kérés.'));
 const allowed=new Set([...g.characters.map(c=>c.id),'narrator']);
 return data.messages.filter(m=>m&&typeof m.text==='string'&&m.text.trim()&&allowed.has(m.speaker)).map(m=>({id:randomUUID(),speaker:m.speaker,text:m.text.slice(0,6000)}));
}

function applyAI(g,data){
 const messages=validMessages(data,g);
 const elapsed=Number(data.elapsedMinutes??0);
 if(!Number.isFinite(elapsed)||elapsed<0||elapsed>10080)throw Error(tr('Érvénytelen kérés.'));
 advanceTime(g,elapsed);
 g.messages.push(...messages);
 if(typeof data.summary==='string')g.summary=data.summary.slice(0,4000);
 if(typeof data.location==='string')g.location=data.location.slice(0,120);
 g.choices=Array.isArray(data.choices)?data.choices.filter(c=>typeof c==='string').slice(0,4).map(c=>c.slice(0,300)):[];
 const memory=typeof data.memory==='string'?data.memory.trim():'';
 if(memory)g.memories=[...g.memories,memory.slice(0,2000)].slice(-200);
 g.privateStory??={};g.privateStory.updates??=[];
 if(typeof data.privateUpdate==='string'&&data.privateUpdate.trim())g.privateStory.updates=[...g.privateStory.updates,data.privateUpdate.slice(0,4000)].slice(-12);
 const hasActiveContacts=e=>e&&e.contacts&&typeof e.contacts==='object'&&Object.values(e.contacts).some(v=>Number(v)>0);
 g.pendingEvents=Array.isArray(data.events)?data.events.filter(e=>hasActiveContacts(e)||Number(e?.ejaculations)>0).slice(0,12):[];
 g.lastDesire=applyDesireEvents(g,data.desireEvents);
 g.candidate=data.candidate&&typeof data.candidate.name==='string'?{name:data.candidate.name.slice(0,60),description:String(data.candidate.description??'').slice(0,2000)}:null;
 if(g.pendingEvents.some(hasActiveContacts)&&!g.scene.active)startScene(g);
 if(Array.isArray(data.spells)&&data.spells.length&&g.scene.active)g.scene.pendingSpells=[...(g.scene.pendingSpells||[]),...data.spells.filter(s=>s&&s.spell)].slice(-6);
 return g;
}

async function infer(user,schema,{temperature=0.85,systemText=null}={}){
 if(!key)throw Error(tr('Hiányzó API-kulcs.'));
 if(busy)throw Error(tr('A mesélő még dolgozik.'));
 busy=true;
 try{return await provider.chat({key,model:config.textModel,system:systemText??system(),user,schema,temperature});}
 finally{busy=false;}
}

const SEXUAL=/\b(fasz|punci|basz|szop|csikló|mellbimbó|meztelen|sperma|orgazmus|hüvely|végbél|ánusz|csomó|köt|penis|cock|knot|vagina|pussy|anus|semen|cum|fuck|sex|naked|nude|breast|nipple|clit|oral|erect|penetrat\w*|arous\w*)\b/i;

async function listImages(id){
 const dir=path.join(gameDir(id),'images');const out=[];
 for(const name of (await fs.readdir(dir)).filter(n=>/^\d{3,}\.json$/).sort()){
  try{const item=JSON.parse(await fs.readFile(path.join(dir,name),'utf8'));const stem=name.slice(0,-5);await fs.access(path.join(dir,stem+'.png'));out.push({...item,file:stem+'.png',url:`/api/images/${id}/file?name=${stem}.png`});}catch{}
 }
 return out;
}

const staticFiles={'/':'index.html','/app.js':'app.js','/i18n.js':'i18n.js','/image-panel.js':'image-panel.js','/chat-marks.js':'chat-marks.js','/style.css':'style.css','/rules.mjs':'../rules.mjs'};

const server=http.createServer((req,res)=>withLanguage(req,async()=>{
 try{
  const url=new URL(req.url,`http://127.0.0.1:${PORT}`),p=url.pathname;
  if(![`127.0.0.1:${PORT}`,`localhost:${PORT}`].includes(req.headers.host))return send(res,403,{error:tr('Nem engedélyezett művelet.')});
  if(req.method==='POST'&&req.headers.origin&&![`http://127.0.0.1:${PORT}`,`http://localhost:${PORT}`].includes(req.headers.origin))return send(res,403,{error:tr('Nem engedélyezett művelet.')});
  if(shuttingDown)return send(res,503,{error:tr('Nem engedélyezett művelet.')});

  if(p==='/api/quit'&&req.method==='POST'){shuttingDown=true;send(res,200,{ok:true});setTimeout(()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),1500);},50);return;}
  if(p==='/api/status')return send(res,200,{version:VERSION,needsSetup:!key,language:config.language,config:publicConfig(config),packs:{style:packs.style.id,species:packs.species.id}});
  if(p==='/api/setup/check'&&req.method==='POST'){
   const b=await body(req);const testKey=String(b.apiKey??'').trim()||key;
   if(!testKey)throw Error(tr('Hiányzó API-kulcs.'));
   const balance=await provider.credits(testKey);const list=await provider.models();
   if(b.textModel&&!list.some(m=>m.id===b.textModel))throw Error(tr('Ismeretlen szövegmodell.'));
   if(b.imageModel){const imgs=await provider.imageModels();if(!imgs.some(m=>m.id===b.imageModel))throw Error(tr('Ismeretlen képmodell.'));}
   return send(res,200,{ok:true,balance});
  }
  if(p==='/api/setup'&&req.method==='POST'){
   const b=await body(req);const testKey=String(b.apiKey??'').trim()||key;
   if(!testKey)throw Error(tr('Hiányzó API-kulcs.'));
   await provider.credits(testKey);
   config=await saveSetup(CONFIG_FILE,b,config);key=await revealKey(config.apiKeyEncrypted);packs=await loadPacks(ROOT,config);
   return send(res,200,{ok:true,config:publicConfig(config)});
  }
  if(p==='/api/language'&&req.method==='POST'){
   const b=await body(req);if(!['en','hu'].includes(b.language))throw Error(tr('Érvénytelen nyelv.'));
   config={...config,language:b.language};await atomicJson(CONFIG_FILE,config);return send(res,200,{ok:true});
  }
  if(p==='/api/credits')return send(res,200,{balance:key?await provider.credits(key):null});
  if(p==='/api/catalog'){
   const texts=(await provider.models()).filter(m=>m.id).slice(0,300).map(m=>({id:m.id,name:m.name||m.id}));
   const images=(await provider.imageModels()).map(m=>({id:m.id,name:m.name||m.id,price:m.price_per_image_usd,operations:m.operations||[],editMode:m.edit_mode||null}));
   return send(res,200,{texts,images,defaults:{text:DEFAULTS.textModel,image:DEFAULTS.imageModel,edit:DEFAULTS.editModel},current:{text:config.textModel,image:config.imageModel,edit:config.editModel}});
  }

  if(p==='/api/games'&&req.method==='GET'){
   const items=[];
   for(const id of await fs.readdir(SAVES)){try{const g=await readGame(id);const player=g.characters.find(c=>c.id===g.playerId);items.push({id:g.id,title:g.title,player:player?.name||'',updatedAt:g.updatedAt,location:g.location,started:g.started,avatarUrl:player?`/avatar/${g.id}/${player.id}`:null});}catch{}}
   return send(res,200,items.sort((a,b)=>String(b.updatedAt).localeCompare(String(a.updatedAt))));
  }
  if(p==='/api/games'&&req.method==='POST'){
   const b=await body(req);const validated=validateCharacter(b.player);const player={...validated,id:randomUUID(),state:seedDesire(validated,b.player?.desire)};
   const g={schema:4,id:randomUUID(),title:String(b.title||player.name+tr(' története')).slice(0,100),playerId:player.id,characters:[player],minutes:0,location:'',summary:'',messages:[],memories:[],privateStory:{},setup:{},started:false,scene:{active:false,round:0,members:[]},pendingEvents:[],candidate:null,packs:{style:packs.style.id,species:packs.species.id}};
   await writeGame(g);return send(res,200,await publicGame(g));
  }

  const gameRoute=p.match(/^\/api\/games\/([a-f0-9-]{36})(?:\/([a-z-]+))?$/);
  if(gameRoute)return handleGame(res,gameRoute,req,url);


  const imgRoute=p.match(/^\/api\/images\/([a-f0-9-]{36})\/(generate|list)$/);
  if(imgRoute){
   const [,id,action]=imgRoute;
   if(action==='list'&&req.method==='GET')return send(res,200,{images:await listImages(id),job:jobs.publicJob(jobs.jobs.get(id))});
   if(req.method!=='POST')throw Error(tr('Nem engedélyezett művelet.'));
   const b=await body(req);const g=await readGame(id);
   if(!key)throw Error(tr('Hiányzó API-kulcs.'));
   const kind=b.characterId?'character':'scene';
   if(kind==='scene'&&!g.started)throw Error(tr('A történet még nem indult el.'));
   const ids=kind==='character'?[b.characterId]:(Array.isArray(b.characterIds)?b.characterIds:[]);
   if(!ids.length)throw Error(tr('Válassz legalább egy karaktert.'));
   if(ids.length>2)throw Error(tr('Legfeljebb két karaktert válassz.'));
   const chars=ids.map(cid=>{const c=g.characters.find(c=>c.id===cid);if(!c)throw Error(tr('Nincs ilyen mentés.'));return c;});
   let model=String(b.model||''),canEdit=true;
   if(kind==='character'){
    const list=await provider.imageModels();
    if(!model){
     const cfgEntry=list.find(m=>m.id===config.imageModel);
     const useEditDefault=packs.style.useReferences!==false&&config.editModel&&(!cfgEntry||!cfgEntry.operations?.includes('edit'));
     model=useEditDefault?config.editModel:(config.imageModel||packs.style.imageModel||'');
    }
    const entry=list.find(m=>m.id===model);
    if(!entry)throw Error(tr('Ismeretlen képmodell.'));
    canEdit=Boolean(entry.operations?.includes('edit'));
   }else{
    model=model||config.imageModel||packs.style.imageModel||'';
   }
   const runtimePacks={...packs,style:{...packs.style,imageModel:config.imageModel||packs.style.imageModel,editModel:config.editModel||packs.style.editModel}};
   if(kind==='scene'&&runtimePacks.style.useReferences!==false)for(const c of chars)if(!c.visual?.referenceFile)throw Error(tr('A karakterképet előbb fogadd el.'));
   const recent=g.messages.slice(-6).map(m=>m.text).join(' ');
   const explicit=typeof b.explicit==='boolean'?b.explicit:(Boolean(g.scene?.active)||SEXUAL.test(recent));
   const job=await jobs.start({game:g,characters:chars,packs:runtimePacks,key,kind,characterId:b.characterId,action:String(b.action??'').slice(0,1000),explicit,model,strength:Number(b.strength)||Number(runtimePacks.style.referenceStrength)||0.62,styleText:String(b.style||''),prompt:String(b.prompt||''),canEdit,textModel:config.textModel});
   return send(res,200,job);
  }
  if(p==='/api/images/preview'&&req.method==='GET'){
   const bytes=await jobs.preview(url.searchParams.get('game'),url.searchParams.get('job'));
   if(!bytes)throw Error(tr('Nincs elfogadható előnézet.'));
   res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store'});return res.end(bytes);
  }
  const imgAction=p.match(/^\/api\/images\/([a-f0-9-]{36})\/(accept|file)$/);
  if(imgAction){
   const [,id,action]=imgAction;
   if(action==='file'){
    const name=url.searchParams.get('name');if(!/^\d{3,}\.png$/.test(name))throw Error(tr('Érvénytelen kérés.'));
    const bytes=await fs.readFile(path.join(gameDir(id),'images',name));
    res.writeHead(200,{'Content-Type':'image/png'});return res.end(bytes);
   }
   const b=await body(req);const job=jobs.jobs.get(id);
   if(!job||job.phase!=='done'||!job.buffer||(b.jobId&&job.id!==b.jobId))throw Error(tr('Nincs elfogadható előnézet.'));
   if(job.kind==='character'){
    const g=await readGame(id),c=g.characters.find(c=>c.id===job.options.characterId);if(!c)throw Error(tr('Nincs ilyen mentés.'));
    const jpeg=Buffer.from(String(b.jpeg??''),'base64');if(jpeg.length>2_000_000||jpeg[0]!==255||jpeg[1]!==216)throw Error(tr('Érvénytelen kérés.'));
    const folder=path.join(gameDir(id),c.id===g.playerId?'player':path.join('npcs',c.id));await fs.mkdir(folder,{recursive:true});
    const refFile='reference-'+randomUUID()+'.png';await fs.writeFile(path.join(folder,refFile),job.buffer);
    await fs.writeFile(path.join(folder,'avatar.jpg'),jpeg);
    c.visual={referenceFile:refFile,prompt:job.options.prompt,imageModel:job.options.imageModel,acceptedAt:new Date().toISOString()};
    await writeGame(g);return send(res,200,{ok:true,visual:c.visual});
   }
   const dir=path.join(gameDir(id),'images');const names=await fs.readdir(dir);
   const n=Math.max(0,...names.filter(n=>/^\d{3,}\.(png|json)$/.test(n)).map(n=>Number(n.split('.')[0])))+1;
   const stem=String(n).padStart(3,'0');
   await fs.writeFile(path.join(dir,stem+'.png'),job.buffer);
   await fs.writeFile(path.join(dir,stem+'.json'),JSON.stringify({number:n,createdAt:new Date().toISOString(),...job.options},null,2));
   return send(res,200,{ok:true,file:stem+'.png'});
  }

  const avatar=p.match(/^\/avatar\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/);
  if(avatar){
   const g=await readGame(avatar[1]),c=g.characters.find(c=>c.id===avatar[2]);
   if(!c)throw Error(tr('Nem található.'));
   const folder=path.join(gameDir(g.id),c.id===g.playerId?'player':path.join('npcs',c.id));
   try{const bytes=await fs.readFile(path.join(folder,'avatar.jpg'));res.writeHead(200,{'Content-Type':'image/jpeg','Cache-Control':'no-cache'});return res.end(bytes);}catch{res.writeHead(404);return res.end();}
  }

  if(staticFiles[p]&&req.method==='GET'){
   const name=staticFiles[p];const ext=path.extname(name);
   res.writeHead(200,{'Content-Type':ext==='.css'?'text/css; charset=utf-8':ext==='.html'?'text/html; charset=utf-8':'text/javascript; charset=utf-8','Content-Security-Policy':"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"});
   return res.end(await fs.readFile(path.join(ROOT,'public',name)));
  }
  send(res,404,{error:tr('Nem található.')});
 }catch(error){
  send(res,error.status||400,{error:tr(error.message)||tr('Érvénytelen kérés.'), ...(process.env.EARIA_DEBUG?{stack:String(error.stack).slice(0,800)}:{})});
  console.error('TOPDIRECT', error && error.stack || error);
 }
}));


async function handleGame(res,route,req,url){
 try{
  const [,id,action]=route;
  if(!action&&req.method==='GET')return send(res,200,await publicGame(await readGame(id)));
  if(req.method!=='POST')throw Error(tr('Nem engedélyezett művelet.'));
  const b=await body(req);
  if(action==='delete'){await fs.rm(gameDir(id),{recursive:true,force:true});return send(res,200,{ok:true});}
  if(action==='avatar'){
   const g=await readGame(id),c=g.characters.find(c=>c.id===b.characterId);if(!c)throw Error(tr('Nincs ilyen mentés.'));
   const bytes=Buffer.from(String(b.jpeg??''),'base64');if(bytes.length>2_000_000||bytes[0]!==255||bytes[1]!==216)throw Error(tr('Érvénytelen kérés.'));
   const folder=path.join(gameDir(id),c.id===g.playerId?'player':path.join('npcs',c.id));await fs.mkdir(folder,{recursive:true});await fs.writeFile(path.join(folder,'avatar.jpg'),bytes);
   return send(res,200,await publicGame(g));
  }
  if(action==='character')return send(res,200,await mutate(id,g=>{const validated=validateCharacter(b.character);const c={...validated,id:randomUUID(),state:seedDesire(validated,b.character?.desire)};g.characters.push(c);g.candidate=null;}));
  if(action==='setup'){
   return send(res,200,await mutate(id,async g=>{
    if(g.started)throw Error(tr('A történet már elindult.'));
    g.setup={location:String(b.location??'').slice(0,300),relationships:String(b.relationships??'').slice(0,4000),idea:String(b.idea??'').slice(0,4000)};
    const data=await infer(`${tr('Új játék indul. Karakterek: ')}${JSON.stringify(narratorCharacters(g))}${tr('. A játékos elképzelése: ')}${JSON.stringify(g.setup)}${tr('. Előbb készíts titkos történetvázlatot privatePlan objektumban, és add vissza az initialStates listát minden karakterhez. Kezdőnap 1.1.1., kettős telihold, feral nincs, az idő még ne lépjen.')}`,responseSchema(g,true),{temperature:0.7});
    if(!data.privatePlan||!Array.isArray(data.initialStates))throw Error(tr('Érvénytelen kérés.'));
    g.privateStory={plan:data.privatePlan,updates:[]};
    for(const c of g.characters){const s=data.initialStates.find(s=>s.id===c.id);if(s){const o=Number(c.orientation)||1;c.state=(o<=1||o>=7)?desiredState(c,Math.max(Number(s.vf)||1,Number(s.vn)||1)):seedDesire(c,s);}}
    data.elapsedMinutes=0;applyAI(g,data);g.started=true;
   }));
  }
  if(action==='scene')return send(res,200,await mutate(id,g=>{
   if(!g.started)throw Error(tr('A történet még nem indult el.'));
   if(b.command==='start')startScene(g);
   else if(b.command==='end'){g.scene.active=false;g.pendingEvents=[];}
   else{const applied=applySceneEffects(g,[...(g.scene.pendingSpells||[]),...(Array.isArray(b.spells)?b.spells:[])]);g.scene.pendingSpells=[];const stepLog=stepScene(g,b.members||[]);g.scene.log=[...applied,...stepLog].slice(-12);g.pendingEvents=[];}
  }));
  if(action==='undo'){
   const g=await readGame(id);const undoFile=path.join(gameDir(id),'undo.json');let prev;try{prev=JSON.parse(await fs.readFile(undoFile,'utf8'));}catch{throw Error(tr('Nincs visszavonható lépés.'));}Object.assign(g,prev);await writeGame(g);await fs.rm(undoFile,{force:true}).catch(()=>{});return send(res,200,await publicGame(g));
  }
  if(action==='chat'){
   const g=await readGame(id);
   if(!g.started)throw Error(tr('A történet még nem indult el.'));
   const text=String(b.text??'').trim().slice(0,6000);if(!text)throw Error(tr('Üres üzenet.'));
   const prevSnapshot=JSON.stringify(g);
   const coreMatch=text.match(/^(?:\+CORE|CORE\+)\s+(.+)$/i);
   const isMoon=/^MOON$/i.test(text);
   const ooc=Boolean(b.ooc)||Boolean(coreMatch)||isMoon;
   g.messages.push({id:randomUUID(),speaker:ooc?'ooc':g.playerId,...(ooc?{source:'ooc-admin'}:{}),text});
   if(coreMatch){
    const fact=coreMatch[1].trim().slice(0,500);
    g.coreFacts=[...(g.coreFacts||[]),fact].slice(-50);
    g.messages.push({id:randomUUID(),speaker:'ooc',source:'ooc-answer',text:tr('Core tény rögzítve: ')+fact});
   }else if(isMoon){
    const cal=calendar(g.minutes);
    const phase=cal.doubleFull?tr('Arany felülírja a Kéket'):cal.feral?tr('Vörös hold'):`${tr('következő feral nap: ')}${cal.nextFeral}.`;
    const chars=g.characters.map(c=>{
     const m=g.scene?.active?g.scene.members.find(x=>x.id===c.id):null;
     const s=m?m.stamina:initialStamina(c,Math.max(c.state?.vf||1,c.state?.vn||1));
     return `${c.name}: Vf=${c.state?.vf??1}, Vn=${c.state?.vn??1}, S=${s}`;
    }).join(' | ');
    const summary=`${cal.year}. ${tr('év')} ${cal.month}. ${tr('hónap')} ${cal.day}. ${tr('nap')} ${String(cal.hour).padStart(2,'0')}:${String(cal.minute).padStart(2,'0')} · ${tr('Arany')}: ${cal.gold.toFixed(1)}, ${tr('Kék')}: ${cal.blue.toFixed(1)} (${phase})\n${chars}`;
    g.messages.push({id:randomUUID(),speaker:'ooc',source:'ooc-answer',text:summary});
   }else if(ooc&&(directOocPlan(g,text)||isOocCorrection(text))){
    const plan=directOocPlan(g,text)||await infer(JSON.stringify({instruction:text,characters:narratorCharacters(g),setup:g.setup,summary:g.summary,memories:g.memories,canon:g.adminState?.canon||[],recent:g.messages.slice(-12)}),oocSchema(g),{temperature:0.2,systemText:OOC_SYSTEM});
    const applied=applyOocPlan(g,text,plan);Object.assign(g,applied.game);
    g.messages.push({id:randomUUID(),speaker:'ooc',source:'ooc-answer',text:applied.changes.join(' ')});
   }else{
    const turn=narratorTurn(g,text,ooc);
    if(turn.appearanceOnly)g.messages.push({id:randomUUID(),speaker:'narrator',source:'character-sheet',text:characterAppearance(g,turn.appearanceRequest,turn.detailed)});
    else{const data=await infer(turn.prompt,responseSchema(g,false),{temperature:0.85});applyAI(g,data);}
   }
   await fs.writeFile(path.join(gameDir(id),'undo.json'),prevSnapshot);
   await writeGame(g);return send(res,200,await publicGame(g));
  }
  throw Error(tr('Nem engedélyezett művelet.'));
 }catch(error){console.error('HANDLER',error);send(res,error.status||400,{error:tr(error.message)||tr('Érvénytelen kérés.'), ...(process.env.EARIA_DEBUG?{stack:String(error.stack).slice(0,800)}:{})});}
}

server.listen(PORT,'127.0.0.1',()=>console.log(`Earia ${VERSION}: http://127.0.0.1:${PORT}`));
process.on('SIGINT',()=>{shuttingDown=true;server.close(()=>process.exit(0));});

