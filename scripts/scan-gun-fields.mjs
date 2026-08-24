import {xmlDatasetIndex,prepareBuiltInXml} from '../lib/builtinXml.js';
import fs from 'node:fs';
import path from 'node:path';
import {readZip} from '../lib/zip.js';
import {isPackedXml,parsePackedXml,scanPackedLeaves} from '../lib/packedXml.js';
const dataDir=path.resolve('data/wotxml');
const fieldCounts=new Map(), soundVals=new Set(), effectsVals=new Set(), reloadVals=new Set(), autoreloadPaths=new Set();
for(const nation of ['ussr','germany','usa','uk','france','china','japan','czech','sweden','poland','italy']){
 const entries=readZip(fs.readFileSync(path.join(dataDir,nation+'.zip')));
 for(const e of entries){if(e.dir||!e.name.endsWith('.xml')||e.name.includes('/components/')) continue;if(!isPackedXml(e.data))continue;
  let leaves;try{leaves=scanPackedLeaves(parsePackedXml(e.data))}catch{continue}
  for(const l of leaves){const m=l.path.match(/^turrets\d*\/[^/]+\/guns\/[^/]+\/(.+)$/);if(!m)continue;const rel=m[1];fieldCounts.set(rel,(fieldCounts.get(rel)||0)+1);if(/sound/i.test(rel))soundVals.add(rel+'='+l.text);if(rel==='effects')effectsVals.add(l.text);if(rel==='reloadEffect')reloadVals.add(l.text);if(/autoreload/i.test(rel))autoreloadPaths.add(rel);}
 }
}
console.log('sound fields', [...soundVals].slice(0,100));
console.log('effects values', [...effectsVals].sort());
console.log('reload effects', [...reloadVals].sort());
console.log('autoreload paths', [...autoreloadPaths].sort());
console.log('clip fields', [...fieldCounts.entries()].filter(([k])=>/clip|autoreload|burst/i.test(k)).sort((a,b)=>a[0].localeCompare(b[0])));
