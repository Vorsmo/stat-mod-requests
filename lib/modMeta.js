const PREFIX='@@VORSMO_META@@';
export function encodeModDetails(details,meta){
  if(meta&&typeof meta==='object') return PREFIX+JSON.stringify(meta);
  return details||null;
}
export function decodeModDetails(details){
  const s=String(details||'');
  if(!s.startsWith(PREFIX)) return {details:details||null,meta:null};
  try{return {details:null,meta:JSON.parse(s.slice(PREFIX.length))}}catch{return {details:details||null,meta:null}}
}
export function modMeta(mod){
  if(mod?.meta&&typeof mod.meta==='object') return mod.meta;
  return decodeModDetails(mod?.details).meta;
}
export function hydrateModification(mod){
  const x=decodeModDetails(mod?.details);
  return {...mod,details:x.details,meta:x.meta};
}
export function dbModification(mod,base={}){
  return {...base,details:encodeModDetails(mod?.details,mod?.meta)};
}
