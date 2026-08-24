import {xmlDatasetIndex,prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures,planXmlEdits} from '../lib/xmlForge.js';
const idx=xmlDatasetIndex();const groups=new Map();for(const v of idx.vehicles){const a=groups.get(v.nation)||[];a.push(v);groups.set(v.nation,a)}
let total=0,available=0,soundPlans=0,shellChecks=0;const failures=[];
for(const [nation,vs] of groups){ if(process.argv[2] && nation!==process.argv[2]) continue;
 const reqs=vs.map((v,i)=>({id:`${nation}-${i}`,public_id:`AUD-${i}`,tank_name:v.internalId,tank_slug:v.internalId,tank_tier:v.tier,tank_nation:v.nation,tank_type:v.type,xmlProfile:{stats:{}},modifications:[]}));
 const prep=prepareBuiltInXml(reqs);if(prep.resolutionErrors.length)failures.push(...prep.resolutionErrors.map(x=>`${nation}: ${x.tank}: ${x.reason}`));
 for(const req of prep.requests){total++;const f=describeXmlFeatures(req,prep.sources);if(!f.available){failures.push(`${req.tank_name}: ${f.error}`);continue;}available++;
   if(f.gunSoundPresets?.length){const to=f.gunSoundPresets.find(x=>x!==f.currentGunSound)||f.gunSoundPresets[0];const r={...req,modifications:[{stat_key:'Gun sound preset',current_value:0,requested_value:0,operation:'replace',meta:{kind:'gunSound',from:f.currentGunSound,to}}]};const p=planXmlEdits([r],prep.sources);if(p.unresolved.length||p.conflicts.length)failures.push(`${req.tank_name}: sound ${p.unresolved[0]?.reason||'conflict'}`);else soundPlans++;}
   for(const sh of f.shells||[]){if(!sh.name){failures.push(`${req.tank_name}: unnamed shell slot ${sh.slot+1}`);continue;}shellChecks++;}
 }
 console.log(`${nation}: ${vs.length} checked`);
}
console.log({total,available,soundPlans,shellChecks,failures:failures.length});if(failures.length){console.log(failures.slice(0,80));process.exit(1)}
