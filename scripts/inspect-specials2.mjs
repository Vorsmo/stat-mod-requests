import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {decodePackedSource,sourceIsPacked} from '../lib/xmlForge.js';
import {parsePackedXml,scanPackedLeaves} from '../lib/packedXml.js';
const reqs=[
 ['AMX 50 B','amx-50-b',10,'France','Heavy Tank'],
 ['Progetto 65','progetto-65',10,'Italy','Medium Tank'],
 ['Rinoceronte','rinoceronte',10,'Italy','Heavy Tank'],
 ['E 50 M','e-50-m',10,'Germany','Medium Tank'],
 ['IS-3A','is-3a',8,'USSR','Heavy Tank'],
].map(([tank_name,tank_slug,tank_tier,tank_nation,tank_type],i)=>({public_id:String(i),tank_name,tank_slug,tank_tier,tank_nation,tank_type,modifications:[]}));
const {requests,sources}=prepareBuiltInXml(reqs);
for(const req of requests){
 console.log('\n###',req.tank_name,req.xmlVehiclePath);
 const s=sources.find(x=>x.path===req.xmlVehiclePath); if(!s) continue;
 const leaves=scanPackedLeaves(parsePackedXml(decodePackedSource(s)));
 for(const l of leaves){
   if(/^turrets\d*\/[^/]+\/guns\/[^/]+\//.test(l.path) && /(clip|reload|autoreload|auto.?reload|sound|effects|shot|burst|cassette|magazine|sequence|shell)/i.test(l.path)) console.log(l.path,'=',l.text);
 }
}
