import {promises as fs} from 'node:fs';
import path from 'node:path';
import {t as tr} from './i18n.mjs';

const SIZES=/^\d{3,4}x\d{3,4}$/;

function checkStyle(style){
 for(const key of ['quality','negative','characterPose'])if(!style[key])throw Error(tr('A stíluscsomag sérült.'));
 if(!SIZES.test(String(style.sizes?.character))||!SIZES.test(String(style.sizes?.scene)))throw Error(tr('A stíluscsomag sérült.'));
 if(!style.imageModel||!style.editModel)throw Error(tr('A stíluscsomag sérült.'));
}

function checkSpecies(species){
 if(!species.female||!species.male||!species.reference)throw Error(tr('A fajcsomag sérült.'));
}

export async function loadPacks(root,config){
 const style=JSON.parse(await fs.readFile(path.join(root,'packs','style',config.stylePack+'.json'),'utf8'));
 const species=JSON.parse(await fs.readFile(path.join(root,'packs','species','manifest.json'),'utf8'));
 checkStyle(style);checkSpecies(species);
 const speciesDir=path.join(root,'packs','species');
 for(const file of new Set(Object.values(species.reference)))try{await fs.access(path.join(speciesDir,file));}catch{}
 return {style,species,speciesDir};
}

export function speciesFor(packs,c){
 if(c.sex!=='male')return {base:packs.species.female,ref:packs.species.reference.human,anatomy:packs.species.anatomyFemale};
 const base=packs.species.male[c.clan];
 if(!base)throw Error(tr('A fajcsomag sérült.'));
 return {base,ref:packs.species.reference[c.clan],anatomy:packs.species.anatomyMale[c.clan]||'erect penis'};
}

export function clothingFor(packs,c){
 return packs.species.clothing[c.sex==='male'?c.clan:'female']||packs.species.clothing[c.clan]||'simple clothes';
}
