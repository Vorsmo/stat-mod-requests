import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {parsePackedXml,scanPackedLeaves} from '../lib/packedXml.js';
import {decodePackedSource,sourceIsPacked} from '../lib/xmlForge.js';
const tests=[
 {name:'Centurion AX',slug:'centurion-ax',tier:10,nation:'uk',type:'medium'},
 {name:'40TP',slug:'40tp',tier:6,nation:'poland',type:'medium'},
 {name:'BZ-79',slug:'bz-79',tier:11,nation:'china',type:'heavy'},
 {name:'E 50 M',slug:'e-50-m',tier:10,nation:'germany',type:'medium'},
];
for(const t of tests){
 const req={id:'x',public_id:'x',tank_name:t.name,tank_slug:t.slug,tank_tier:t.tier,tank_nation:t.nation,tank_type:t.type,modifications:[],xmlProfile:{stats:{}}};
 const p=prepareBuiltInXml([req]); const rr=p.requests[0]; console.log('\n'+t.name,rr.xmlVehiclePath,rr.xmlVehicleId,p.resolutionErrors);
 for(const s of p.sources.filter(s=>/components\/guns\.xml$/i.test(s.path))){
   const leaves=scanPackedLeaves(parsePackedXml(decodePackedSource(s)));
   const effects=leaves.filter(l=>/\/effects$/.test(l.path));
   console.log(s.path,'effects count',effects.length,'sample',effects.slice(0,8).map(x=>x.path+'='+x.text));
 }
}
