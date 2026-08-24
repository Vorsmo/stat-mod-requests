import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {decodePackedSource} from '../lib/xmlForge.js';
import {parsePackedXml,findPackedLeaf,PackedXmlTypes} from '../lib/packedXml.js';
for(const req of [
 {public_id:'x',tank_name:'AMX 50 B',tank_slug:'amx-50-b',tank_tier:10,tank_nation:'France',tank_type:'Heavy Tank',modifications:[]},
 {public_id:'y',tank_name:'Progetto 65',tank_slug:'progetto-65',tank_tier:10,tank_nation:'Italy',tank_type:'Medium Tank',modifications:[]},
]){
 const {requests,sources}=prepareBuiltInXml([req]);const r=requests[0],s=sources.find(x=>x.path===r.xmlVehiclePath);const tree=parsePackedXml(decodePackedSource(s));
 const base=req.tank_name==='AMX 50 B'?'turrets0/Turret_1_F10_AMX_50B/guns/_120mm_SA_46':'turrets0/Turret_1_It08_Progetto_M40_mod_65/guns/Cannone_da_105_51_M68';
 for(const p of ['reloadTime','clip/count','clip/rate','autoreload/reloadTime','effects','reloadEffect']){const f=findPackedLeaf(tree,base+'/'+p);console.log(req.tank_name,p,f?.node?.type,f?.text)}
}
console.log(PackedXmlTypes);
