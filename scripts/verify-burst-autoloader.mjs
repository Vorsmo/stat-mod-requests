import assert from 'node:assert/strict';
import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures,planXmlEdits,compileXmlFiles} from '../lib/xmlForge.js';
import {parsePackedXml,scanPackedLeaves,findPackedElement,PackedXmlTypes} from '../lib/packedXml.js';

function req(modifications=[]){return {id:'BURST',public_id:'BURST',tank_name:'Leopard 1',tank_slug:'leopard-1',tank_tier:10,tank_nation:'Germany',tank_type:'medium',status:'approved',xmlProfile:{stats:{}},modifications};}
function mode(meta){return {stat_key:'Firing mode',current_value:0,requested_value:0,operation:'replace',meta:{kind:'firingMode',from:'single',to:'autoloader',...meta}};}
function compile(mod){const prep=prepareBuiltInXml([req([mod])]);assert.equal(prep.resolutionErrors.length,0,JSON.stringify(prep.resolutionErrors));const plan=planXmlEdits(prep.requests,prep.sources);assert.equal(plan.unresolved.length,0,JSON.stringify(plan.unresolved));assert.equal(plan.conflicts.length,0,JSON.stringify(plan.conflicts));const files=compileXmlFiles(plan,prep.sources);assert.deepEqual(files.map(f=>f.path),['germany/G89_Leopard1.xml']);return {prep,plan,file:files[0]};}

// Regular autoloader remains the existing implementation and must not gain <burst>.
let out=compile(mode({autoloaderType:'regular',clipSize:4,intraclip:2.5,fullClipReload:30}));
let tree=parsePackedXml(out.file.content),base='turrets0/Turret_1_G89_Leopard1/guns/_105mm_Bordkanone_L7A3';
let leaves=new Map(scanPackedLeaves(tree).map(x=>[x.path,x]));
assert.equal(leaves.get(`${base}/clip/count`)?.text,'4');
assert.equal(leaves.get(`${base}/clip/rate`)?.text,'24');
assert.equal(leaves.get(`${base}/reloadTime`)?.text,'30');
assert.equal(leaves.has(`${base}/burst/count`),false);
assert.equal(leaves.has(`${base}/burst/rate`),false);

// Burst autoloader: <burst> is vehicle-local, after <clip>, with native integer scalar types.
out=compile(mode({autoloaderType:'burst',clipSize:6,intraclip:2.5,fullClipReload:30,burstCount:2,burstRate:120}));
tree=parsePackedXml(out.file.content);leaves=new Map(scanPackedLeaves(tree).map(x=>[x.path,x]));
assert.equal(leaves.get(`${base}/clip/count`)?.text,'6');
assert.equal(leaves.get(`${base}/burst/count`)?.text,'2');
assert.equal(leaves.get(`${base}/burst/rate`)?.text,'120');
assert.equal(leaves.get(`${base}/burst/count`)?.node.type,PackedXmlTypes.INTEGER);
assert.equal(leaves.get(`${base}/burst/rate`)?.node.type,PackedXmlTypes.INTEGER);
const gun=findPackedElement(tree,base);assert(gun);const order=gun.children.map(x=>x.name);assert(order.indexOf('clip')>=0);assert(order.indexOf('burst')===order.indexOf('clip')+1,`burst must be immediately after clip, got ${order.join(', ')}`);
assert(order.indexOf('burst')<order.indexOf('models'),'burst must remain before models/effects');

// Missing either required burst field must fail closed in the XML plan.
for(const bad of [
 {autoloaderType:'burst',clipSize:6,intraclip:2.5,fullClipReload:30,burstRate:120},
 {autoloaderType:'burst',clipSize:6,intraclip:2.5,fullClipReload:30,burstCount:2},
 {autoloaderType:'burst',clipSize:2,intraclip:2.5,fullClipReload:30,burstCount:3,burstRate:120}
]){
 const prep=prepareBuiltInXml([req([mode(bad)])]);const plan=planXmlEdits(prep.requests,prep.sources);assert.equal(plan.unresolved.length,1,'invalid burst request must be unresolved');
}

// Native burst definitions use the same clip + burst sibling schema and should be detected as burst autoloaders.
const native={id:'NATIVE',public_id:'NATIVE',tank_name:'Char Mle. 75',tank_slug:'char-mle-75',tank_tier:9,tank_nation:'France',tank_type:'light',modifications:[]};
const np=prepareBuiltInXml([native]);assert.equal(np.resolutionErrors.length,0,JSON.stringify(np.resolutionErrors));const nf=describeXmlFeatures(np.requests[0],np.sources);assert.equal(nf.available,true);assert.equal(nf.firingMode,'autoloader');assert.equal(nf.autoloaderType,'burst');assert(Number(nf.burstCount)>=2);assert(Number(nf.burstRate)>0);

console.log('Burst autoloader OK: regular/burst selection, required fields, native XML order/types, and native burst detection.');
