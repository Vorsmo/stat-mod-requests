import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures} from '../lib/xmlForge.js';
const reqs=[
 {id:'1',public_id:'x',tank_name:'Centurion AX',tank_slug:'centurion-ax',tank_nation:'uk',tank_tier:10,tank_type:'medium',modifications:[],xmlProfile:{stats:{}}},
 {id:'2',public_id:'x',tank_name:'40TP Habicha',tank_slug:'40tp-habicha',tank_nation:'poland',tank_tier:6,tank_type:'medium',modifications:[],xmlProfile:{stats:{}}},
 {id:'3',public_id:'x',tank_name:'BZ-79',tank_slug:'bz-79',tank_nation:'china',tank_tier:10,tank_type:'heavy',modifications:[],xmlProfile:{stats:{}}},
];
for(const r of reqs){
 const prep=prepareBuiltInXml([r]); const rr=prep.requests[0]; console.log('\n',r.tank_name, rr.xmlVehiclePath, rr.xmlVehicleId, prep.resolutionErrors);
 console.log(describeXmlFeatures(rr, prep.sources));
}
