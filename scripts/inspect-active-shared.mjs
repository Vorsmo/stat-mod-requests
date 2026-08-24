import {prepareBuiltInXml} from '../lib/builtinXml.js';
import {parsePackedXml,scanPackedLeaves} from '../lib/packedXml.js';
import {decodePackedSource,describeXmlFeatures} from '../lib/xmlForge.js';
const tests=[['Centurion AX','centurion-ax',10,'uk','medium'],['40TP','40tp',6,'poland','medium'],['BZ-79','bz-79',11,'china','heavy'],['E 50 M','e-50-m',10,'germany','medium']];
for(const [name,slug,tier,nation,type] of tests){const req={id:'x',public_id:'x',tank_name:name,tank_slug:slug,tank_tier:tier,tank_nation:nation,tank_type:type,modifications:[],xmlProfile:{stats:{}}};const prep=prepareBuiltInXml([req]);const rr=prep.requests[0];const f=describeXmlFeatures(rr,prep.sources);const gf=prep.sources.find(s=>/components\/guns\.xml$/i.test(s.path));const leaves=scanPackedLeaves(parsePackedXml(decodePackedSource(gf)));const x=leaves.find(l=>l.path===`shared/${f.gunName}/effects`);console.log(name,f.gunName,'vehicle current',f.currentGunSound,'shared effect',x?.text,'path',x?.path);}
