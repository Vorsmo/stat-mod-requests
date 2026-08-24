import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {decodePackedSource,sourceIsPacked} from '../lib/xmlForge.js';
import {parsePackedXml,scanPackedLeaves} from '../lib/packedXml.js';
const req={public_id:'x',tank_name:'E 50 M',tank_slug:'e-50-m',tank_tier:10,tank_nation:'Germany',tank_type:'Medium Tank',modifications:[]};
const {requests,sources}=prepareBuiltInXml([req]);
for(const s of sources.filter(x=>/components\/(guns|shells)\.xml$/.test(x.path))){
 console.log('\n',s.path);const leaves=scanPackedLeaves(parsePackedXml(decodePackedSource(s)));
 const filt=leaves.filter(l=>/105mm_Kw_K_L_52_Ausf_K|Pzgr|Gr_39|Sprg|105mm/i.test(l.path));
 for(const l of filt.slice(0,180)) console.log(l.path,'=',l.text);
}
