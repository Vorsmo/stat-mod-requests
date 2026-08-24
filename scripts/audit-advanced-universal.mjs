import {xmlDatasetIndex,prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures,planXmlEdits} from '../lib/xmlForge.js';

const idx=xmlDatasetIndex();
const byNation=new Map();
for(const v of idx.vehicles){const a=byNation.get(v.nation)||[];a.push(v);byNation.set(v.nation,a)}
let total=0, unavailable=0, soundFail=0, shellFail=0, shellMods=0, soundOk=0, shellOk=0;
const problems=[];
for(const [nation,vehicles] of byNation){
 const requests=vehicles.map((v,i)=>({id:`${nation}-${i}`,public_id:`AUD-${i}`,tank_name:v.internalId,tank_slug:v.internalId,tank_tier:v.tier,tank_nation:v.nation,tank_type:v.type,xmlProfile:{stats:{}},modifications:[]}));
 const prep=prepareBuiltInXml(requests);
 if(prep.resolutionErrors.length)problems.push(...prep.resolutionErrors.map(x=>({nation,kind:'vehicle',...x})));
 for(const req of prep.requests){
  total++;
  const f=describeXmlFeatures(req,prep.sources);
  if(!f.available){unavailable++;problems.push({nation,tank:req.tank_name,kind:'feature',reason:f.error});continue;}
  const alt=(f.gunSoundPresets||[]).find(x=>x!==f.currentGunSound);
  if(alt){
   const r={...req,modifications:[{stat_key:'Gun sound preset',current_value:0,requested_value:0,operation:'replace',meta:{kind:'gunSound',from:f.currentGunSound,to:alt}}]};
   const p=planXmlEdits([r],prep.sources);if(p.unresolved.length||p.conflicts.length){soundFail++;problems.push({nation,tank:req.tank_name,gun:f.gunName,kind:'sound',reason:p.unresolved[0]?.reason||'conflict'});} else soundOk++;
  }
  for(const sh of f.shells||[]){
   for(const [field,label] of [['damage','Damage'],['moduleDamage','Module Damage'],['penetration','Penetration'],['velocity','Velocity'],['maxRange','Max Range']]){
    const val=Number(sh[field]);if(!Number.isFinite(val))continue;shellMods++;
    const r={...req,modifications:[{stat_key:`Shell ${sh.slot+1} ${label}`,current_value:val,requested_value:val+(field==='penetration'?1:.1),operation:'replace',meta:{kind:'shell',slot:sh.slot,field,shellName:sh.name}}]};
    const p=planXmlEdits([r],prep.sources);if(p.unresolved.length||p.conflicts.length){shellFail++;if(problems.length<100)problems.push({nation,tank:req.tank_name,gun:f.gunName,shell:sh.name,field,kind:'shell',reason:p.unresolved[0]?.reason||'conflict'});}else shellOk++;
   }
  }
 }
 console.log(nation,'done',vehicles.length);
}
console.log({total,unavailable,soundOk,soundFail,shellMods,shellOk,shellFail,problemCount:problems.length});
console.log(problems.slice(0,100));
if(unavailable||soundFail||shellFail)process.exitCode=1;
