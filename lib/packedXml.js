const MAGIC=Buffer.from([0x45,0x4e,0xa1,0x62]);
const T={ELEMENT:0,STRING:1,INTEGER:2,VECTOR:3,BOOLEAN:4,COMPRESSED:5};

function readCString(buf,state){
  const start=state.pos; let end=start;
  while(end<buf.length&&buf[end]!==0)end++;
  if(end>=buf.length)throw new Error('Invalid packed XML dictionary.');
  state.pos=end+1;
  return buf.subarray(start,end).toString('utf8');
}
function descriptor(raw){return {type:raw>>>28,end:raw&0x0fffffff};}
function scalar(type,value){return {type,value,children:[]};}
function element(value={type:T.STRING,value:''},children=[]){return {type:T.ELEMENT,value,children};}

export function isPackedXml(input){
  const b=Buffer.isBuffer(input)?input:Buffer.from(input||[]);
  return b.length>=5&&b.subarray(0,4).equals(MAGIC);
}

export function parsePackedXml(input){
  const buf=Buffer.isBuffer(input)?input:Buffer.from(input);
  if(!isPackedXml(buf))throw new Error('Not a BigWorld packed XML file.');
  const state={pos:5}; const dict=[];
  while(true){const s=readCString(buf,state);if(!s)break;dict.push(s);}
  const readU8=()=>{if(state.pos+1>buf.length)throw new Error('Packed XML truncated.');return buf[state.pos++];};
  const readU16=()=>{if(state.pos+2>buf.length)throw new Error('Packed XML truncated.');const v=buf.readUInt16LE(state.pos);state.pos+=2;return v;};
  const readU32=()=>{if(state.pos+4>buf.length)throw new Error('Packed XML truncated.');const v=buf.readUInt32LE(state.pos);state.pos+=4;return v;};
  const take=n=>{if(n<0||state.pos+n>buf.length)throw new Error('Packed XML truncated.');const x=buf.subarray(state.pos,state.pos+n);state.pos+=n;return x;};

  function readValue(desc,startOffset){
    const len=desc.end-startOffset;
    if(len<0)throw new Error('Invalid packed XML data offsets.');
    switch(desc.type){
      case T.ELEMENT:return readElement();
      case T.STRING:return scalar(T.STRING,take(len).toString('utf8'));
      case T.INTEGER:{
        let v=0;
        if(len===1)v=take(1).readInt8(0);
        else if(len===2)v=take(2).readInt16LE(0);
        else if(len===4)v=take(4).readInt32LE(0);
        else if(len===8){const x=take(8).readBigInt64LE(0);v=Number(x);}
        else if(len!==0)throw new Error(`Unsupported packed XML integer size ${len}.`);
        return scalar(T.INTEGER,v);
      }
      case T.VECTOR:{
        if(len%4)throw new Error('Invalid packed XML vector length.');
        const vals=[];for(let i=0;i<len;i+=4)vals.push(take(4).readFloatLE(0));
        return scalar(T.VECTOR,vals);
      }
      case T.BOOLEAN:{
        if(len===0)return scalar(T.BOOLEAN,false);
        if(len===1)return scalar(T.BOOLEAN,readU8()===1);
        throw new Error('Invalid packed XML boolean length.');
      }
      case T.COMPRESSED:return scalar(T.COMPRESSED,Buffer.from(take(len)));
      default:throw new Error(`Unsupported packed XML data type ${desc.type}.`);
    }
  }
  function readElement(){
    const count=readU16(); const selfDesc=descriptor(readU32()); const childDesc=[];
    for(let i=0;i<count;i++){
      const nameIndex=readU16(); const desc=descriptor(readU32());
      if(nameIndex>=dict.length)throw new Error('Invalid packed XML dictionary index.');
      childDesc.push({name:dict[nameIndex],desc});
    }
    const own=readValue(selfDesc,0); let offset=selfDesc.end; const children=[];
    for(const c of childDesc){children.push({name:c.name,node:readValue(c.desc,offset)});offset=c.desc.end;}
    return element(own,children);
  }
  const root=readElement();
  if(state.pos!==buf.length){
    // Existing WoT packed XML normally consumes the whole file. Ignore only trailing zero padding.
    const trailing=buf.subarray(state.pos);if(trailing.some(x=>x!==0))throw new Error('Unexpected trailing packed XML data.');
  }
  return root;
}

