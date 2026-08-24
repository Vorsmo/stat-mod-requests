import fs from 'node:fs';
import path from 'node:path';
import {readZip} from '../lib/zip.js';
import {isPackedXml,parsePackedXml,serializePackedXml} from '../lib/packedXml.js';
const root=path.join(process.cwd(),'data','wotxml');
const index=JSON.parse(fs.readFileSync(path.join(root,'index.json'),'utf8'));
let xml=0,packed=0;
for(const nation of [...new Set(index.vehicles.map(v=>v.nationDir))]){
  const entries=readZip(fs.readFileSync(path.join(root,`${nation}.zip`)));
  for(const e of entries){if(e.dir||!e.name.endsWith('.xml'))continue;xml++;if(isPackedXml(e.data)){const tree=parsePackedXml(e.data);parsePackedXml(serializePackedXml(tree));packed++;}}
}
console.log(`WoT XML database OK: ${index.vehicleCount} vehicle definitions, ${index.componentCount} component files, ${index.nations} nations, ${xml} bundled XML files, ${packed} packed-XML round trips.`);
