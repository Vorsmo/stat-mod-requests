import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures,decodePackedSource,sourceIsPacked} from '../lib/xmlForge.js';
import {parsePackedXml,scanPackedLeaves} from '../lib/packedXml.js';
const tanks=[['Leopard 1','leopard-1',10,'Germany','medium'],['AMX 50 B','amx-50-b',10,'France','heavy'],['Progetto 65','progetto-65',10,'Italy','medium'],['TVP T 50/51','tvp-t-50-51',10,'Czechoslovakia','medium'],['Bat.-Châtillon 25 t','bat-chatillon-25-t',10,'France','medium'],['T57 Heavy Tank','t57-heavy-tank',10,'USA','heavy']];
for(const [name,slug,tier,nation,type] of tanks){
 const r={id:name,public_id:name,tank_name:name,tank_slug:slug,tank_tier:tier,tank_nation:nation,tank_type:type,xmlProfile:{stats:{}},modifications:[]};
 const p=prepareBuiltInXml([r]);const rr=p.requests[0];const f=describeXmlFeatures(rr,p.sources);
 console.log('\n###',name,rr.xmlVehiclePath,f.gunName,f.firingMode);
 const gunSrc=p.sources.find(s=>/components\/guns\.xml$/i.test(s.path));
 if(!gunSrc){console.log('NO GUN SRC');continue;}
 const leaves=scanPackedLeaves(parsePackedXml(decodePackedSource(gunSrc)));
 const prefix=`shared/${f.gunName}/`;
 for(const l of leaves.filter(l=>l.path.startsWith(prefix))) console.log(l.path.slice(prefix.length),'=',l.text);
}