function intBuffer(n){
  n=Math.trunc(Number(n));
  if(!Number.isSafeInteger(n))throw new Error('Packed XML integer is outside JavaScript safe range.');
  if(n===0)return Buffer.alloc(0);
  if(n>=-128&&n<=127){const b=Buffer.alloc(1);b.writeInt8(n);return b;}
  if(n>=-32768&&n<=32767){const b=Buffer.alloc(2);b.writeInt16LE(n);return b;}
  if(n>=-2147483648&&n<=2147483647){const b=Buffer.alloc(4);b.writeInt32LE(n);return b;}
  const b=Buffer.alloc(8);b.writeBigInt64LE(BigInt(n));return b;
}
function serializeScalar(node,dict){
  switch(node.type){
    case T.ELEMENT:return serializeElement(node,dict);
    case T.STRING:return Buffer.from(String(node.value??''),'utf8');
    case T.INTEGER:return intBuffer(node.value);
    case T.VECTOR:{const vals=Array.isArray(node.value)?node.value:[];const b=Buffer.alloc(vals.length*4);vals.forEach((v,i)=>b.writeFloatLE(Number(v),i*4));return b;}
    case T.BOOLEAN:return node.value?Buffer.from([1]):Buffer.alloc(0);
    case T.COMPRESSED:return Buffer.isBuffer(node.value)?node.value:Buffer.from(node.value||[]);
    default:throw new Error(`Unsupported packed XML node type ${node.type}.`);
  }
}
function serializeElement(node,dict){
  const own=serializeScalar(node.value||scalar(T.STRING,''),dict); const childBytes=[]; let offset=own.length;
  const header=Buffer.alloc(2+4+(node.children?.length||0)*6); let hp=0;
  header.writeUInt16LE(node.children?.length||0,hp);hp+=2;
  header.writeUInt32LE(((node.value?.type??T.STRING)<<28)|(offset&0x0fffffff),hp);hp+=4;
  for(const child of node.children||[]){
    const bytes=serializeScalar(child.node,dict); offset+=bytes.length;
    const idx=dict.get(child.name);if(idx==null)throw new Error(`Packed XML dictionary missing ${child.name}.`);
    header.writeUInt16LE(idx,hp);hp+=2; header.writeUInt32LE((child.node.type<<28)|(offset&0x0fffffff),hp);hp+=4;
    childBytes.push(bytes);
  }
  return Buffer.concat([header,own,...childBytes]);
}
function collectNames(node,map,next){
  if(node.type!==T.ELEMENT)return;
  for(const c of node.children||[]){
    if(!map.has(c.name)){map.set(c.name,next.value++);}
    collectNames(c.node,map,next);
  }
}
export function serializePackedXml(root){
  if(!root||root.type!==T.ELEMENT)throw new Error('Packed XML root must be an element.');
  // BigWorld packed XML dictionaries are lexicographically sorted. The game
  // relies on the canonical dictionary ordering; traversal-order dictionaries
  // can round-trip in our own parser while still being rejected/misread by WoT.
  const names=new Map(),next={value:0};collectNames(root,names,next);
  const sorted=[...names.keys()].sort();
  const dict=new Map(sorted.map((name,i)=>[name,i]));
  const dictParts=[];for(const name of sorted)dictParts.push(Buffer.from(name+'\0','utf8'));dictParts.push(Buffer.from([0]));
  const body=serializeElement(root,dict);
  return Buffer.concat([MAGIC,Buffer.from([0]),...dictParts,body]);
}

export function packedValueText(node){
  if(!node)return '';
  if(node.type===T.STRING)return String(node.value??'');
  if(node.type===T.INTEGER)return String(node.value??0);
  if(node.type===T.BOOLEAN)return node.value?'true':'false';
  if(node.type===T.VECTOR)return (node.value||[]).map(v=>Number(v).toString()).join(' ');
  if(node.type===T.COMPRESSED)return Buffer.from(node.value||[]).toString('base64');
  return '';
}
export function setPackedValueFromText(node,value){
  if(!node||node.type===T.ELEMENT)throw new Error('Cannot assign scalar text to packed XML element.');
  if(node.type===T.INTEGER){node.value=Math.round(Number(value));return;}
  if(node.type===T.BOOLEAN){node.value=String(value).toLowerCase()==='true'||Number(value)!==0;return;}
  if(node.type===T.VECTOR){
    const vals=String(value).trim().split(/\s+/).filter(Boolean).map(Number);if(vals.some(v=>!Number.isFinite(v)))throw new Error('Invalid packed XML vector value.');node.value=vals;return;
  }
  if(node.type===T.COMPRESSED){node.value=Buffer.from(String(value),'base64');return;}
  node.value=String(value);
}
export function scanPackedLeaves(root){
  const leaves=[],counts=new Map();
  function walk(node,path){
    if(node.type!==T.ELEMENT)return;
    for(const c of node.children||[]){
      const p=path?`${path}/${c.name}`:c.name;
      if(c.node.type===T.ELEMENT)walk(c.node,p);
      else{
        const occurrence=counts.get(p)||0;counts.set(p,occurrence+1);
        leaves.push({path:p,occurrence,tag:c.name,text:packedValueText(c.node),node:c.node});
      }
    }
  }
  walk(root,'');return leaves;
}
export function findPackedLeaf(root,path,occurrence=0){
  return scanPackedLeaves(root).find(x=>x.path===path&&x.occurrence===occurrence)||null;
}
export const PackedXmlTypes=T;

