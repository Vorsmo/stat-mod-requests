import fs from 'node:fs';import path from 'node:path';
import {readZip} from '../lib/zip.js';import {parsePackedXml,scanPackedLeaves,isPackedXml} from '../lib/packedXml.js';
const base='data/wotxml';
for(const z of fs.readdirSync(base).filter(x=>x.endsWith('.zip')).sort()){
 const entries=readZip(fs.readFileSync(path.join(base,z)));const g=entries.find(e=>/components\/guns\.xml$/i.test(e.name));if(!g)continue;
 const leaves=scanPackedLeaves(parsePackedXml(g.data));const guns=new Map();for(const l of leaves){const m=l.path.match(/^shared\/([^/]+)\/(.+)$/);if(!m)continue;let x=guns.get(m[1]);if(!x)guns.set(m[1],x=new Set());x.add(m[2]);}
 let fx=0,missing=0;const examples=[];const vals=new Set();for(const [name,fields] of guns){if(fields.has('effects'))fx++;else{missing++;if(examples.length<8)examples.push(name)}}for(const l of leaves)if(/\/effects$/.test(l.path))vals.add(l.text);
 console.log(z,{guns:guns.size,withEffects:fx,missingEffects:missing,effects:[...vals].sort(),missingExamples:examples});
}
