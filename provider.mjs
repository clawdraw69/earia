// OpenUncensored API client: chat with JSON contract, images, credits.
import {t as tr} from './i18n.mjs';

const BASE='https://api.openuncensored.com/v1';
const noJsonMode=new Set();

function apiError(status){
 const map={
  401:tr('Hibás vagy lejárt API-kulcs.'),402:tr('Az API-kredit elfogyott.'),
  403:tr('Az API-hozzáférés tiltott.'),404:tr('Nem található.'),
  429:tr('Az API kérési korlátját elérted.')
 };
 const error=Error(map[status]||`${tr('Az API nem érhető el.')} (HTTP ${status})`);
 error.status=status;return error;
}

async function request(path,key,{method='GET',body,timeout=120000}={}){
 const response=await fetch(BASE+path,{
  method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','X-Title':'Earia'},
  body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(timeout)
 });
 if(!response.ok){
  const error=apiError(response.status);
  try{
   const text=await response.text();
   error.detail=text.slice(0,500);
   try{error.code=JSON.parse(text)?.error?.code||null;}catch{}
  }catch{}
  throw error;
 }
 return response;
}

async function json(path,key,options){return (await request(path,key,options)).json();}

export async function models(){return (await json('/models','')).data||[];}
export async function imageModels(){return (await json('/images/models','')).data||[];}
export async function credits(key){return (await json('/credits',key)).remaining_usd;}

function jsonOf(text){
 const raw=String(text??'').trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
 const attempts=[raw];
 const start=raw.indexOf('{'),end=raw.lastIndexOf('}');
 if(start>=0&&end>start)attempts.push(raw.slice(start,end+1));
 for(const attempt of attempts){try{return JSON.parse(attempt.trim());}catch{}}
 throw Error(tr('Az API nem adott feldolgozható JSON választ.'));
}

export async function chat({key,model,system,user,schema,temperature=0.85,maxTokens=8192}){
 const host='api.openuncensored.com';
 let tokens=maxTokens;
 async function once(note,temp=temperature){
  for(;;){
   const messages=[
    {role:'system',content:system+(note?`\nJAVÍTÁS: ${note}`:'')},
    {role:'user',content:user+'\n\nKizárólag JSON objektumot adj. A kötelező JSON-séma: '+JSON.stringify(schema)}
   ];
   const body={model,messages,temperature:temp,max_tokens:tokens,stream:false,...(noJsonMode.has(host)?{}:{response_format:{type:'json_object'}})};
   try{
    const result=await json('/chat/completions',key,{method:'POST',body,timeout:300000});
    return result.choices?.[0];
   }catch(error){
    if(error.status===400||error.status===422){
     if(!noJsonMode.has(host)&&/response_format|json[_ ]?mode|json_object/i.test(error.detail||'')){noJsonMode.add(host);continue;}
     if(/max_tokens|max_completion_tokens/i.test(error.detail||'')&&tokens>2048){tokens=2048;continue;}
    }
    throw error;
   }
  }
 }
 const first=await once();
 try{return jsonOf(first?.message?.content);}
 catch{
  const retry=await once(tr('Az előző válasz hibás volt. Ugyanazt add vissza, kizárólag a séma szerinti érvényes JSON-ként.'),Math.min(temperature,0.6));
  return jsonOf(retry?.message?.content);
 }
}

async function imageBytes(response){
 const result=await response.json();
 const item=result.data?.[0];
 if(!item?.b64_json)throw Error(tr('A kép nem készült el.'));
 return Buffer.from(item.b64_json,'base64');
}

// Exact size list from the API docs; anything else is rejected before spending credit.
// HU: Az API dokumentált méretlistája; más értéket küldés előtt elutasítunk.
export const SIZES=['auto','256x256','512x512','1024x1024','1536x1024','1024x1536','1792x1024','1024x1792'];
// negative_prompt is only honoured on Civitai checkpoints (Pony, Illustrious, SDXL).
// HU: A negative_prompt csak Civitai checkpointokon (Pony, Illustrious, SDXL) érvényes.
const CIVITAI=/^(pony-|cyberrealistic|juggernaut|pornmaster|lustify|hassaku|noobai|wai-illustrious|chroma)/;
export const canUseNegative=model=>CIVITAI.test(String(model||''));
export function checkSize(size){if(!SIZES.includes(String(size)))throw Object.assign(Error(tr('Nem támogatott képméret.')),{code:'invalid_size'});}

export async function generateImage({key,model,prompt,negative,size}){
 checkSize(size);
 return imageBytes(await request('/images/generations',key,{
  method:'POST',timeout:300000,
  body:{model,prompt,...(negative&&canUseNegative(model)?{negative_prompt:negative}:{}),size,n:1,response_format:'b64_json'}
 }));
}

// Editing models keep the subject; Civitai checkpoints do image to image with `strength`.
// HU: Az edit-modellek megtartják az alanyt; a Civitai checkpointok strength-tel kép–kép módban dolgoznak.
export async function editImage({key,model,prompt,negative,images,size,strength}){
 checkSize(size);
 const civitai=canUseNegative(model);
 return imageBytes(await request('/images/edits',key,{
  method:'POST',timeout:300000,
  body:{model,prompt,images:images.map(b=>'data:image/png;base64,'+b.toString('base64')),size,n:1,response_format:'b64_json',
   ...(civitai&&negative?{negative_prompt:negative}:{}),
   ...(civitai&&Number.isFinite(Number(strength))?{strength:Math.min(1,Math.max(0,Number(strength)))}:{})}
 }));
}