export function findPackedElement(root,path=''){
  const parts=String(path||'').split('/').filter(Boolean);let node=root;
  for(const part of parts){if(!node||node.type!==T.ELEMENT)return null;const c=(node.children||[]).find(x=>x.name===part&&x.node?.type===T.ELEMENT);if(!c)return null;node=c.node;}
  return node;
}
function newScalar(type,value){return {type,value,children:[]};}
function newElement(){return {type:T.ELEMENT,value:newScalar(T.STRING,''),children:[]};}
export function ensurePackedElement(root,path=''){
  const parts=String(path||'').split('/').filter(Boolean);let node=root;
  for(const part of parts){let c=(node.children||[]).find(x=>x.name===part&&x.node?.type===T.ELEMENT);if(!c){c={name:part,node:newElement()};node.children.push(c);}node=c.node;}
  return node;
}
// Create one element under an already-resolved parent while preserving the
// canonical neighbourhood used by the game's own vehicle XMLs. BigWorld DataSection
// lookups are name based, but keeping new structural nodes in the same place as
// native files removes a whole class of parser/schema-order edge cases.
export function ensurePackedChildElement(root,parentPath,name,{beforeNames=[],afterNames=[]}={}){
  const parent=ensurePackedElement(root,parentPath);let c=(parent.children||[]).find(x=>x.name===name&&x.node?.type===T.ELEMENT);if(c)return c.node;
  c={name,node:newElement()};
  let idx=-1;
  if(beforeNames.length)idx=parent.children.findIndex(x=>beforeNames.includes(x.name));
  if(idx<0&&afterNames.length){let last=-1;for(let i=0;i<parent.children.length;i++)if(afterNames.includes(parent.children[i].name))last=i;if(last>=0)idx=last+1;}
  if(idx<0)parent.children.push(c);else parent.children.splice(idx,0,c);return c.node;
}
export function setPackedPathText(root,path,value,{type='string',beforeNames=[],afterNames=[]}={}){
  const parts=String(path||'').split('/').filter(Boolean);if(!parts.length)throw new Error('Packed XML path is empty.');
  const name=parts.pop(),parent=ensurePackedElement(root,parts.join('/'));let c=(parent.children||[]).find(x=>x.name===name&&x.node?.type!==T.ELEMENT);
  const targetType=type==='integer'?T.INTEGER:type==='boolean'?T.BOOLEAN:type==='vector'?T.VECTOR:T.STRING;
  if(!c){let initial=targetType===T.INTEGER?0:targetType===T.BOOLEAN?false:targetType===T.VECTOR?[]:'';c={name,node:newScalar(targetType,initial)};let idx=-1;if(beforeNames.length)idx=parent.children.findIndex(x=>beforeNames.includes(x.name));if(idx<0&&afterNames.length){let last=-1;for(let i=0;i<parent.children.length;i++)if(afterNames.includes(parent.children[i].name))last=i;if(last>=0)idx=last+1;}if(idx<0)parent.children.push(c);else parent.children.splice(idx,0,c);}
  if(c.node.type!==targetType&&type){c.node=newScalar(targetType,targetType===T.INTEGER?0:targetType===T.BOOLEAN?false:targetType===T.VECTOR?[]:'');}
  setPackedValueFromText(c.node,value);return c.node;
}
export function removePackedPath(root,path){
  const parts=String(path||'').split('/').filter(Boolean);if(!parts.length)return false;const name=parts.pop(),parent=findPackedElement(root,parts.join('/'));if(!parent)return false;
  const idx=(parent.children||[]).findIndex(x=>x.name===name);if(idx<0)return false;parent.children.splice(idx,1);return true;
}
