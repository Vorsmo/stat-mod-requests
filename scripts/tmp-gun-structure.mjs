import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {describeXmlFeatures,decodePackedSource,sourceIsPacked} from '../lib/xmlForge.js';
import {parsePackedXml,findPackedElement,PackedXmlTypes,packedValueText} from '../lib/packedXml.js';
const tanks=[['Leopard 1','leopard-1',10,'Germany','medium'],['AMX 50 B','amx-50-b',10,'France','heavy'],['Progetto 65','progetto-65',10,'Italy','medium'],['TVP T 50/51','tvp-t-50-51',10,'Czechoslovakia','medium'],['Char Futur 4','char-futur-4',9,'France','medium']];
for(const [name,slug,tier,nation,type] of tanks){
 const req={id:name,public_id:name,tank_name:name,tank_slug:slug,tank_tier:tier,tank_nation:nation,tank_type:type,xmlProfile:{stats:{}},modifications:[]};
 const p=prepareBuiltInXml([req]);const rr=p.requests[0],f=describeXmlFeatures(rr,p.sources);const src=p.sources.find(x=>x.path===rr.xmlVehiclePath);console.log('\n##',name,rr.xmlVehiclePath,f.gunName,f.firingMode);
 if(!src||!sourceIsPacked(src)){console.log('no packed');continue}const tree=parsePackedXml(decodePackedSource(src));
 // find all gun nodes by recursive path manually
 function walk(node,path=''){if(node.type!==0)return;for(const c of node.children||[]){const pp=path?path+'/'+c.name:c.name;if(c.node.type===0){if(pp.endsWith('/guns/'+f.gunName)){console.log('base',pp);console.log('children order:',c.node.children.map(x=>x.name).join(', '));for(const cc of c.node.children){console.log(' ',cc.name,'type',cc.node.type,cc.node.type===0?`{${cc.node.children.map(y=>y.name).join(',')}}`:`=${packedValueText(cc.node)}`)}}walk(c.node,pp)}}}
 walk(tree);
}
