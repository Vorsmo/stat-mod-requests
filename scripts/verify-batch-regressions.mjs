import assert from 'node:assert/strict';
import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures,planXmlEdits,compileXmlFiles} from '../lib/xmlForge.js';

function req(id,name,slug,tier,nation,type){return {id,public_id:id,tank_name:name,tank_slug:slug,tank_tier:tier,tank_nation:nation,tank_type:type,xmlProfile:{stats:{}},modifications:[]};}
const base=[
 req('CAX','Centurion Action X','centurion-ax',10,'uk','medium'),
 req('40TP','40TP','40tp',6,'poland','medium'),
 req('BZ79','BZ-79','bz-79',11,'china','heavy'),
 // These names previously poisoned fuzzy component-file detection in batch mode.
 req('BIRCH','GB26_Birch_Gun','GB26_Birch_Gun',4,'United Kingdom','Artillery'),
 req('CONQG','GB31_Conqueror_Gun','GB31_Conqueror_Gun',10,'United Kingdom','Artillery'),
 req('TURRET','GB87_Chieftain_T95_turret','GB87_Chieftain_T95_turret',10,'United Kingdom','Heavy Tank'),
];
const prep=prepareBuiltInXml(base);assert.equal(prep.resolutionErrors.length,0,JSON.stringify(prep.resolutionErrors));
const mods=[];
for(const r of prep.requests){const f=describeXmlFeatures(r,prep.sources);assert(f.available,`${r.tank_name}: ${f.error}`);assert(f.gunName,`${r.tank_name}: no gun`);assert(f.gunSoundPresets.length,`${r.tank_name}: no sound effects list`);if(r.id==='CAX'){
  // Simulate the three stale shell IDs shown by requests created before resolver fixes.
  for(const sh of f.shells){mods.push({owner:r.id,mod:{stat_key:`Shell ${sh.slot+1} Damage`,current_value:sh.damage,requested_value:sh.damage+10,operation:'replace',meta:{kind:'shell',slot:sh.slot,field:'damage',shellName:`OLD_WRONG_GUN_SHELL_${sh.slot}`}}});}
  const to=f.gunSoundPresets.find(x=>x!==f.currentGunSound);mods.push({owner:r.id,mod:{stat_key:'Gun sound preset',current_value:0,requested_value:0,operation:'replace',meta:{kind:'gunSound',from:f.currentGunSound,to}}});
}}
const requests=prep.requests.map(r=>({...r,modifications:mods.filter(x=>x.owner===r.id).map(x=>x.mod)}));
const plan=planXmlEdits(requests,prep.sources);assert.equal(plan.unresolved.length,0,JSON.stringify(plan.unresolved,null,2));assert.equal(plan.conflicts.length,0,JSON.stringify(plan.conflicts,null,2));
assert(plan.mutations.some(e=>e.filePath===prep.requests.find(r=>r.id==='CAX').xmlVehiclePath&&e.leafPath.endsWith('/effects')),'sound did not target Centurion AX base vehicle XML');
assert.equal(plan.edits.filter(e=>e.stat.startsWith('Shell ')).length,3,'stale shell edits were not all repaired');
const out=compileXmlFiles(plan,prep.sources);assert(out.some(f=>f.path===prep.requests.find(r=>r.id==='CAX').xmlVehiclePath),'compiled Centurion AX vehicle XML missing');
console.log('Batch regression OK: vehicle filenames containing Gun/turret no longer hijack component detection; 3 stale shell edits repaired; vehicle-local sound edit compiles.');
