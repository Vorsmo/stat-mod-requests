import assert from 'node:assert/strict';
import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures,planXmlEdits,compileXmlFiles} from '../lib/xmlForge.js';
import {parsePackedXml,scanPackedLeaves} from '../lib/packedXml.js';
function base(name,slug,tier,nation,type){return {id:name,public_id:name,tank_name:name,tank_slug:slug,tank_tier:tier,tank_nation:nation,tank_type:type,xmlProfile:{stats:{}},modifications:[]};}
for(const r0 of [base('Centurion AX','centurion-ax',10,'uk','medium'),base('40TP','40tp',6,'poland','medium'),base('BZ-79','bz-79',11,'china','heavy')]){
 const prep=prepareBuiltInXml([r0]);assert.equal(prep.resolutionErrors.length,0,`${r0.tank_name}: vehicle`);const rr=prep.requests[0],f=describeXmlFeatures(rr,prep.sources);assert(f.available,`${r0.tank_name}: features ${f.error}`);const alt=f.gunSoundPresets.find(x=>x!==f.currentGunSound);assert(alt,`${r0.tank_name}: alternate sound`);
 rr.modifications=[{stat_key:'Gun sound preset',current_value:0,requested_value:0,operation:'replace',meta:{kind:'gunSound',from:f.currentGunSound,to:alt}}];const plan=planXmlEdits([rr],prep.sources);assert.equal(plan.unresolved.length,0,`${r0.tank_name}: sound unresolved ${JSON.stringify(plan.unresolved)}`);assert.equal(plan.conflicts.length,0);const e=[...plan.edits,...plan.mutations][0];assert.equal(e.filePath,rr.xmlVehiclePath,`${r0.tank_name}: sound must target base vehicle XML`);assert(e.leafPath.endsWith(`/guns/${f.gunName}/effects`),`${r0.tank_name}: wrong vehicle sound path ${e.leafPath}`);const out=compileXmlFiles(plan,prep.sources);const vf=out.find(x=>x.path===rr.xmlVehiclePath);assert(vf);const leaf=scanPackedLeaves(parsePackedXml(vf.content)).find(x=>x.path===e.leafPath);assert.equal(leaf?.text,alt,`${r0.tank_name}: compiled vehicle-local effect`);
 console.log(`${r0.tank_name}: ${f.gunName} sound ${f.currentGunSound||'(missing)'} -> ${alt} in ${e.filePath}`);
}
// Regression for requests created before a resolver fix: stale stored shell ids but correct slot/current values.
{
 const r0=base('Centurion AX','centurion-ax',10,'uk','medium');const prep=prepareBuiltInXml([r0]);const rr=prep.requests[0],f=describeXmlFeatures(rr,prep.sources);rr.modifications=f.shells.map((sh,i)=>({stat_key:`Shell ${i+1} Damage`,current_value:sh.damage,requested_value:sh.damage+10,operation:'replace',meta:{kind:'shell',slot:i,field:'damage',shellName:`STALE_OLD_RESOLVER_${i}`}}));const plan=planXmlEdits([rr],prep.sources);assert.equal(plan.unresolved.length,0,`stale shell repair failed ${JSON.stringify(plan.unresolved)}`);assert.equal(plan.edits.length,3);console.log('Three stale shell mappings safely repaired by slot + original value.');
}
// A vehicle that inherits <effects> from the shared gun must receive a local
// override in its own base XML instead of changing components/guns.xml.
{
 const r0=base('R147_Object_701','R147_Object_701',8,'USSR','heavy');const prep=prepareBuiltInXml([r0]);const rr=prep.requests[0],f=describeXmlFeatures(rr,prep.sources);assert(f.available);assert.equal(f.gunSoundSource,'inherited');const alt=f.gunSoundPresets.find(x=>x!==f.currentGunSound);assert(alt);rr.modifications=[{stat_key:'Gun sound preset',current_value:0,requested_value:0,operation:'replace',meta:{kind:'gunSound',from:f.currentGunSound,to:alt}}];const plan=planXmlEdits([rr],prep.sources);assert.equal(plan.unresolved.length,0);assert.equal(plan.mutations.length,1);assert.equal(plan.mutations[0].filePath,rr.xmlVehiclePath);assert(plan.mutations[0].leafPath.endsWith(`/guns/${f.gunName}/effects`));const out=compileXmlFiles(plan,prep.sources);const vf=out.find(x=>x.path===rr.xmlVehiclePath);const leaf=scanPackedLeaves(parsePackedXml(vf.content)).find(x=>x.path===plan.mutations[0].leafPath);assert.equal(leaf?.text,alt);console.log(`Inherited effect overridden locally in ${rr.xmlVehiclePath} for ${f.gunName}.`);
}
console.log('Vehicle-local sound + stale-shell regression fixes OK.');
// Regression: Tanks.gg profile metadata can be empty even though the selected
// directory row is valid. XML resolution must recover nation from tank identity.
for(const r0 of [base('Centurion AX','centurion-ax',10,'','medium'),base('40TP Habicha','40tp-habicha',6,'','medium'),base('Centurion AX','centurion-ax',10,'U.K.','medium')]){
 const prep=prepareBuiltInXml([r0]);assert.equal(prep.resolutionErrors.length,0,`${r0.tank_name}: nationless vehicle resolution`);const rr=prep.requests[0];assert(rr.tank_nation,`${r0.tank_name}: canonical nation was not restored`);const f=describeXmlFeatures(rr,prep.sources);assert(f.available,`${r0.tank_name}: nationless advanced features ${f.error}`);console.log(`${r0.tank_name}: missing Tanks.gg nation repaired as ${rr.tank_nation}; ${f.gunName} available.`);
}
console.log('Profile metadata fallback regression OK.');
