import {promises as fs} from 'node:fs';
import {atomicJson} from './storage.mjs';
import {protectKey,revealKey} from './key.mjs';
import {t as tr} from './i18n.mjs';

export const DEFAULTS={
 language:'en',apiKeyEncrypted:'',
 textModel:'deepseek-v4.1-flash-1017-uncensored',
 imageModel:'qwen-image-3-uncensored',editModel:'qwen-edit-uncensored',
 stylePack:'default',speciesPack:'default'
};

export async function loadConfig(file){
 try{
  const raw=JSON.parse((await fs.readFile(file,'utf8')).replace(/^\uFEFF/,''));
  return {...DEFAULTS,...raw};
 }catch{return {...DEFAULTS};}
}

export function publicConfig(config){
 const {apiKeyEncrypted,...rest}=config;
 return {...rest,hasKey:Boolean(apiKeyEncrypted)};
}

export async function saveSetup(file,b,current){
 const language=b.language==='hu'||b.language==='en'?b.language:current.language;
 const textModel=String(b.textModel??current.textModel).trim().slice(0,200);
 const imageModel=String(b.imageModel??current.imageModel).trim().slice(0,120);
 const editModel=String(b.editModel??current.editModel).trim().slice(0,120);
 if(!textModel||!imageModel||!editModel)throw Error(tr('Érvénytelen kérés.'));
 const key=typeof b.apiKey==='string'?b.apiKey.trim():'';
 if(key&&(key.length>4096||/\s/.test(key)))throw Error(tr('Érvénytelen API-kulcs.'));
 if(!key&&!current.apiKeyEncrypted)throw Error(tr('Hiányzó API-kulcs.'));
 const next={...current,language,textModel,imageModel,editModel,apiKeyEncrypted:key?await protectKey(key):current.apiKeyEncrypted};
 await atomicJson(file,next);
 return next;
}

export {revealKey};
