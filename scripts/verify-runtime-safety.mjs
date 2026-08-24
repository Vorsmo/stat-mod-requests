import assert from 'node:assert/strict';
import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures,planXmlEdits,compileXmlFiles,decodePackedSource} from '../lib/xmlForge.js';
import {parsePackedXml,findPackedElement,scanPackedLeaves} from '../lib/packedXml.js';
import {closeSharedGunShellPairs,runtimeWarnings,datasetFingerprint} from '../lib/xmlPackage.js';

function req({id='T',name,slug,tier,nation,type,mods=[]}){return {id,public_id:id,tank_name:name,tank_slug:slug,tank_tier:tier,tank_nation:nation,tank_type:type,status:'approved',xmlProfile:{stats:{}},modifications:mods};}
function compile(r){const p=prepareBuiltInXml([r]);assert.equal(p.resolutionErrors.length,0,JSON.stringify(p.resolutionErrors));const plan=planXmlEdits(p.requests,p.sources);assert.equal(plan.unresolved.length,0,JSON.stringify(plan.unresolved));assert.equal(plan.conflicts.length,0,JSON.stringify(plan.conflicts));return {prep:p,plan,files:compileXmlFiles(plan,p.sources)};}
const firing={stat_key:'Firing mode',current_value:0,requested_value:0,operation:'replace',meta:{kind:'firingMode',from:'single',to:'autoloader',clipSize:4,intraclip:2.5,fullClipReload:30}};
const sound={stat_key:'Gun sound preset',current_value:0,requested_value:0,operation:'replace',meta:{kind:'gunSound',from:'shot_large',to:'shot_superhuge'}};
const leopard=req({id:'LEO',name:'Leopard 1',slug:'leopard-1',tier:10,nation:'Germany',type:'medium',mods:[firing,sound]});
const a=compile(leopard);assert.deepEqual(a.files.map(x=>x.path),['germany/G89_Leopard1.xml']);
const tree=parsePackedXml(a.files[0].content),base='turrets0/Turret_1_G89_Leopard1/guns/_105mm_Bordkanone_L7A3',gun=findPackedElement(tree,base);assert(gun);
const order=gun.children.map(x=>x.name);assert(order.indexOf('clip')>=0&&order.indexOf('clip')<order.indexOf('models'),'new clip must be in native pre-model position');
const leaves=new Map(scanPackedLeaves(tree).map(x=>[x.path,x.text]));assert.equal(leaves.get(`${base}/clip/count`),'4');assert.equal(leaves.get(`${base}/clip/rate`),'24');assert.equal(leaves.get(`${base}/reloadTime`),'30');assert.equal(leaves.get(`${base}/effects`),'shot_superhuge');
console.log('PASS Leopard conversion is vehicle-local and clip is inserted in native position');

// A special dual-gun/siege vehicle must refuse plain firing-mode conversion.
const y=req({id:'YONG',name:'Ch63_Yong_Bing',slug:'ch63-yong-bing',tier:9,nation:'China',type:'heavy'});const yp=prepareBuiltInXml([y]);const yf=describeXmlFeatures(yp.requests[0],yp.sources);assert.equal(yf.available,true);assert.equal(yf.firingModeConvertible,false);assert(/dualGun|special WoT firing mechanics/.test(yf.firingModeBlockedReason));
const bad={...yp.requests[0],modifications:[firing]};const badPlan=planXmlEdits([bad],yp.sources);assert.equal(badPlan.unresolved.length,1);console.log('PASS special firing mechanics fail closed');

// Vehicle-local sound must be mirrored into paired normal/siege runtime definitions.
const alt=(yf.gunSoundPresets||[]).find(x=>x!==yf.currentGunSound);assert(alt);const sy={...yp.requests[0],modifications:[{stat_key:'Gun sound preset',current_value:0,requested_value:0,operation:'replace',meta:{kind:'gunSound',from:yf.currentGunSound,to:alt}}]};const sp=planXmlEdits([sy],yp.sources);assert.equal(sp.unresolved.length,0,JSON.stringify(sp.unresolved));const sf=compileXmlFiles(sp,yp.sources).map(x=>x.path).sort();assert.deepEqual(sf,['china/Ch63_Yong_Bing.xml','china/Ch63_Yong_Bing_siege_mode.xml']);console.log('PASS paired runtime vehicle definitions receive the same local gun effect');

// A shared shell/gun edit must export the matching guns.xml + shells.xml pair.
const lp=prepareBuiltInXml([{...leopard,modifications:[]}]);const lf=describeXmlFeatures(lp.requests[0],lp.sources);const shell={...lp.requests[0],modifications:[{stat_key:'Shell 1 Penetration',current_value:lf.shells[0].penetration,requested_value:lf.shells[0].penetration+1,operation:'replace',meta:{kind:'shell',slot:0,shellName:lf.shells[0].name,field:'penetration'}}]};const pl=planXmlEdits([shell],lp.sources);assert.equal(pl.unresolved.length,0);const cf=compileXmlFiles(pl,lp.sources);assert(cf.some(x=>x.path==='germany/components/guns.xml'));const closed=closeSharedGunShellPairs(cf,lp.sources);assert(closed.files.some(x=>x.path==='germany/components/guns.xml'));assert(closed.files.some(x=>x.path==='germany/components/shells.xml'));console.log('PASS shared gun/shell edits close over a matched component pair');

const notes=runtimeWarnings({sharedNations:[],changed:a.files,requests:[leopard]});assert(notes.some(x=>/NOT required/.test(x)));assert(datasetFingerprint(lp.status).length===24);console.log('PASS runtime/install warnings and dataset fingerprint');
