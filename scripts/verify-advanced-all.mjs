import {xmlDatasetIndex,prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures,planXmlEdits} from '../lib/xmlForge.js';

function featureFor(req){
  const full={id:'verify',public_id:'VERIFY',xmlProfile:{stats:{}},modifications:[],...req};
  const prep=prepareBuiltInXml([full]);
  const resolved=prep.requests[0];
  if(prep.resolutionErrors.length||!resolved?.xmlVehiclePath) return {feature:{available:false,error:prep.resolutionErrors[0]?.reason||'vehicle resolution failed'},resolved,prep};
  return {feature:describeXmlFeatures(resolved,prep.sources),resolved,prep};
}

const idx=xmlDatasetIndex();
let available=0; const failures=[]; let threeShells=0,lessShells=0;
for(const v of idx.vehicles){
  const {feature}=featureFor({tank_name:v.internalId,tank_slug:v.internalId,tank_tier:v.tier,tank_nation:v.nation,tank_type:v.type});
  if(feature.available){available++; if((feature.shells||[]).length>=3)threeShells++; else lessShells++;}
  else failures.push(`${v.path}: ${feature.error}`);
}
if(failures.length) throw new Error(`Advanced XML controls unavailable for ${failures.length} vehicle(s):\n${failures.slice(0,20).join('\n')}`);

const regressions=[
  {name:'Centurion Action X',slug:'centurion-ax',tier:10,nation:'uk',type:'medium',expect:'GB86_Centurion_Action_X',gun:'_105mm_Gun_L7_HEAT'},
  {name:'40TP',slug:'40tp',tier:6,nation:'poland',type:'medium',expect:'Pl10_40TP_Habicha',gun:'_90mm_wz_39_40_40TP'},
  {name:'BZ-79',slug:'bz-79',tier:11,nation:'china',type:'heavy',expect:'Ch67_BZ_79',gun:'_152_mm_ZPL_75'},
];
for(const t of regressions){
  const {feature,resolved,prep}=featureFor({tank_name:t.name,tank_slug:t.slug,tank_tier:t.tier,tank_nation:t.nation,tank_type:t.type});
  if(!feature.available) throw new Error(`${t.name}: advanced controls unavailable: ${feature.error}`);
  if(resolved.xmlVehicleId!==t.expect) throw new Error(`${t.name}: resolved ${resolved.xmlVehicleId}, expected ${t.expect}`);
  if(feature.gunName!==t.gun) throw new Error(`${t.name}: resolved gun ${feature.gunName}, expected ${t.gun}`);
  // Sound plan must work even when the original gun does not contain an explicit effects leaf.
  const to=(feature.gunSoundPresets||[]).find(x=>x!==feature.currentGunSound);
  if(!to) throw new Error(`${t.name}: no alternate shared guns.xml <effects> value available.`);
  const req={...resolved,id:'verify',public_id:'VERIFY',modifications:[{stat_key:'Gun sound preset',current_value:0,requested_value:0,operation:'replace',meta:{kind:'gunSound',from:feature.currentGunSound,to}}]};
  const plan=planXmlEdits([req],prep.sources);
  if(plan.unresolved.length) throw new Error(`${t.name}: gun sound plan unresolved: ${JSON.stringify(plan.unresolved)}`);
  if((plan.edits.length+plan.mutations.length)<1) throw new Error(`${t.name}: gun sound plan produced no edit/mutation.`);
  const soundEdit=[...(plan.edits||[]),...(plan.mutations||[])].find(x=>x.stat==='Gun sound preset');
  if(!soundEdit||soundEdit.filePath!==resolved.xmlVehiclePath||!soundEdit.leafPath.endsWith(`/guns/${feature.gunName}/effects`)) throw new Error(`${t.name}: sound edit is not targeting the vehicle-local active gun <effects>: ${JSON.stringify(soundEdit)}`);
}
console.log(`Universal advanced resolver OK: ${available}/${idx.vehicles.length} vehicle definitions expose advanced controls; ${threeShells} have >=3 shell slots, ${lessShells} have fewer; Centurion AX, 40TP and BZ-79 regressions + gun-sound plans passed.`);
