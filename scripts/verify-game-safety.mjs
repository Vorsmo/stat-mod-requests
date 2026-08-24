import fs from 'fs';
import path from 'path';
import {readZip} from '../lib/zip.js';
import {isPackedXml,parsePackedXml,serializePackedXml,scanPackedLeaves} from '../lib/packedXml.js';
import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {planXmlEdits,compileXmlFiles,describeXmlFeatures} from '../lib/xmlForge.js';

const root=path.resolve('data/wotxml');let checked=0;
for(const zipName of fs.readdirSync(root).filter(x=>x.endsWith('.zip'))){
  const entries=readZip(fs.readFileSync(path.join(root,zipName)));
  for(const e of entries){
    const name=e.name,b=e.data;
    if(e.dir||!name.endsWith('.xml')||!isPackedXml(b))continue;
    const out=serializePackedXml(parsePackedXml(b));
    if(!out.equals(b))throw new Error(`No-op packed XML is not byte-identical: ${name}`);
    checked++;
  }
}
console.log(`PASS canonical packed XML byte identity: ${checked}/${checked}`);

const req={id:'test',public_id:'TEST-LEOPARD',tank_name:'Leopard 1',tank_slug:'leopard-1',tank_tier:10,tank_nation:'Germany',tank_type:'medium',status:'approved',xmlProfile:{name:'Leopard 1',slug:'leopard-1',tier:10,nation:'Germany',type:'medium',stats:{}},modifications:[
 {id:'m1',stat_key:'Firing mode',current_value:0,requested_value:0,operation:'replace',meta:{kind:'firingMode',from:'single',to:'autoloader',fullClipReload:30,intraclip:2.5,clipSize:4}},
 {id:'m2',stat_key:'Gun sound preset',current_value:0,requested_value:0,operation:'replace',meta:{kind:'gunSound',from:'shot_large',to:'shot_superhuge'}}
]};
const prep=prepareBuiltInXml([req]);if(prep.resolutionErrors.length)throw new Error(JSON.stringify(prep.resolutionErrors));
const features=describeXmlFeatures(prep.requests[0],prep.sources);if(!features.available)throw new Error(features.error);
const plan=planXmlEdits(prep.requests,prep.sources);if(plan.conflicts.length||plan.unresolved.length)throw new Error(JSON.stringify({conflicts:plan.conflicts,unresolved:plan.unresolved},null,2));
const files=compileXmlFiles(plan,prep.sources);const paths=files.map(x=>x.path);
if(paths.length!==1||paths[0]!=='germany/G89_Leopard1.xml')throw new Error(`Leopard sound+autoloader unexpectedly modifies shared files: ${paths.join(', ')}`);
const leaves=scanPackedLeaves(parsePackedXml(files[0].content));const m=new Map(leaves.map(x=>[x.path,x.text]));const base='turrets0/Turret_1_G89_Leopard1/guns/_105mm_Bordkanone_L7A3';
for(const [p,v] of [[`${base}/effects`,'shot_superhuge'],[`${base}/clip/count`,'4'],[`${base}/clip/rate`,'24'],[`${base}/reloadTime`,'30']])if(m.get(p)!==v)throw new Error(`${p}: expected ${v}, got ${m.get(p)}`);
console.log('PASS Leopard 1 single → autoloader + vehicle-local shot_superhuge; no shared components emitted');

const shellReq={...req,public_id:'TEST-SHELL',modifications:[{id:'s1',stat_key:'Shell 1 Penetration',current_value:Number(features.shells[0].penetration),requested_value:Number(features.shells[0].penetration)+1,operation:'replace',meta:{kind:'shell',slot:0,shellName:features.shells[0].name,field:'penetration'}}]};
const prep2=prepareBuiltInXml([shellReq]);const plan2=planXmlEdits(prep2.requests,prep2.sources);if(plan2.conflicts.length||plan2.unresolved.length)throw new Error(JSON.stringify(plan2.unresolved));const out2=compileXmlFiles(plan2,prep2.sources);if(!out2.some(x=>x.path==='germany/components/guns.xml'))throw new Error('Expected shared guns.xml edit not generated.');
console.log('PASS shared guns.xml edit with gun→shell referential integrity validation');
