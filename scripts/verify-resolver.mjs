import {xmlDatasetIndex,resolveXmlVehicle,prepareBuiltInXml} from '../lib/builtinXml.js';
import {planXmlEdits,compileXmlFiles} from '../lib/xmlForge.js';
import {parsePackedXml,scanPackedLeaves} from '../lib/packedXml.js';

const nationVariants={uk:'united kingdom',ussr:'russian',germany:'germany',usa:'american',france:'french',china:'chinese',japan:'japanese',czech:'czech',sweden:'swedish',poland:'polish',italy:'italian'};
const index=xmlDatasetIndex();
let wrong=0,errors=0;
for(const v of index.vehicles){
  const display=(v.aliases||[])[1]||v.internalId;
  const req={tank_name:display,tank_slug:display,tank_nation:nationVariants[v.nationDir]||v.nation,tank_tier:v.tier,tank_type:v.type};
  const r=resolveXmlVehicle(req);
  if(r.error){errors++;console.error('resolver error',v.path,display,r.error);continue;}
  if(r.vehicle.path!==v.path){wrong++;console.error('wrong resolver target',display,'expected',v.path,'got',r.vehicle.path);}
}
if(wrong||errors)throw new Error(`Resolver regression: ${wrong} wrong, ${errors} errors.`);


// Regression for UK/British nation aliases and the public Tanks.gg Centurion AX name.
for(const nation of ['uk','UK','United Kingdom','british','Britain','gb','Great Britain','England']){
  const req={tank_name:'centurion-ax',tank_slug:'centurion-ax',tank_nation:nation,tank_tier:10,tank_type:'medium'};
  const r=resolveXmlVehicle(req);
  if(r.error)throw new Error(`Centurion AX (${nation}) resolver error: ${r.error}`);
  if(r.vehicle.path!=='uk/GB86_Centurion_Action_X.xml')throw new Error(`Centurion AX (${nation}) resolved to ${r.vehicle.path}`);
}

// Regression for the real bug report: E 50 M must never resolve to E 50.
const e50m={id:'test',public_id:'VOR-E50M-TEST',tank_name:'e-50-m',tank_slug:'e-50-m',tank_nation:'germany',tank_tier:10,tank_type:'medium',modifications:[
  {stat_key:'Damage',current_value:390,requested_value:700,operation:'replace'},
  {stat_key:'Penetration',current_value:270,requested_value:400,operation:'replace'},
  {stat_key:'Aim time',current_value:2.01,requested_value:.2,operation:'replace'},
  {stat_key:'Top speed',current_value:60,requested_value:100,operation:'replace'},
  {stat_key:'Health',current_value:2050,requested_value:5000,operation:'replace'},
  {stat_key:'View range',current_value:400,requested_value:500,operation:'replace'},
  {stat_key:'Engine power',current_value:1300,requested_value:3500,operation:'replace'}
]};
const prep=prepareBuiltInXml([e50m]);
if(prep.resolutionErrors.length)throw new Error(JSON.stringify(prep.resolutionErrors));
if(prep.requests[0].xmlVehiclePath!=='germany/G73_E50_Ausf_M.xml')throw new Error(`E 50 M resolved to ${prep.requests[0].xmlVehiclePath}`);
const plan=planXmlEdits(prep.requests,prep.sources);
if(plan.unresolved.length||plan.conflicts.length)throw new Error(`E 50 M plan unsafe: ${JSON.stringify({unresolved:plan.unresolved,conflicts:plan.conflicts})}`);
const files=compileXmlFiles(plan,prep.sources);
for(const f of files){
  if(f.format!=='packed')continue;
  const leaves=scanPackedLeaves(parsePackedXml(f.content));
  for(const e of f.edits){
    const x=leaves.find(l=>l.path===e.leafPath&&l.occurrence===e.leafOccurrence);
    if(!x||String(x.text)!==String(e.newText))throw new Error(`Compiled edit mismatch: ${f.path} :: ${e.leafPath}`);
  }
}
const mapped=new Set(plan.edits.map(e=>`${e.filePath}::${e.leafPath}`));
for(const required of [
  'germany/components/shells.xml::_105mm_Pzgr_40_K/damage/armor',
  'germany/components/guns.xml::shared/_105mm_Kw_K_L_52_Ausf_K/shots/_105mm_Pzgr_40_K/piercingPower',
  'germany/G73_E50_Ausf_M.xml::speedLimits/forward',
  'germany/G73_E50_Ausf_M.xml::physics/detailed/engines/Maybach_HL_235/smplFwMaxSpeed',
  'germany/components/engines.xml::shared/Maybach_HL_235/power',
  'germany/G73_E50_Ausf_M.xml::physics/detailed/engines/Maybach_HL_235/smplEnginePower'
])if(!mapped.has(required))throw new Error(`Missing regression target ${required}`);

console.log(`Resolver OK: ${index.vehicles.length}/${index.vehicles.length} indexed vehicles map to themselves; E 50 M regression plan compiles with ${plan.edits.length} safe edits.`);
