const BASE='https://tanks.gg';
const READER='https://r.jina.ai/http://tanks.gg';
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/150 Safari/537.36';

export async function fetchText(url, ms=16000){
  const c=new AbortController(); const t=setTimeout(()=>c.abort(),ms);
  try{
    const r=await fetch(url,{headers:{'user-agent':UA,'accept':'text/html,text/plain,application/json;q=0.9,*/*;q=0.8'},cache:'no-store',signal:c.signal});
    if(!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.text();
  } finally { clearTimeout(t); }
}

export function cleanText(input=''){
  return String(input)
    .replace(/<script[\s\S]*?<\/script>/gi,' ')
    .replace(/<style[\s\S]*?<\/style>/gi,' ')
    .replace(/<br\s*\/?>/gi,'\n')
    .replace(/<\/(?:p|div|li|h\d|tr|section|article)>/gi,'\n')
    .replace(/<[^>]+>/g,' ')
    .replace(/&nbsp;|&#160;/gi,' ')
    .replace(/&amp;/gi,'&').replace(/&#39;|&apos;/gi,"'").replace(/&quot;/gi,'"')
    .replace(/\r/g,'').replace(/[ \t]+/g,' ').replace(/\n\s+/g,'\n').trim();
}

function num(s){
  if(s==null)return null;
  const m=String(s).replace(/`/g,'').replace(/,/g,'').match(/-?\d+(?:\.\d+)?/);
  return m?Number(m[0]):null;
}
function esc(s){return s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}
function find(text,...labels){
  for(const label of labels){
    const e=esc(label);
    const patterns=[
      new RegExp(`${e}\\s*(?:\\([^)]*\\))?\\s*[:|]?\\s*[-–—]?\\s*([\\d,.]+)`,'i'),
      new RegExp(`${e}[^\\d-]{0,18}(-?[\\d,.]+)`,'i')
    ];
    for(const re of patterns){const m=text.match(re); if(m){const v=num(m[1]); if(Number.isFinite(v))return v;}}
  }
  return null;
}
function put(o,k,v,unit,group){if(Number.isFinite(v))o[k]={value:v,unit,group}}
function romanToNumber(r){return ({I:1,II:2,III:3,IV:4,V:5,VI:6,VII:7,VIII:8,IX:9,X:10,XI:11})[r]||0}
function normalizeNation(s=''){
  const v=s.trim(); const map={'American':'USA','British':'United Kingdom','Soviet':'USSR','French':'France','German':'Germany','Chinese':'China','Japanese':'Japan','Czechoslovakian':'Czechoslovakia','Swedish':'Sweden','Polish':'Poland','Italian':'Italy'};
  return map[v]||v;
}
function normalizeType(s=''){
  return s.replace(/^SPG$/i,'Artillery').trim();
}

function internalIdHints(raw=''){
  const out=new Set();
  const re=/(?:^|[^A-Za-z0-9])((?:GB|Ch|Cz|Pl|It|R|G|A|F|J|S)\d{1,4}_[A-Za-z0-9][A-Za-z0-9_.-]*)/g;
  let m;const text=String(raw||'');
  while((m=re.exec(text))){let id=m[1].replace(/\.(?:png|webp|jpg|jpeg|xml|dds)$/i,'').replace(/[.,;:]+$/,'');if(id)out.add(id);}
  return [...out];
}

export function parseProfile(raw,slug){
  const text=cleanText(raw); const stats={};
  put(stats,'DPM',find(text,'DPM'),'HP/min','Firepower');
  put(stats,'Damage',find(text,'Damage'),'HP','Firepower');
  put(stats,'Penetration',find(text,'Penetration (mm)','Penetration'),'mm','Firepower');
  put(stats,'Damage vs. modules',find(text,'Damage vs. modules'),'HP','Firepower');
  put(stats,'Reload time',find(text,'Reload time (sec)','Reload time'),'s','Firepower');
  put(stats,'Rate of fire',find(text,'Rate of fire (rnds/min)','Rate of fire'),'rnd/min','Firepower');
  put(stats,'Clip size',find(text,'Clip size'),'shells','Firepower');
  put(stats,'Clip damage',find(text,'Clip damage'),'HP','Firepower');
  put(stats,'Intra-clip reload',find(text,'Intra-clip reload','Intraclip'),'s','Firepower');
  put(stats,'Caliber',find(text,'Caliber (mm)','Caliber'),'mm','Firepower');
  put(stats,'Shell velocity',find(text,'Shell velocity (m/s)','Shell velocity'),'m/s','Firepower');
  put(stats,'Max range',find(text,'Max range (m)','Max range'),'m','Firepower');
  put(stats,'Ammo capacity',find(text,'Ammo capacity'),'shells','Firepower');
  put(stats,'Potential damage',find(text,'Potential damage'),'HP','Firepower');

  put(stats,'Aim time',find(text,'Aim time (sec)','Aim time'),'s','Gun handling');
  put(stats,'Dispersion',find(text,'Dispersion'),'m','Gun handling');
  put(stats,'Dispersion moving',find(text,'… moving (+)','moving (+)'),'','Gun handling');
  put(stats,'Dispersion tank traverse',find(text,'… tank traverse (+)','tank traverse (+)'),'','Gun handling');
  put(stats,'Dispersion turret traverse',find(text,'… turret traverse (+)','turret traverse (+)'),'','Gun handling');
  put(stats,'Dispersion after firing',find(text,'… after firing (+)','after firing (+)'),'','Gun handling');
  put(stats,'Gun elevation',find(text,'Gun elevation (°)','Gun elevation'),'°','Gun handling');
  put(stats,'Gun depression',find(text,'Gun depression (°)','Gun depression'),'°','Gun handling');
  put(stats,'Gun traverse',find(text,'Gun traverse (°/sec)','Gun traverse'),'°/s','Gun handling');

  put(stats,'Top speed',find(text,'Top speed (km/h)','Top speed'),'km/h','Mobility');
  put(stats,'Reverse speed',find(text,'Reverse speed (km/h)','Reverse speed'),'km/h','Mobility');
  put(stats,'Engine power',find(text,'Power (hp)','Engine power'),'hp','Mobility');
  put(stats,'Power / weight',find(text,'Power/weight (hp/t)','Power/weight'),'hp/t','Mobility');
  put(stats,'Tank traverse',find(text,'Tank traverse (°/sec)','Tank traverse'),'°/s','Mobility');
  put(stats,'Turret traverse',find(text,'Turret traverse (°/sec)','Turret traverse'),'°/s','Mobility');
  put(stats,'Terrain resistance hard',find(text,'Terrain resistance\n… hard','Terrain resistance hard'),'','Mobility');

  put(stats,'Health',find(text,'Health'),'HP','Armor & health');
  put(stats,'Track armor',find(text,'Track armor (mm)','Track armor'),'mm','Armor & health');
  put(stats,'Engine health',find(text,'Engine health'),'HP','Armor & health');
  put(stats,'Track health',find(text,'Track health'),'HP','Armor & health');
  put(stats,'Ammo rack health',find(text,'Ammo rack health'),'HP','Armor & health');
  put(stats,'Fuel tank health',find(text,'Fuel tank health'),'HP','Armor & health');

  put(stats,'View range',find(text,'View range (m)','View range'),'m','Miscellaneous');
  put(stats,'Radio range',find(text,'Radio range (m)','Radio range'),'m','Miscellaneous');
  put(stats,'Fire chance',find(text,'Fire chance'),'%','Miscellaneous');
  put(stats,'Total weight',find(text,'Total weight (kg)','Total weight'),'kg','Miscellaneous');
  put(stats,'Stationary camo',find(text,'Stationary camo (%)','Stationary camo'),'%','Miscellaneous');
  put(stats,'Moving camo',find(text,'Moving camo (%)','Moving camo'),'%','Miscellaneous');

  const hm=text.match(/Hull armor\s*\(mm\)\s*([\d,.]+)\s*\/\s*([\d,.]+)\s*\/\s*([\d,.]+)/i);
  if(hm){put(stats,'Hull armor front',num(hm[1]),'mm','Armor & health');put(stats,'Hull armor side',num(hm[2]),'mm','Armor & health');put(stats,'Hull armor rear',num(hm[3]),'mm','Armor & health');}
  const tm=text.match(/Turret armor\s*\(mm\)\s*([\d,.]+)\s*\/\s*([\d,.]+)\s*\/\s*([\d,.]+)/i);
  if(tm){put(stats,'Turret armor front',num(tm[1]),'mm','Armor & health');put(stats,'Turret armor side',num(tm[2]),'mm','Armor & health');put(stats,'Turret armor rear',num(tm[3]),'mm','Armor & health');}

  // Works both on rendered HTML text and the Jina/Markdown representation.
  const meta=text.match(/Tier\s+(XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\s+(?:(Premium|Reward|Collector'?s?)\s+)?([A-Za-zÀ-ž .-]+?)\s+(Heavy Tank|Medium Tank|Light Tank|Tank Destroyer|Artillery|SPG)\b/i);
  const heading=(text.match(/(?:^|\n)#\s*([^\n#]{2,80})/m)||[])[1]?.trim();
  const fallbackName=(text.match(/^([^\n]{2,80})\nTier\s+(?:XI|X|IX|VIII|VII|VI|V|IV|III|II|I)\b/m)||[])[1]?.replace(/^#+\s*/,'').trim();
  const name=heading||fallbackName||slug;
  const category=meta?.[2]||'Tech tree';
  return {
    name,slug,tier:romanToNumber(meta?.[1]),category,
    nation:normalizeNation(meta?.[3]||''),type:normalizeType(meta?.[4]||''),
    stats,source:`${BASE}/tank/${slug}`,xmlIdentityHints:internalIdHints(raw),
    verified:Object.keys(stats).length>=8,
    statCount:Object.keys(stats).length
  };
}

function normApiTank(t){
  const name=t.name||t.title||t.short_name||t.shortName||t.display_name||t.vehicle_name; if(!name)return null;
  const rawSlug=t.slug||t.tag||t.url_name||t.urlSlug||'';
  const slug=String(rawSlug||'').replace(/^\/tank\//,'').replace(/^\/+|\/+$/g,'');
  return {name:String(name),slug,tier:Number(t.tier??t.level??0),nation:String(t.nation||t.country||t.nation_name||''),type:String(t.type||t.class||t.type_name||''),category:String(t.category||t.role||''),xmlIdentityHints:internalIdHints(JSON.stringify(t))};
}
function slugifyName(name=''){
  return name.toLowerCase().normalize('NFKD').replace(/[ł]/g,'l').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'');
}
function canonicalLinks(raw){
  const out=[],seen=new Set();
  const patterns=[
    /\[([^\]]+)\]\((?:https?:\/\/)?tanks\.gg\/tank\/([^\s)?#]+)[^)]*\)/gi,
    /href=["']\/tank\/([^"'?#/]+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi
  ];
  for(let i=0;i<patterns.length;i++){
    let m; while((m=patterns[i].exec(raw))){
      const name=cleanText(i===0?m[1]:m[2]).replace(/^#+\s*/,'').trim();
      const slug=(i===0?m[2]:m[1]).trim().replace(/^\/+|\/+$/g,'');
      const key=`${name.toLowerCase()}|${slug}`;
      if(name&&slug&&!seen.has(key)){seen.add(key);out.push({name,slug});}
    }
  }
  return out;
}

async function fetchApiDirectory(){
  try{
    const raw=await fetchText(`${BASE}/api/list`,10000); const j=JSON.parse(raw);
    let arr=Array.isArray(j)?j:(j.tanks||j.vehicles||j.data||[]);
    if(!Array.isArray(arr)&&arr&&typeof arr==='object')arr=Object.values(arr);
    return Array.isArray(arr)?arr.map(normApiTank).filter(Boolean):[];
  }catch{return []}
}
async function fetchCanonicalDirectory(){
  for(const url of [`${READER}/list`,`${BASE}/list`]){
    try{const raw=await fetchText(url,18000);const found=canonicalLinks(raw);if(found.length>100)return found;}catch{}
  }
  return [];
}

export async function tankDirectory(){
  const [api,canonical]=await Promise.all([fetchApiDirectory(),fetchCanonicalDirectory()]);
  const byName=new Map();
  for(const x of api){byName.set(x.name.toLowerCase(),{...x,slug:x.slug||slugifyName(x.name)});}
  for(const c of canonical){
    const k=c.name.toLowerCase();
    if(byName.has(k))byName.set(k,{...byName.get(k),slug:c.slug,canonical:true});
    else byName.set(k,{name:c.name,slug:c.slug,tier:0,nation:'',type:'',category:'',canonical:true});
  }
  // tanks.gg can occasionally expose duplicate/variant directory rows with the same
  // display name. Normalize them before they reach the client. The legacy
  // Aufklärungspanzer V directory entry is intentionally excluded because its
  // duplicated metadata can poison the selector after clearing a search.
  const normalizeKey=(v='')=>String(v).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
  const blockedNames=new Set(['aufklarungspanzer v','aufklarungspanzer v']);
  const unique=new Map();
  for(const x of byName.values()){
    if(!x?.slug||!x?.name) continue;
    const nameKey=normalizeKey(x.name).replace(/ä/g,'a');
    if(blockedNames.has(nameKey)) continue;
    const key=`${nameKey}|${String(x.slug).trim().toLowerCase()}`;
    if(!unique.has(key)) unique.set(key,x);
  }
  const out=[...unique.values()];
  if(out.length<50) throw new Error('Could not build a reliable tanks.gg vehicle directory');
  return out.sort((a,b)=>(b.tier-a.tier)||a.name.localeCompare(b.name,'en'));
}

export async function tankProfile(slug){
  const cleanSlug=String(slug||'').replace(/^\/+|\/+$/g,'');
  const urls=[
    `${BASE}/tank/${cleanSlug}`,
    `${BASE}/tank/${cleanSlug}/stats`,
    `${READER}/tank/${cleanSlug}`,
    `${READER}/tank/${cleanSlug}/stats`
  ];
  let best=null,errors=[];
  for(const url of urls){
    try{
      const raw=await fetchText(url,url.startsWith(READER)?18000:12000);
      const parsed=parseProfile(raw,cleanSlug);
      if(!best||parsed.statCount>best.statCount)best={...parsed,readSource:url.startsWith(READER)?'tanks.gg reader':'tanks.gg direct'};
      if(parsed.verified&&parsed.statCount>=14)return {...parsed,readSource:url.startsWith(READER)?'tanks.gg reader':'tanks.gg direct'};
    }catch(e){errors.push(e.message)}
  }
  if(best?.verified)return best;
  throw new Error(`Exact tanks.gg profile unavailable${errors.length?` (${errors[0]})`:''}`);
}
