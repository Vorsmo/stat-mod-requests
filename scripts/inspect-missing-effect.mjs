import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures,decodePackedSource} from '../lib/xmlForge.js';
import {parsePackedXml,scanPackedLeaves} from '../lib/packedXml.js';
for(const t of [
['A195_Gorilla','usa',11,'td'],['F143_Fauteur','france',11,'heavy'],['J52_STK_2','japan',11,'medium']]){
 const [name,nation,tier,type]=t; const req={id:'x',public_id:'x',tank_name:name,tank_slug:name,tank_tier:tier,tank_nation:nation,tank_type:type,modifications:[],xmlProfile:{stats:{}}};const p=prepareBuiltInXml([req]);const rr=p.requests[0];const f=describeXmlFeatures(rr,p.sources);console.log('\n',name,f.gunName);const gf=p.sources.find(s=>/components\/guns\.xml$/i.test(s.path));const leaves=scanPackedLeaves(parsePackedXml(decodePackedSource(gf)));console.log(leaves.filter(l=>l.path.startsWith(`shared/${f.gunName}/`)).map(l=>l.path+'='+l.text).slice(0,100));
}
