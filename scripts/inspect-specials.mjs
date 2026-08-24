import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {decodePackedSource,sourceIsPacked} from '../lib/xmlForge.js';
import {parsePackedXml,scanPackedLeaves} from '../lib/packedXml.js';

const reqs=[
 {public_id:'x',tank_name:'AMX 50 B',tank_slug:'amx-50-b',tank_tier:10,tank_nation:'France',tank_type:'Heavy Tank',modifications:[]},
 {public_id:'y',tank_name:'Progetto 65',tank_slug:'progetto-65',tank_tier:10,tank_nation:'Italy',tank_type:'Medium Tank',modifications:[]},
 {public_id:'z',tank_name:'E 50 M',tank_slug:'e-50-m',tank_tier:10,tank_nation:'Germany',tank_type:'Medium Tank',modifications:[]},
];
const {requests,sources}=prepareBuiltInXml(reqs);
for(const req of requests){
 console.log('\n###',req.tank_name,req.xmlVehiclePath);
 const s=sources.find(x=>x.path===req.xmlVehiclePath);
 const leaves=sourceIsPacked(s)?scanPackedLeaves(parsePackedXml(decodePackedSource(s))):[];
 for(const l of leaves){if(/clip|reload|autoreload|auto.?reload|sound|effects|shot|burst|dual|cassette|magazine/i.test(l.path)) console.log(l.path,'=',l.text);}
}
for(const s of sources.filter(x=>/components\/guns\.xml$/i.test(x.path))){
 console.log('\n### GUNS',s.path);
 const leaves=scanPackedLeaves(parsePackedXml(decodePackedSource(s)));
 let count=0;
 for(const l of leaves){if(/clip|reload|autoreload|auto.?reload|sound|effects|shot|burst|cassette|magazine/i.test(l.path)){console.log(l.path,'=',l.text); if(++count>180)break;}}
}
