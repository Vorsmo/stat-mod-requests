import {xmlDatasetIndex,prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures,planXmlEdits} from '../lib/xmlForge.js';

const wanted=process.argv[2];
const vs=xmlDatasetIndex().vehicles.filter(v=>!wanted||v.nation===wanted);
const reqs=vs.map((v,i)=>({
  id:`a${i}`,public_id:`AUD${i}`,tank_name:v.internalId,tank_slug:v.internalId,
  tank_tier:v.tier,tank_nation:v.nation,tank_type:v.type,xmlProfile:{stats:{}},modifications:[]
}));
const prep=prepareBuiltInXml(reqs);
let available=0,missingCurrentSound=0,soundPlanFail=0,shellPlanFail=0,shellPlans=0;
const issues=[];
for(const req of prep.requests){
  const f=describeXmlFeatures(req,prep.sources);
  if(!f.available){issues.push([req.tank_name,'feature',f.error]);continue;}
  available++;
  if(!f.currentGunSound)missingCurrentSound++;
  const alt=(f.gunSoundPresets||[]).find(x=>x!==f.currentGunSound)||(f.gunSoundPresets||[])[0];
  if(alt){
    const p=planXmlEdits([{...req,modifications:[{stat_key:'Gun sound preset',current_value:0,requested_value:0,operation:'replace',meta:{kind:'gunSound',from:f.currentGunSound,to:alt}}]}],prep.sources);
    if(p.unresolved.length||p.conflicts.length){soundPlanFail++;if(issues.length<30)issues.push([req.tank_name,'sound',p.unresolved[0]?.reason||'conflict']);}
  }
  for(const sh of f.shells||[]){
    for(const [field,label] of [['damage','Damage'],['moduleDamage','Module Damage'],['penetration','Penetration'],['velocity','Velocity'],['maxRange','Max Range']]){
      const val=Number(sh[field]);if(!Number.isFinite(val))continue;shellPlans++;
      const p=planXmlEdits([{...req,modifications:[{stat_key:`Shell ${sh.slot+1} ${label}`,current_value:val,requested_value:val+0.123,operation:'replace',meta:{kind:'shell',slot:sh.slot,field,shellName:sh.name}}]}],prep.sources);
      if(p.unresolved.length||p.conflicts.length){shellPlanFail++;if(issues.length<30)issues.push([req.tank_name,`shell ${sh.slot+1} ${field}`,p.unresolved[0]?.reason||'conflict']);}
    }
  }
}
console.log(JSON.stringify({nation:wanted,total:vs.length,resolutionErrors:prep.resolutionErrors.length,available,missingCurrentSound,soundPlanFail,shellPlans,shellPlanFail,issues},null,2));
if(prep.resolutionErrors.length||available!==vs.length||soundPlanFail||shellPlanFail)process.exit(1);
