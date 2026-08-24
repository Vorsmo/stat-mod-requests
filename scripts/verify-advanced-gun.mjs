import assert from 'node:assert/strict';
import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {planXmlEdits,compileXmlFiles,describeXmlFeatures} from '../lib/xmlForge.js';
import {parsePackedXml,scanPackedLeaves} from '../lib/packedXml.js';

function request({id,name,slug,tier,nation,type,mods}){return {id,public_id:id,tank_name:name,tank_slug:slug,tank_tier:tier,tank_nation:nation,tank_type:type,modifications:mods};}
function mode(from,to,extra={}){return {stat_key:'Firing mode',current_value:0,requested_value:0,operation:'replace',meta:{kind:'firingMode',from,to,...extra}};}
function compileOne(r){const prep=prepareBuiltInXml([r]);assert.equal(prep.resolutionErrors.length,0,`${r.id}: vehicle resolver`);const plan=planXmlEdits(prep.requests,prep.sources);assert.equal(plan.unresolved.length,0,`${r.id}: unresolved XML`);assert.equal(plan.conflicts.length,0,`${r.id}: XML conflict`);return {prep,plan,files:compileXmlFiles(plan,prep.sources)};}
function gunMap(result){const vf=result.files.find(f=>f.path===result.prep.requests[0].xmlVehiclePath);assert(vf,`vehicle output missing for ${result.prep.requests[0].public_id}`);const leaves=scanPackedLeaves(parsePackedXml(vf.content));const reload=leaves.find(l=>/\/guns\/[^/]+\/reloadTime$/.test(l.path));assert(reload,'active gun reload leaf missing');const base=reload.path.replace(/\/reloadTime$/,'');return new Map(leaves.filter(l=>l.path.startsWith(base+'/')).map(l=>[l.path.slice(base.length+1),l.text]));}

// Feature discovery: all three shells + sound + mode.
for(const r of [
 request({id:'E50M',name:'E50 Ausf. M',slug:'e-50-m',tier:10,nation:'Germany',type:'medium',mods:[{stat_key:'Damage',current_value:390,requested_value:390}]}),
 request({id:'50B',name:'AMX 50 B',slug:'amx-50-b',tier:10,nation:'France',type:'heavy',mods:[{stat_key:'Reload time',current_value:30,requested_value:30},{stat_key:'Clip size',current_value:4,requested_value:4},{stat_key:'Intra-clip reload',current_value:2.5,requested_value:2.5}]}),
 request({id:'PROG',name:'Progetto 65',slug:'progetto-65',tier:10,nation:'Italy',type:'medium',mods:[{stat_key:'Reload time',current_value:15.4,requested_value:15.4},{stat_key:'Clip size',current_value:4,requested_value:4},{stat_key:'Intra-clip reload',current_value:2.5,requested_value:2.5}]})
]){
 const prep=prepareBuiltInXml([r]);assert.equal(prep.resolutionErrors.length,0);const f=describeXmlFeatures(prep.requests[0],prep.sources);assert(f.available);assert.equal(f.shells.length,3);assert(f.currentGunSound);assert(f.gunSoundPresets.includes(f.currentGunSound));
}

// Three independent shell slots + gun sound + single -> autoloader.
let result=compileOne(request({id:'ADV',name:'E50 Ausf. M',slug:'e-50-m',tier:10,nation:'Germany',type:'medium',mods:[
 {stat_key:'Shell 1 Damage',current_value:390,requested_value:700,operation:'replace',meta:{kind:'shell',slot:0,field:'damage',shellName:'_105mm_Pzgr_40_K'}},
 {stat_key:'Shell 2 Penetration',current_value:330,requested_value:400,operation:'replace',meta:{kind:'shell',slot:1,field:'penetration',shellName:'_105mm_Gr_39_Hl_A_K'}},
 {stat_key:'Shell 3 Velocity',current_value:1200,requested_value:1600,operation:'replace',meta:{kind:'shell',slot:2,field:'velocity',shellName:'_105mm_Sprgr_18_K'}},
 {stat_key:'Gun sound preset',current_value:0,requested_value:0,operation:'replace',meta:{kind:'gunSound',from:'shot_large',to:'shot_huge'}},
 mode('single','autoloader',{clipSize:4,intraclip:2.5,fullClipReload:20})
]}));
let m=gunMap(result);assert.equal(m.get('clip/count'),'4');assert.equal(m.get('clip/rate'),'24');assert.equal(m.get('reloadTime'),'20');assert(!m.has('autoreload/reloadTime'));
m=gunMap(result);assert.equal(m.get('effects'),'shot_huge','gun sound must be written to the active gun in the base vehicle XML');

// single -> autoreloader.
result=compileOne(request({id:'S2R',name:'E50 Ausf. M',slug:'e-50-m',tier:10,nation:'Germany',type:'medium',mods:[mode('single','autoreloader',{clipSize:4,intraclip:2.5,fullClipReload:24})]}));
m=gunMap(result);assert.equal(m.get('clip/count'),'4');assert.equal(m.get('autoreload/reloadTime'),'6 6 6 6');

// autoloader -> single.
result=compileOne(request({id:'A2S',name:'AMX 50 B',slug:'amx-50-b',tier:10,nation:'France',type:'heavy',mods:[{stat_key:'Reload time',current_value:30,requested_value:30,operation:'replace'},mode('autoloader','single')]}));
m=gunMap(result);assert(!m.has('clip/count'));assert(!m.has('autoreload/reloadTime'));

// autoreloader -> autoloader.
result=compileOne(request({id:'R2A',name:'Progetto 65',slug:'progetto-65',tier:10,nation:'Italy',type:'medium',mods:[{stat_key:'Reload time',current_value:15.4,requested_value:15.4,operation:'replace'},{stat_key:'Clip size',current_value:4,requested_value:4,operation:'replace'},{stat_key:'Intra-clip reload',current_value:2.5,requested_value:2.5,operation:'replace'},mode('autoreloader','autoloader',{clipSize:4,intraclip:2.5,fullClipReload:15.4})]}));
m=gunMap(result);assert.equal(m.get('clip/count'),'4');assert(!m.has('autoreload/reloadTime'));

// True conflict: exact same shell node, different values.
const common={tank_name:'E50 Ausf. M',tank_slug:'e-50-m',tank_tier:10,tank_nation:'Germany',tank_type:'medium'};
let prep=prepareBuiltInXml([
 {...common,id:'C1',public_id:'C1',modifications:[{stat_key:'Shell 1 Damage',current_value:390,requested_value:600,operation:'replace',meta:{kind:'shell',slot:0,field:'damage',shellName:'_105mm_Pzgr_40_K'}}]},
 {...common,id:'C2',public_id:'C2',modifications:[{stat_key:'Shell 1 Damage',current_value:390,requested_value:700,operation:'replace',meta:{kind:'shell',slot:0,field:'damage',shellName:'_105mm_Pzgr_40_K'}}]}
]);
let plan=planXmlEdits(prep.requests,prep.sources);assert(plan.conflicts.length>0,'same-node shell conflict was not blocked');

console.log('Advanced gun XML features OK: 3 shell slots, sound presets, mode conversions and conflict guards.');
