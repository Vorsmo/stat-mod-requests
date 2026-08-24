import {isPackedXml,parsePackedXml,serializePackedXml,scanPackedLeaves,findPackedLeaf,findPackedElement,ensurePackedChildElement,setPackedValueFromText,setPackedPathText,removePackedPath} from './packedXml.js';
import {modMeta} from './modMeta.js';

const PACKED_PREFIX='@@VORSMO_PXML_BASE64@@';
const NATION_ALIASES={
  'USSR':['ussr','russian','russia'], 'Germany':['german','germany'], 'USA':['american','usa'],
  'United Kingdom':['british','uk','gb'], 'France':['french','france'], 'China':['chinese','china'],
  'Japan':['japanese','japan'], 'Czechoslovakia':['czech','czechoslovak'], 'Sweden':['swedish','sweden'],
  'Poland':['polish','poland'], 'Italy':['italian','italy']
};

const RULES={
  'health':{kind:'vehicleHealth'},
  'top speed':{kind:'vehicleTopSpeed'},
  'reverse speed':{kind:'vehicle',suffixes:['speedLimits/backward']},
  'ammo rack health':{kind:'vehicle',suffixes:['hull/ammoBayHealth/maxHealth']},
  'track health':{kind:'vehicleChassis',componentField:'maxHealth'},
  'tank traverse':{kind:'vehicleChassis',componentField:'rotationSpeed'},
  'terrain resistance hard':{kind:'vehicleChassis',componentField:'terrainResistance',vectorIndex:0},
  'dispersion moving':{kind:'vehicleChassis',componentField:'shotDispersionFactors/vehicleMovement'},
  'dispersion tank traverse':{kind:'vehicleChassis',componentField:'shotDispersionFactors/vehicleRotation'},
  'stationary camo':{kind:'vehicle',suffixes:['invisibility/still'],percentFraction:true},
  'moving camo':{kind:'vehicle',suffixes:['invisibility/moving'],percentFraction:true},
  'engine power':{kind:'engine',componentField:'power'},
  'engine health':{kind:'engine',componentField:'maxHealth'},
  'fire chance':{kind:'engine',componentField:'fireStartingChance',percentFraction:true},
  'fuel tank health':{kind:'fuelTank',componentField:'maxHealth'},
  'radio range':{kind:'radio',componentField:'distance'},
  'reload time':{kind:'vehicleGun',componentField:'reloadTime'},
  'aim time':{kind:'vehicleGun',componentField:'aimingTime'},
  'dispersion':{kind:'vehicleGun',componentField:'shotDispersionRadius'},
  'dispersion turret traverse':{kind:'vehicleGun',componentField:'shotDispersionFactors/turretRotation'},
  'dispersion after firing':{kind:'vehicleGun',componentField:'shotDispersionFactors/afterShot'},
  'gun traverse':{kind:'vehicleGun',componentField:'rotationSpeed'},
  'ammo capacity':{kind:'vehicleGun',componentField:'maxAmmo'},
  'clip size':{kind:'vehicleGun',componentField:'clip/count'},
  'intra clip reload':{kind:'vehicleGun',componentField:'clip/rate',inverseRate:true},
  'penetration':{kind:'gunShot',componentField:'piercingPower',vectorIndex:0,scaleVector:true},
  'shell velocity':{kind:'gunShot',componentField:'speed'},
  'max range':{kind:'gunShot',componentField:'maxDistance'},
  'damage':{kind:'linkedShell',componentField:'damage/armor',allMatchingLinkedShells:true},
  'damage vs modules':{kind:'linkedShell',componentField:'damage/devices',allMatchingLinkedShells:true},
  'gun elevation':{kind:'vehicleGun',componentField:'pitchLimits/minPitch',pitchMode:'elevation'},
  'gun depression':{kind:'vehicleGun',componentField:'pitchLimits/maxPitch',pitchMode:'depression'},
  'turret traverse':{kind:'vehicleTurret',componentField:'rotationSpeed'},
  'view range':{kind:'vehicleTurret',componentField:'circularVisionRadius'},
};

function n(s=''){return String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function compact(s=''){return n(s).replace(/\s+/g,'')}
function numericText(s=''){
  const parts=String(s).trim().split(/\s+/).filter(Boolean).map(Number);
  return parts.length&&parts.every(Number.isFinite)?parts:null;
}
function approx(a,b,tol=.012){return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(0.002,Math.abs(b)*tol)}
function effectiveValue(m){const c=Number(m.current_value),r=Number(m.requested_value);return m.operation==='multiply'?c*r:r}
function firstNumber(x){const a=numericText(x);return a?.[0]}
function pathBase(path=''){return path.replace(/\\/g,'/').replace(/^\.\//,'')}
function numericPackedType(value){const x=Number(value);return Number.isInteger(x)?'integer':'string'}
function pathAffected(path,changes){
  return changes.some(c=>{
    if(c._kind==='edit')return path===c.leafPath;
    if(c.action==='set')return path===c.leafPath;
    if(c.action==='remove')return path===c.leafPath||path.startsWith(c.leafPath+'/');
    return false;
  });
}
function packedSemanticSnapshot(root,changes=[]){
  return scanPackedLeaves(root).filter(l=>!pathAffected(l.path,changes)).map(l=>`${l.path}\u0000${l.node.type}\u0000${l.text}`).sort();
}
function assertSameArray(a,b,label){
  if(a.length!==b.length)throw new Error(`${label}: unrelated XML structure changed (${a.length} → ${b.length} leaves).`);
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])throw new Error(`${label}: unrelated XML data changed near ${a[i]?.split('\u0000')[0]||b[i]?.split('\u0000')[0]||'unknown node'}.`);
}

export function encodePackedSource(buffer){return PACKED_PREFIX+Buffer.from(buffer).toString('base64')}
export function sourceIsPacked(source){return String(source?.content||'').startsWith(PACKED_PREFIX)}
export function decodePackedSource(source){return Buffer.from(String(source.content).slice(PACKED_PREFIX.length),'base64')}
function parsedPacked(source){if(!source._packedTree)source._packedTree=parsePackedXml(decodePackedSource(source));return source._packedTree}

export function scanXmlLeaves(xml){
  const leaves=[]; const stack=[]; const pathCounts=new Map(); const re=/<\/?([A-Za-z_][\w:.-]*)(?:\s[^>]*)?>|<!--(?:.|\n|\r)*?-->|<\?(?:.|\n|\r)*?\?>/g;
  let last=0,match;
  while((match=re.exec(xml))){
    const text=xml.slice(last,match.index);
    if(stack.length&&text.trim()&&!/[<>]/.test(text)){
      const current=stack[stack.length-1];
      const path=stack.map(x=>x.name).join('/'); const occurrence=pathCounts.get(path)||0; pathCounts.set(path,occurrence+1);
      leaves.push({path,occurrence,tag:current.name,start:last,end:match.index,text:text.trim(),raw:text});
    }
    const token=match[0];
    if(token.startsWith('</')) stack.pop();
    else if(!token.startsWith('<!--')&&!token.startsWith('<?')&&!token.endsWith('/>')) stack.push({name:match[1]});
    last=re.lastIndex;
  }
  return leaves;
}
function sourceLeaves(source){return sourceIsPacked(source)?scanPackedLeaves(parsedPacked(source)):scanXmlLeaves(source.content||'')}

function pathKind(path=''){
  // Component files have canonical locations. Never infer a component type from
  // words in a vehicle filename: e.g. GB26_Birch_Gun.xml is a VEHICLE, not the
  // nation's components/guns.xml. The old fuzzy detector made XML Forge depend
  // on source ordering when multiple requests were compiled together.
  const p=pathBase(path).toLowerCase();
  if(/(?:^|\/)components\/guns\.xml$/.test(p))return 'gun';
  if(/(?:^|\/)components\/shells\.xml$/.test(p))return 'shell';
  if(/(?:^|\/)components\/engines\.xml$/.test(p))return 'engine';
  if(/(?:^|\/)components\/turrets\.xml$/.test(p))return 'turret';
  if(/(?:^|\/)components\/radios\.xml$/.test(p))return 'radio';
  if(/(?:^|\/)components\/fueltanks\.xml$/.test(p))return 'fuelTank';
  if(/(?:^|\/)components\/chassis\.xml$/.test(p))return 'chassis';
  return 'vehicle';
}
function nationAliasList(nation){
  if(!nation)return [];
  const q=n(nation);
  for(const [key,aliases] of Object.entries(NATION_ALIASES)){
    const all=[key,...aliases];if(all.some(x=>n(x)===q))return all;
  }
  return [nation];
}
function nationFits(path,nation){
  const aliases=nationAliasList(nation); const p=n(path);
  return !nation||aliases.some(a=>p.includes(n(a)));
}
function tankTokens(req){
  const raw=[req.tank_name,req.tank_slug].filter(Boolean).join(' ');
  return [...new Set(n(raw).split(/\s+/).filter(x=>x.length>=3&&!['tank','heavy','medium','light'].includes(x)))];
}
function vehicleFileScore(path,req){
  const p=compact(path), tokens=tankTokens(req); let s=0;
  for(const t of tokens){if(p.includes(compact(t)))s+=t.length>=5?5:2}
  if(nationFits(path,req.tank_nation))s+=2;
  if(pathKind(path)==='vehicle')s+=2;
  return s;
}
function candidateFiles(sources,rule,req){
  let arr=sources.filter(x=>nationFits(x.path,req.tank_nation));
  if(rule.kind==='vehicle'){
    if(req.xmlVehiclePath){const exact=arr.find(x=>pathBase(x.path)===pathBase(req.xmlVehiclePath));return exact?[exact]:[];}
    arr=arr.map(x=>({x,score:vehicleFileScore(x.path,req)})).filter(y=>y.score>=5).sort((a,b)=>b.score-a.score).map(y=>y.x);
    const best=arr.length?vehicleFileScore(arr[0].path,req):0;
    return arr.filter(x=>vehicleFileScore(x.path,req)===best);
  }
  const targetKind=rule.kind==='gunShot'?'gun':rule.kind==='linkedShell'?'shell':rule.kind;
  const typed=arr.filter(x=>pathKind(x.path)===targetKind);
  return typed.length?typed:arr;
}
function suffixMatch(path,suffix){return path===suffix||path.endsWith('/'+suffix)}
function leafCandidates(file,rule,current){
  const leaves=sourceLeaves(file); let out=[];
  if(rule.suffixes?.length)out=leaves.filter(l=>rule.suffixes.some(s=>suffixMatch(l.path,s)));
  if(!out.length&&rule.tags?.length)out=leaves.filter(l=>rule.tags.some(t=>n(l.tag)===n(t)));
  if(rule.vectorIndex!=null)out=out.filter(l=>numericText(l.text)?.length>rule.vectorIndex);
  const byCurrent=out.filter(l=>{
    const vals=numericText(l.text); if(!vals)return false;
    const v=rule.vectorIndex!=null?vals[rule.vectorIndex]:vals[0];
    const expected=rule.percentFraction?Number(current)/100:Number(current);
    return approx(v,expected);
  });
  return byCurrent.length?byCurrent:out;
}
export function applyLeafPatch(xml,leaf,newText){
  const before=xml.slice(0,leaf.start), after=xml.slice(leaf.end);
  const leading=leaf.raw.match(/^\s*/)?.[0]||'', trailing=leaf.raw.match(/\s*$/)?.[0]||'';
  return before+leading+String(newText)+trailing+after;
}
function requestedText(leaf,mod,rule){
  let newValue=effectiveValue(mod);
  if(rule.percentFraction)newValue=newValue/100;
  if(rule.inverseRate){
    if(!Number.isFinite(newValue)||newValue<=0)throw new Error(`Invalid intra-clip reload value: ${newValue}`);
    newValue=60/newValue;
  }
  if(rule.pitchMode){
    const vals=String(leaf.text).trim().split(/\s+/); const nums=vals.map(Number);
    if(nums.length>=2&&nums.every(Number.isFinite)){
      const signed=rule.pitchMode==='elevation'?-Math.abs(newValue):Math.abs(newValue);
      for(let i=1;i<vals.length;i+=2)vals[i]=String(signed);
      return vals.join(' ');
    }
    return String(rule.pitchMode==='elevation'?-Math.abs(newValue):Math.abs(newValue));
  }
  if(rule.vectorIndex!=null){
    const vals=String(leaf.text).trim().split(/\s+/); const nums=vals.map(Number); const idx=rule.vectorIndex;
    if(rule.scaleVector&&Number.isFinite(nums[idx])&&nums[idx]!==0){const ratio=newValue/nums[idx];return nums.map(v=>String(Math.round(v*ratio*1000000)/1000000)).join(' ')}
    vals[idx]=String(newValue);return vals.join(' ');
  }
  return String(newValue);
}
function profileValue(req,...names){
  const stats=req.xmlProfile?.stats||req.profile?.stats||{};
  for(const name of names){
    const direct=stats[name]; if(Number.isFinite(Number(direct?.value)))return Number(direct.value);
    const key=Object.keys(stats).find(k=>n(k)===n(name));if(key&&Number.isFinite(Number(stats[key]?.value)))return Number(stats[key].value);
  }
  for(const mod of req.modifications||[]){if(names.some(name=>n(mod.stat_key)===n(name))&&Number.isFinite(Number(mod.current_value)))return Number(mod.current_value)}
  return null;
}
function componentEntries(file,rootPrefix='shared'){
  const leaves=sourceLeaves(file); const groups=new Map();
  for(const leaf of leaves){
    const parts=leaf.path.split('/'); let entry,rel;
    if(rootPrefix){if(parts[0]!==rootPrefix||parts.length<3)continue;entry=parts[1];rel=parts.slice(2).join('/');}
    else{if(parts.length<2)continue;entry=parts[0];rel=parts.slice(1).join('/');}
    if(!groups.has(entry))groups.set(entry,{name:entry,fields:new Map(),leaves:[]});
    const g=groups.get(entry);g.leaves.push(leaf);if(!g.fields.has(rel))g.fields.set(rel,leaf);
  }
  return [...groups.values()];
}
function gunShotList(entry){
  const shots=new Map(),order=[];
  for(const leaf of entry?.leaves||[]){
    const m=leaf.path.match(/\/shots\/([^/]+)\/(.+)$/);if(!m)continue;
    if(!shots.has(m[1])){shots.set(m[1],{name:m[1],fields:new Map(),order:order.length});order.push(m[1]);}
    shots.get(m[1]).fields.set(m[2],leaf);
  }
  return order.map(x=>shots.get(x));
}
function primaryShot(entry){
  const shots=gunShotList(entry);if(!shots.length)return null;
  return [...shots].sort((a,b)=>(Number(firstNumber(b.fields.get('defaultPortion')?.text))||0)-(Number(firstNumber(a.fields.get('defaultPortion')?.text))||0)||a.order-b.order)[0];
}
function scoreMatch(actual,expected,weight=4,tol=.012){
  if(!Number.isFinite(Number(expected))||!Number.isFinite(Number(actual)))return 0;
  return approx(Number(actual),Number(expected),tol)?weight:-Math.min(weight,2);
}
function gunVariantPenalty(entry){
  const name=String(entry?.name||'').toLowerCase();
  // WoT component packs contain many mode/event/training clones of regular guns.
  // These variants can share identical statistics with the production gun, so
  // penalize only explicit mode markers rather than arbitrary numeric suffixes.
  const strong=[
    /(?:^|[_-])7x7(?:$|[_-])/i,
    /(?:^|[_-])storymode(?:$|[_-])/i,
    /(?:^|[_-])maps?training(?:$|[_-])/i,
    /(?:^|[_-])newonboarding(?:$|[_-])/i,
    /(?:^|[_-])training(?:$|[_-])/i,
    /(?:^|[_-])bot(?:$|[_-])/i,
    /(?:^|[_-])igr(?:$|[_-])/i,
    /(?:^|[_-])cfe(?:$|[_-])/i,
    /(?:^|[_-])comp7(?:$|[_-])/i,
    /(?:^|[_-])frontline(?:$|[_-])/i,
    /(?:^|[_-])fl(?:$|[_-])/i,
    /(?:^|[_-])sh(?:$|[_-])/i,
    /(?:^|[_-])tm(?:$|[_-])/i,
  ];
  let penalty=0;
  for(const re of strong)if(re.test(name))penalty+=28;
  return penalty;
}
function scoreGun(entry,req){
  let score=0,matched=0;
  const checks=[
    ['reloadTime',profileValue(req,'Reload time'),6,.008],
    ['aimingTime',profileValue(req,'Aim time'),4,.015],
    ['shotDispersionRadius',profileValue(req,'Dispersion'),5,.015],
    ['shotDispersionFactors/turretRotation',profileValue(req,'Dispersion turret traverse'),3,.02],
    ['shotDispersionFactors/afterShot',profileValue(req,'Dispersion after firing'),3,.02],
    ['rotationSpeed',profileValue(req,'Gun traverse'),3,.02],
    ['maxAmmo',profileValue(req,'Ammo capacity'),4,.001],
    ['clip/count',profileValue(req,'Clip size'),4,.001]
  ];
  for(const [field,expected,w,tol] of checks){const leaf=entry.fields.get(field);if(leaf&&Number.isFinite(expected)){const s=scoreMatch(firstNumber(leaf.text),expected,w,tol);score+=s;if(s>0)matched++;}}
  const intra=profileValue(req,'Intra-clip reload');
  const clipRate=firstNumber(entry.fields.get('clip/rate')?.text);
  if(Number.isFinite(intra)&&Number.isFinite(clipRate)&&clipRate>0){const s=scoreMatch(60/clipRate,intra,5,.012);score+=s;if(s>0)matched++;}
  const shot=primaryShot(entry);
  if(shot){
    const speed=firstNumber(shot.fields.get('speed')?.text);const pen=firstNumber(shot.fields.get('piercingPower')?.text);const range=firstNumber(shot.fields.get('maxDistance')?.text);
    const s1=scoreMatch(speed,profileValue(req,'Shell velocity'),5,.01);const s2=scoreMatch(pen,profileValue(req,'Penetration'),6,.01);const s3=scoreMatch(range,profileValue(req,'Max range'),3,.01);score+=s1+s2+s3;if(s1>0)matched++;if(s2>0)matched++;if(s3>0)matched++;
  }
  const hay=n([entry.name,...entry.leaves.map(x=>x.path)].join(' '));
  const reqTokens=tankTokens(req);
  for(const token of reqTokens){if(hay.includes(token)){score+=token.length>=5?9:4;matched++;}}
  // Prefer a normal production entry when an event/mode clone has the same stats.
  score-=gunVariantPenalty(entry);
  // A shot name containing the tank token is a useful secondary signal, but it
  // must not outweigh a bad event-variant marker.
  if(shot){
    const shotHay=n(shot.name);
    for(const token of reqTokens)if(shotHay.includes(token))score+=token.length>=5?4:2;
  }
  return {score,matched,shot};
}
function exactVehicleSource(req,sources){
  if(req.xmlVehiclePath){const f=sources.find(x=>pathBase(x.path)===pathBase(req.xmlVehiclePath));if(f)return f;}
  const c=candidateFiles(sources,{kind:'vehicle'},req);return c.length===1?c[0]:null;
}
function vehicleContext(file){
  if(file._vehicleContext)return file._vehicleContext;
  const ctx={chassis:new Map(),turrets:new Map(),guns:[],engines:[],fuelTanks:[],radios:[]};
  const group=(map,name)=>{if(!map.has(name))map.set(name,{name,fields:new Map(),leaves:[]});return map.get(name)};
  for(const leaf of sourceLeaves(file)){
    let m=leaf.path.match(/^chassis\/([^/]+)\/(.+)$/);if(m){const g=group(ctx.chassis,m[1]);g.fields.set(m[2],leaf);g.leaves.push(leaf);continue;}
    m=leaf.path.match(/^(turrets\d*)\/([^/]+)\/guns\/([^/]+)\/(.+)$/);if(m){let g=ctx.guns.find(x=>x.turretRoot===m[1]&&x.turretName===m[2]&&x.name===m[3]);if(!g){g={name:m[3],turretRoot:m[1],turretName:m[2],fields:new Map(),leaves:[]};ctx.guns.push(g);}g.fields.set(m[4],leaf);g.leaves.push(leaf);continue;}
    m=leaf.path.match(/^(turrets\d*)\/([^/]+)\/(.+)$/);if(m){const key=`${m[1]}/${m[2]}`;const g=group(ctx.turrets,key);g.turretRoot=m[1];g.turretName=m[2];g.fields.set(m[3],leaf);g.leaves.push(leaf);continue;}
    m=leaf.path.match(/^engines\/([^/]+)$/);if(m){ctx.engines.push(m[1]);continue;}
    m=leaf.path.match(/^fuelTanks\/([^/]+)$/);if(m){ctx.fuelTanks.push(m[1]);continue;}
    m=leaf.path.match(/^radios\/([^/]+)$/);if(m){ctx.radios.push(m[1]);continue;}
  }
  file._vehicleContext=ctx;return ctx;
}
function pitchPublic(text,mode){const vals=numericText(text)||[];if(!vals.length)return null;const angles=vals.length>=2?vals.filter((_,i)=>i%2===1):vals;if(!angles.length)return null;return mode==='elevation'?Math.max(...angles.map(v=>Math.abs(Math.min(0,v)))):Math.max(...angles.map(v=>Math.max(0,v)));}
function gunComponentFile(req,sources){return sources.find(x=>nationFits(x.path,req.tank_nation)&&pathKind(x.path)==='gun')||null}
function shellComponentFile(req,sources){return sources.find(x=>nationFits(x.path,req.tank_nation)&&pathKind(x.path)==='shell')||null}
function gunEffectPresets(gunFile){
  if(!gunFile)return [];
  return [...new Set(componentEntries(gunFile,'shared').map(x=>String(x.fields.get('effects')?.text||'').trim()).filter(Boolean))].sort();
}
function scoreVehicleGun(g,req,sharedEntry){
  let score=0,matched=0;
  const checks=[
    ['reloadTime',profileValue(req,'Reload time'),9,.012],['aimingTime',profileValue(req,'Aim time'),6,.02],['shotDispersionRadius',profileValue(req,'Dispersion'),7,.02],
    ['shotDispersionFactors/turretRotation',profileValue(req,'Dispersion turret traverse'),4,.025],['shotDispersionFactors/afterShot',profileValue(req,'Dispersion after firing'),3,.03],
    ['rotationSpeed',profileValue(req,'Gun traverse'),3,.03],['maxAmmo',profileValue(req,'Ammo capacity'),5,.003],['clip/count',profileValue(req,'Clip size'),6,.003]
  ];
  for(const [field,expected,w,tol] of checks){const leaf=g.fields.get(field);if(leaf&&Number.isFinite(expected)){const sc=scoreMatch(firstNumber(leaf.text),expected,w,tol);score+=sc;if(sc>0)matched++;}}
  const intra=profileValue(req,'Intra-clip reload'),rate=firstNumber(g.fields.get('clip/rate')?.text);if(Number.isFinite(intra)&&rate>0){const sc=scoreMatch(60/rate,intra,6,.018);score+=sc;if(sc>0)matched++;}
  const elev=profileValue(req,'Gun elevation'),dep=profileValue(req,'Gun depression');
  if(Number.isFinite(elev)&&g.fields.get('pitchLimits/minPitch')){const sc=scoreMatch(pitchPublic(g.fields.get('pitchLimits/minPitch').text,'elevation'),elev,4,.03);score+=sc;if(sc>0)matched++;}
  if(Number.isFinite(dep)&&g.fields.get('pitchLimits/maxPitch')){const sc=scoreMatch(pitchPublic(g.fields.get('pitchLimits/maxPitch').text,'depression'),dep,4,.03);score+=sc;if(sc>0)matched++;}
  const shot=sharedEntry?primaryShot(sharedEntry):null;
  if(shot){for(const [field,expected,w,tol] of [['speed',profileValue(req,'Shell velocity'),6,.012],['piercingPower',profileValue(req,'Penetration'),7,.012],['maxDistance',profileValue(req,'Max range'),3,.02]]){const leaf=shot.fields.get(field);if(leaf&&Number.isFinite(expected)){const sc=scoreMatch(firstNumber(leaf.text),expected,w,tol);score+=sc;if(sc>0)matched++;}}}
  const cal=profileValue(req,'Caliber');if(Number.isFinite(cal)){const nums=(g.name.match(/\d+(?:\.\d+)?/g)||[]).map(Number);if(nums.some(x=>Math.abs(x-cal)<=1)){score+=5;matched++;}}
  score-=gunVariantPenalty(g);return {score,matched,shot};
}
function structuralGunFallback(ctx,ranked){
  // Some Tanks.gg pages expose too few (or temporarily different) stats to identify
  // the active gun numerically. Never hide the advanced editor in that case.
  // WoT vehicle XMLs are ordered by progression: later turrets are upgraded turrets,
  // while the shared gun component carries an explicit gun level/price. Prefer the
  // latest turret, then the highest gun level, then price, with XML order as a final
  // deterministic tie-breaker. This makes stock/top multi-gun tanks such as 40TP
  // resolve without relying on fragile scraped stat labels.
  const turretOrder=new Map([...ctx.turrets.values()].map((g,i)=>[`${g.turretRoot}/${g.turretName}`,i]));
  return ranked.map((x,i)=>({
    ...x,
    _turretOrder:turretOrder.get(`${x.gunGroup.turretRoot}/${x.gunGroup.turretName}`)??-1,
    _gunLevel:firstNumber(x.entry?.fields.get('level')?.text)??-1,
    _gunPrice:firstNumber(x.entry?.fields.get('price')?.text)??-1,
    _xmlOrder:ctx.guns.indexOf(x.gunGroup),
    _hasShared:x.entry?1:0,
  })).sort((a,b)=>
    b._turretOrder-a._turretOrder ||
    b._hasShared-a._hasShared ||
    gunVariantPenalty(a.entry)-gunVariantPenalty(b.entry) ||
    b._gunLevel-a._gunLevel ||
    b._gunPrice-a._gunPrice ||
    b._xmlOrder-a._xmlOrder
  )[0]||null;
}
function resolveVehicleGun(req,sources){
  const vehicle=exactVehicleSource(req,sources);if(!vehicle)return {error:'Exact vehicle XML was not resolved.'};const ctx=vehicleContext(vehicle);if(!ctx.guns.length)return {error:'The resolved vehicle XML contains no gun definitions.'};
  const gunFile=gunComponentFile(req,sources);const sharedByName=new Map(gunFile?componentEntries(gunFile,'shared').map(x=>[x.name,x]):[]);
  const ranked=ctx.guns.map(g=>{const entry=sharedByName.get(g.name)||null;return {vehicleFile:vehicle,gunGroup:g,gunFile,entry,name:g.name,...scoreVehicleGun(g,req,entry)};}).sort((a,b)=>b.score-a.score||b.matched-a.matched);
  if(ranked.length===1)return {...ranked[0],resolvedBy:`vehicle ${req.xmlVehicleId||req.tank_name} → ${ranked[0].gunGroup.turretName} → ${ranked[0].name}`};
  const top=ranked[0],second=ranked[1];
  if(top&&top.score>0&&top.matched>0&&!(second&&second.score===top.score&&second.matched===top.matched))return {...top,resolvedBy:`vehicle ${req.xmlVehicleId||req.tank_name} → ${top.gunGroup.turretName} → ${top.name}`};
  const fallback=structuralGunFallback(ctx,ranked);
  if(!fallback)return {error:'The resolved vehicle XML contains no usable gun configuration.'};
  return {...fallback,resolvedBy:`vehicle ${req.xmlVehicleId||req.tank_name} → deterministic top configuration → ${fallback.gunGroup.turretName} → ${fallback.name}`};
}
function scoreChassis(g,req){let score=0,matched=0;for(const [field,name,w,tol,idx] of [['rotationSpeed','Tank traverse',7,.02,0],['maxHealth','Track health',5,.02,0],['terrainResistance','Terrain resistance hard',5,.025,0],['shotDispersionFactors/vehicleMovement','Dispersion moving',4,.03,0],['shotDispersionFactors/vehicleRotation','Dispersion tank traverse',4,.03,0]]){const leaf=g.fields.get(field),exp=profileValue(req,name);if(!leaf||!Number.isFinite(exp))continue;const vals=numericText(leaf.text);const act=vals?.[idx];const sc=scoreMatch(act,exp,w,tol);score+=sc;if(sc>0)matched++;}return {score,matched};}
function resolveVehicleChassis(req,sources,field){const vehicle=exactVehicleSource(req,sources);if(!vehicle)return {error:'Exact vehicle XML was not resolved.'};const groups=[...vehicleContext(vehicle).chassis.values()].map(g=>({g,...scoreChassis(g,req)})).sort((a,b)=>b.score-a.score);if(!groups.length)return {error:'No chassis definition in vehicle XML.'};const top=groups[0],second=groups[1];if(groups.length>1&&second&&top.score===second.score&&top.matched===second.matched)return {error:'Active chassis mapping is ambiguous.',matches:groups.slice(0,6).map(x=>`${x.g.name} [score ${x.score}]`)};const leaf=top.g.fields.get(field);if(!leaf)return {error:`Resolved chassis ${top.g.name} does not contain ${field}.`};return {targets:[{file:vehicle,leaf}],resolvedBy:`vehicle ${req.xmlVehicleId||req.tank_name} → chassis ${top.g.name}`};}
function scoreTurret(g,req){let score=0,matched=0;for(const [field,name,w,tol] of [['rotationSpeed','Turret traverse',7,.02],['circularVisionRadius','View range',6,.01]]){const leaf=g.fields.get(field),exp=profileValue(req,name);if(!leaf||!Number.isFinite(exp))continue;const sc=scoreMatch(firstNumber(leaf.text),exp,w,tol);score+=sc;if(sc>0)matched++;}return {score,matched};}
function resolveVehicleTurret(req,sources,field){const vehicle=exactVehicleSource(req,sources);if(!vehicle)return {error:'Exact vehicle XML was not resolved.'};const ctx=vehicleContext(vehicle);const gun=resolveVehicleGun(req,sources);let groups=[...ctx.turrets.values()];if(!gun.error){const exact=groups.find(g=>g.turretRoot===gun.gunGroup.turretRoot&&g.turretName===gun.gunGroup.turretName);if(exact)groups=[exact];}const ranked=groups.map(g=>({g,...scoreTurret(g,req)})).sort((a,b)=>b.score-a.score);if(!ranked.length)return {error:'No turret definition in vehicle XML.'};const top=ranked[0],second=ranked[1];if(ranked.length>1&&second&&top.score===second.score&&top.matched===second.matched)return {error:'Active turret mapping is ambiguous.',matches:ranked.slice(0,6).map(x=>`${x.g.turretName} [score ${x.score}]`)};const leaf=top.g.fields.get(field);if(!leaf)return {error:`Resolved turret ${top.g.turretName} does not contain ${field}.`};return {targets:[{file:vehicle,leaf}],resolvedBy:`vehicle ${req.xmlVehicleId||req.tank_name} → turret ${top.g.turretName}`};}
function shellEntries(file){return componentEntries(file,'')}
function componentExpected(req,kind,field){
  if(kind==='engine'){
    if(field==='power')return profileValue(req,'Engine power');
    if(field==='maxHealth')return profileValue(req,'Engine health');
    if(field==='fireStartingChance'){const v=profileValue(req,'Fire chance');return Number.isFinite(v)?v/100:null;}
  }
  if(kind==='fuelTank'&&field==='maxHealth')return profileValue(req,'Fuel tank health');
  if(kind==='radio'&&field==='distance')return profileValue(req,'Radio range');
  return null;
}
function scoreSharedComponent(entry,req,kind){
  let score=0,matched=0;const fields=kind==='engine'?['power','maxHealth','fireStartingChance']:kind==='fuelTank'?['maxHealth']:kind==='radio'?['distance']:[];
  for(const field of fields){const expected=componentExpected(req,kind,field),leaf=entry.fields.get(field);if(!leaf||!Number.isFinite(expected))continue;const w=(field==='power'||field==='distance')?8:5;const sc=scoreMatch(firstNumber(leaf.text),expected,w,field==='fireStartingChance'?.025:.015);score+=sc;if(sc>0)matched++;}
  score-=gunVariantPenalty(entry);return {score,matched};
}
function componentAllowedNames(req,sources,kind){const vehicle=exactVehicleSource(req,sources);if(!vehicle)return [];const ctx=vehicleContext(vehicle);return kind==='engine'?ctx.engines:kind==='fuelTank'?ctx.fuelTanks:kind==='radio'?ctx.radios:[];}
function resolveSharedComponent(req,sources,kind,field){
  const files=sources.filter(x=>nationFits(x.path,req.tank_nation)&&pathKind(x.path)===kind);if(files.length!==1)return {error:files.length?`Ambiguous ${kind} component file (${files.length} files).`:`Nation ${kind} component XML is missing.`};const file=files[0],allowed=componentAllowedNames(req,sources,kind);if(!allowed.length)return {error:`Resolved vehicle XML does not reference a ${kind}.`};const byName=new Map(componentEntries(file,'shared').map(e=>[e.name,e]));let ranked=allowed.map(name=>byName.get(name)).filter(Boolean).map(entry=>({entry,...scoreSharedComponent(entry,req,kind)})).sort((a,b)=>b.score-a.score);
  if(!ranked.length)return {error:`None of the vehicle's ${kind} references exist in the nation component file.`,matches:allowed};let top=ranked[0],same=ranked.filter(x=>x.score===top.score&&x.matched===top.matched);if(ranked.length>1&&same.length>1){if(top.score<=0)return {error:`Active ${kind} mapping is ambiguous.`,matches:same.slice(0,8).map(x=>x.entry.name)};return {error:`${kind} signature is ambiguous (${same.length} equal matches).`,matches:same.slice(0,8).map(x=>`${x.entry.name} [score ${x.score}]`)}}const leaf=top.entry.fields.get(field);if(!leaf)return {error:`Resolved ${kind} ${top.entry.name} does not contain ${field}.`};
  const targets=[{file,leaf}];let resolvedBy=`vehicle reference → ${kind} ${top.entry.name}`;
  if(kind==='engine'&&field==='power'){
    const vehicle=exactVehicleSource(req,sources);const mirror=vehicle&&sourceLeaves(vehicle).find(l=>l.path===`physics/detailed/engines/${top.entry.name}/smplEnginePower`);
    if(mirror){targets.push({file:vehicle,leaf:mirror});resolvedBy+=' + detailed-physics engine-power mirror';}
  }
  return {targets,resolvedBy};
}
function linkedShellTargets(req,sources,gunResolved,mod,rule){
  const shellFile=shellComponentFile(req,sources);if(!shellFile)return {error:'Nation shells.xml is missing.'};if(!gunResolved.entry)return {error:`Shared component definition for gun ${gunResolved.name} is missing.`};const shotNames=[];for(const leaf of gunResolved.entry.leaves){const m=leaf.path.match(/\/shots\/([^/]+)\/defaultPortion$/);if(m)shotNames.push(m[1]);}if(!shotNames.length&&gunResolved.shot)shotNames.push(gunResolved.shot.name);const byName=new Map(shellEntries(shellFile).map(x=>[x.name,x]));const target=[];for(const name of [...new Set(shotNames)]){const e=byName.get(name);if(!e)continue;const leaf=e.fields.get(rule.componentField);if(!leaf)continue;if(rule.allMatchingLinkedShells&&!approx(firstNumber(leaf.text),Number(mod.current_value),.01))continue;target.push({file:shellFile,leaf});}if(!target.length)return {error:`Linked shell field ${rule.componentField} was not found for ${gunResolved.name}.`};return {targets:target};
}
function resolveVehicleTopSpeed(req,mod,sources){
  const vehicle=exactVehicleSource(req,sources);if(!vehicle)return {error:'Exact vehicle XML was not resolved.'};
  const leaves=sourceLeaves(vehicle),main=leaves.find(l=>l.path==='speedLimits/forward');if(!main)return {error:'Vehicle forward speed limit was not found.'};
  const targets=[{file:vehicle,leaf:main}];
  // Every bundled vehicle also carries detailed-physics forward-speed mirrors.
  // Keep those synchronized with speedLimits/forward so the generated mod does
  // not leave the client/server physics definitions disagreeing.
  const mirrors=leaves.filter(l=>/^physics\/detailed\/engines\/[^/]+\/smplFwMaxSpeed$/i.test(l.path));
  for(const leaf of mirrors)targets.push({file:vehicle,leaf});
  return {targets,resolvedBy:`vehicle ${req.xmlVehicleId||req.tank_name} → forward speed + ${mirrors.length} detailed-physics mirror(s)`};
}
function resolveVehicleHealth(req,mod,sources){
  const vehicle=exactVehicleSource(req,sources);if(!vehicle)return {error:'Exact vehicle XML was not resolved.'};const leaves=sourceLeaves(vehicle);const hull=leaves.find(l=>l.path==='hull/maxHealth');if(!hull)return {error:'Vehicle hull maxHealth was not found.'};
  const turret=resolveVehicleTurret(req,sources,'maxHealth');let turretHp=0,resolvedBy=`vehicle ${req.xmlVehicleId||req.tank_name} → hull health`;
  if(!turret.error&&turret.targets?.[0]){turretHp=firstNumber(turret.targets[0].leaf.text)||0;resolvedBy+=` + active turret health ${turretHp}`;}
  else{
    const turretLeaves=leaves.filter(l=>/^turrets\d*\/[^/]+\/maxHealth$/.test(l.path));if(turretLeaves.length===1)turretHp=firstNumber(turretLeaves[0].text)||0;else if(turretLeaves.length>1)return {error:'Could not identify active turret health for total vehicle HP.',matches:turretLeaves.map(l=>`${l.path} = ${l.text}`)};
  }
  const wanted=effectiveValue(mod),newHull=wanted-turretHp;if(!Number.isFinite(newHull)||newHull<=0)return {error:`Requested total health ${wanted} is not valid after subtracting turret health ${turretHp}.`};
  return {targets:[{file:vehicle,leaf:hull,newText:String(newHull)}],resolvedBy};
}
function resolveComponentMod(req,mod,rule,sources){
  if(rule.kind==='vehicleHealth')return resolveVehicleHealth(req,mod,sources);
  if(rule.kind==='vehicleTopSpeed')return resolveVehicleTopSpeed(req,mod,sources);
  if(rule.kind==='vehicleChassis')return resolveVehicleChassis(req,sources,rule.componentField);
  if(rule.kind==='vehicleTurret')return resolveVehicleTurret(req,sources,rule.componentField);
  if(['engine','fuelTank','radio'].includes(rule.kind))return resolveSharedComponent(req,sources,rule.kind,rule.componentField);
  if(!['vehicleGun','gunShot','linkedShell'].includes(rule.kind))return null;
  const gun=resolveVehicleGun(req,sources);if(gun.error)return {error:gun.error,matches:gun.matches};
  if(rule.kind==='vehicleGun'){const leaf=gun.gunGroup.fields.get(rule.componentField);if(!leaf)return {error:`Resolved gun ${gun.name} does not contain ${rule.componentField}.`};return {targets:[{file:gun.vehicleFile,leaf}],resolvedBy:gun.resolvedBy};}
  if(!gun.entry)return {error:`Shared component definition for gun ${gun.name} is missing from guns.xml.`};
  if(rule.kind==='gunShot'){if(!gun.shot)return {error:`Resolved gun ${gun.name} has no primary shot definition.`};const leaf=gun.shot.fields.get(rule.componentField);if(!leaf)return {error:`Primary shot ${gun.shot.name} does not contain ${rule.componentField}.`};return {targets:[{file:gun.gunFile,leaf}],resolvedBy:`${gun.resolvedBy} → shared gun → ${gun.shot.name}`};}
  const linked=linkedShellTargets(req,sources,gun,mod,rule);if(linked.error)return linked;return {...linked,resolvedBy:`${gun.resolvedBy} → linked shells`};
}


function gunBasePath(gun){return `${gun.gunGroup.turretRoot}/${gun.gunGroup.turretName}/guns/${gun.name}`}
function effectiveGunLeaf(gun,path){return gun?.gunGroup?.fields?.get(path)||gun?.entry?.fields?.get(path)||null}
function firingModeOf(gun){return effectiveGunLeaf(gun,'autoreload/reloadTime')?'autoreloader':effectiveGunLeaf(gun,'clip/count')?'autoloader':'single'}
function autoloaderTypeOf(gun){if(firingModeOf(gun)!=='autoloader')return 'regular';const count=firstNumber(effectiveGunLeaf(gun,'burst/count')?.text);return Number.isFinite(count)&&count>=2?'burst':'regular'}

// Firing-mode conversion is only safe for ordinary single/clip/burst/autoreload guns.
// Native WoT burst autoloaders are represented by a normal <clip> followed by a
// sibling <burst> section. Other special schemas (dual guns, automatic-fire
// mechanics, controllable reloads, etc.) remain fail-closed.
const SPECIAL_FIRING_MODE_ROOTS=new Set([
  'dualGun','twinGun','multiGunEffects','multiGunState','secondaryGun',
  'autoShoot','controllableReload','mechanics','shots'
]);
function gunImmediateChildNames(gun){
  try{
    if(!gun?.vehicleFile||!sourceIsPacked(gun.vehicleFile))return [];
    const el=findPackedElement(parsedPacked(gun.vehicleFile),gunBasePath(gun));
    return (el?.children||[]).map(x=>x.name);
  }catch{return []}
}
function firingModeConversionIssue(gun){
  const special=gunImmediateChildNames(gun).filter(x=>SPECIAL_FIRING_MODE_ROOTS.has(x));
  return special.length?`This gun uses special WoT firing mechanics (${special.join(', ')}). Automatic single/autoloader/burst-autoloader/autoreloader conversion is blocked rather than risking an invalid vehicle definition.`:'';
}
function firingModeTargetIssue(gun,target,targetAutoloaderType='regular'){
  const sharedClip=gun?.entry?.fields?.get('clip/count');
  const sharedBurst=gun?.entry?.fields?.get('burst/count');
  const sharedAutoreload=gun?.entry?.fields?.get('autoreload/reloadTime');
  // Vehicle XML can safely add/override these structures, but deleting a local
  // section cannot erase the same section inherited from components/guns.xml.
  // Refuse those conversions instead of silently leaving the old mechanic active.
  if(target==='single'&&(sharedClip||sharedAutoreload))return `The shared gun component ${gun.name} already defines magazine mechanics. A vehicle-local single-shot conversion cannot safely remove inherited clip/autoreload data.`;
  if((target!=='autoloader'||targetAutoloaderType!=='burst')&&sharedBurst)return `The shared gun component ${gun.name} defines <burst>. Removing it only from the base vehicle XML would reveal the inherited burst again, so this conversion is blocked.`;
  if(target!=='autoreloader'&&sharedAutoreload)return `The shared gun component ${gun.name} defines <autoreload>. A vehicle-local conversion cannot safely erase that inherited mechanic.`;
  return '';
}
function pairedVehiclePath(vehiclePath=''){
  const p=pathBase(vehiclePath);if(!p.toLowerCase().endsWith('.xml'))return '';
  return /_siege_mode\.xml$/i.test(p)?p.replace(/_siege_mode\.xml$/i,'.xml'):p.replace(/\.xml$/i,'_siege_mode.xml');
}
function vehicleGunVariants(req,sources,gun){
  const variants=[gun],pairPath=pairedVehiclePath(gun?.vehicleFile?.path||req.xmlVehiclePath||'');
  if(!pairPath)return {variants};
  const pairFile=sources.find(x=>pathBase(x.path)===pairPath);if(!pairFile)return {variants};
  const matches=vehicleContext(pairFile).guns.filter(g=>g.name===gun.name);
  if(matches.length!==1)return {error:`${gun.vehicleFile.path} has a paired runtime definition ${pairFile.path}, but the active gun ${gun.name} cannot be mapped uniquely inside it. Advanced firing-mode/sound edits are blocked so normal and alternate vehicle modes cannot diverge.`,matches:matches.map(g=>`${g.turretRoot}/${g.turretName}/guns/${g.name}`)};
  const g=matches[0];variants.push({...gun,vehicleFile:pairFile,gunGroup:g,name:g.name,resolvedBy:`paired runtime definition ${pairFile.path} → ${g.turretName} → ${g.name}`});
  return {variants};
}
function shellSlotData(req,sources,gun,slot){
  if(!gun.entry)return {error:`Shared component definition for gun ${gun.name} is missing.`};
  const shots=gunShotList(gun.entry);const shot=shots[Number(slot)];if(!shot)return {error:`Shell slot ${Number(slot)+1} does not exist on ${gun.name}.`};
  const shellFile=shellComponentFile(req,sources);if(!shellFile)return {error:'Nation shells.xml is missing.'};
  const shellByName=new Map(shellEntries(shellFile).map(x=>[x.name,x]));
  const shell=shellByName.get(shot.name)||null;
  return {shot,shots,shell,shellFile,shellByName};
}
function shellFieldValue(shot,shell,field){
  if(field==='damage')return firstNumber(shell?.fields.get('damage/armor')?.text);
  if(field==='moduleDamage')return firstNumber(shell?.fields.get('damage/devices')?.text);
  if(field==='penetration')return firstNumber(shot?.fields.get('piercingPower')?.text);
  if(field==='velocity')return firstNumber(shot?.fields.get('speed')?.text);
  if(field==='maxRange')return firstNumber(shot?.fields.get('maxDistance')?.text);
  return null;
}
function resolveShellSelection(req,mod,gun,sources,meta){
  if(!gun.entry)return {error:`Shared component definition for gun ${gun.name} is missing.`};
  const shots=gunShotList(gun.entry);if(!shots.length)return {error:`Resolved gun ${gun.name} has no shell definitions.`};
  const shellFile=shellComponentFile(req,sources);if(!shellFile)return {error:'Nation shells.xml is missing.'};
  const shellByName=new Map(shellEntries(shellFile).map(x=>[x.name,x]));
  const requestedSlot=Number(meta.slot);
  const named=meta.shellName?shots.find(x=>n(x.name)===n(meta.shellName)):null;
  if(named){
    const slot=shots.indexOf(named);return {shot:named,slot,shell:shellByName.get(named.name)||null,shellFile,shellByName,resolvedBy:slot===requestedSlot?'stored shell id + slot':'stored shell id (slot order changed)'};
  }
  const slotted=shots[requestedSlot]||null;
  if(!meta.shellName&&slotted)return {shot:slotted,slot:requestedSlot,shell:shellByName.get(slotted.name)||null,shellFile,shellByName,resolvedBy:'shell slot'};
  // Requests created by an older resolver can contain a stale shellName. Repair
  // them only when the currently resolved slot still has the same value the user
  // saw when creating the request. This avoids silently redirecting an edit to a
  // different shell after resolver changes.
  const current=Number(mod.current_value),field=String(meta.field||'');
  if(slotted&&Number.isFinite(current)){
    const value=shellFieldValue(slotted,shellByName.get(slotted.name)||null,field);
    if(Number.isFinite(value)&&approx(value,current,.015))return {shot:slotted,slot:requestedSlot,shell:shellByName.get(slotted.name)||null,shellFile,shellByName,resolvedBy:'shell slot revalidated by original value'};
  }
  // Last safe repair: if exactly one of this gun's shells matches the original
  // value for the requested field, follow that shell. Equal-alpha AP/APCR pairs
  // remain ambiguous and are intentionally blocked rather than guessed.
  if(Number.isFinite(current)){
    const matches=shots.map((shot,slot)=>({shot,slot,shell:shellByName.get(shot.name)||null,value:shellFieldValue(shot,shellByName.get(shot.name)||null,field)})).filter(x=>Number.isFinite(x.value)&&approx(x.value,current,.015));
    if(matches.length===1)return {...matches[0],shellFile,shellByName,resolvedBy:'stale shell id repaired by unique original value'};
  }
  return {error:`Shell slot ${requestedSlot+1} no longer matches the shell stored in this request (${meta.shellName||'unknown'}). The active gun is ${gun.name}; refusing to guess.`,matches:shots.map((x,i)=>`Shell ${i+1}: ${x.name}`)};
}
function resolveShellSlot(req,mod,sources,meta){
  const gun=resolveVehicleGun(req,sources);if(gun.error)return gun;const d=resolveShellSelection(req,mod,gun,sources,meta);if(d.error)return d;
  const field=String(meta.field||'');
  if(field==='damage'||field==='moduleDamage'){
    if(!d.shell)return {error:`Shell definition ${d.shot.name} is missing from shells.xml.`};
    const componentField=field==='damage'?'damage/armor':'damage/devices',leaf=d.shell.fields.get(componentField);if(!leaf)return {error:`${d.shot.name} does not contain ${componentField}.`};
    return {targets:[{file:d.shellFile,leaf}],resolvedBy:`${gun.resolvedBy} → shell ${d.slot+1} ${d.shot.name} (${d.resolvedBy})`};
  }
  const map={penetration:'piercingPower',velocity:'speed',maxRange:'maxDistance'},componentField=map[field];if(!componentField)return {error:`Unsupported shell field ${field}.`};
  const leaf=d.shot.fields.get(componentField);if(!leaf)return {error:`Gun shot ${d.shot.name} does not contain ${componentField}.`};
  const rule=field==='penetration'?{vectorIndex:0,scaleVector:true}:{};
  return {targets:[{file:gun.gunFile,leaf,newText:requestedText(leaf,mod,rule)}],resolvedBy:`${gun.resolvedBy} → shell ${d.slot+1} ${d.shot.name} (${d.resolvedBy})`};
}
function resolveGunSound(req,sources,meta){
  const gun=resolveVehicleGun(req,sources);if(gun.error)return gun;
  if(!gun.vehicleFile)return {error:`Base vehicle XML for ${req.tank_name||gun.name} is missing.`};
  const to=String(meta.to||'').trim();if(!to)return {error:'A gun firing effect must be selected.'};
  const localLeaf=gun.gunGroup.fields.get('effects');
  const inherited=gun.entry?.fields.get('effects')?.text||'';
  const current=String(localLeaf?.text||inherited||'').trim();
  const presets=gunEffectPresets(gun.gunFile);
  if(!presets.includes(to)&&to!==current)return {error:`Unknown gun firing effect ${to}. Select an <effects> value that exists in this nation\'s components/guns.xml.`,matches:[...new Set([...presets,current].filter(Boolean))].sort()};
  const vv=vehicleGunVariants(req,sources,gun);if(vv.error)return vv;
  const mutations=[];
  for(const vg of vv.variants){const p=`${gunBasePath(vg)}/effects`;mutations.push(makeMutation(req,{stat_key:'Gun sound preset'},vg.vehicleFile,p,'set',to,'string',`${vg.resolvedBy||gun.resolvedBy} → vehicle-local ${p}`));}
  return {mutations,resolvedBy:`${gun.resolvedBy} → vehicle-local firing effect${vv.variants.length>1?' mirrored to alternate runtime definition':''}`};
}
function reloadEffectFor(req,gun,target){
  const current=String(gun.gunGroup.fields.get('reloadEffect')?.text||'');let suffix=(current.match(/(12_25|20_45|50_75|85_107|115_152|155_170)/)||[])[1];
  if(!suffix){const cal=profileValue(req,'Caliber');suffix=!Number.isFinite(cal)?'85_107':cal<=25?'12_25':cal<=45?'20_45':cal<=75?'50_75':cal<=107?'85_107':cal<=152?'115_152':'155_170';}
  if(target==='single')return `reload${suffix}`;
  if(target==='autoreloader')return `autoloader_reload${suffix}`;
  return `reload_automat_reloading_${suffix}`;
}
function makeMutation(req,mod,file,path,action,newText=null,valueType='string',resolvedBy='structural XML change',insert={}){
  return {mutation:true,action,requestId:req.id,publicId:req.public_id,tank:req.tank_name,stat:mod.stat_key,filePath:file.path,leafPath:path,leafOccurrence:0,oldText:null,newValue:newText,newText:newText==null?null:String(newText),valueType,resolvedBy,packed:sourceIsPacked(file),insertBefore:insert.beforeNames||[],insertAfter:insert.afterNames||[]};
}
function firingMutationsForVariant(req,mod,vg,current,target,meta){
  const base=gunBasePath(vg),m=[];
  const targetAutoloaderType=target==='autoloader'?String(meta.autoloaderType||'regular'):'regular';
  const targetLabel=target==='autoloader'&&targetAutoloaderType==='burst'?'burst autoloader':target;
  const add=(p,val,type='string',insert={})=>m.push(makeMutation(req,mod,vg.vehicleFile,`${base}/${p}`,'set',val,type,`${vg.resolvedBy||'vehicle gun'} → ${current} → ${targetLabel}`,insert));
  const del=p=>m.push(makeMutation(req,mod,vg.vehicleFile,`${base}/${p}`,'remove',null,'string',`${vg.resolvedBy||'vehicle gun'} → ${current} → ${targetLabel}`));
  if(target==='single'){
    del('clip');del('burst');del('autoreload');
    // reloadEffect is visual-only and not required by native WoT firing-mode schemas.
    // Preserve the vehicle's existing value rather than inventing an effect name
    // that may not exist in this exact client build.
    return m;
  }
  const clipSize=Number(meta.clipSize),intraclip=Number(meta.intraclip),full=Number(meta.fullClipReload);
  add('reloadTime',full,numericPackedType(full));
  add('clip/count',clipSize,'integer');
  const clipRate=Math.round((60/intraclip)*1000000)/1000000;add('clip/rate',clipRate,numericPackedType(clipRate));
  if(target==='autoloader'){
    del('autoreload');
    if(targetAutoloaderType==='burst'){
      add('burst/count',Number(meta.burstCount),'integer');
      add('burst/rate',Number(meta.burstRate),'integer');
    }else del('burst');
  }else{
    del('burst');
    const per=Math.round((full/clipSize)*1000000)/1000000;
    add('autoreload/reloadTime',Array.from({length:clipSize},()=>per).join(' '));
  }
  return m;
}
function resolveFiringMode(req,mod,sources,meta){
  const gun=resolveVehicleGun(req,sources);if(gun.error)return gun;
  const current=firingModeOf(gun),currentAutoloaderType=autoloaderTypeOf(gun),target=String(meta.to||'');if(!['single','autoloader','autoreloader'].includes(target))return {error:'Invalid firing mode target.'};
  const targetAutoloaderType=target==='autoloader'?String(meta.autoloaderType||'regular'):'regular';
  if(target==='autoloader'&&!['regular','burst'].includes(targetAutoloaderType))return {error:'Autoloader type must be regular or burst.'};
  if(target===current&&(target!=='autoloader'||targetAutoloaderType===currentAutoloaderType))return {mutations:[],resolvedBy:`${gun.resolvedBy} → firing mode already ${target==='autoloader'&&targetAutoloaderType==='burst'?'burst autoloader':current}`};
  const issue=firingModeConversionIssue(gun);if(issue)return {error:issue,matches:[`${gun.vehicleFile.path} :: ${gunBasePath(gun)}`]};
  const targetIssue=firingModeTargetIssue(gun,target,targetAutoloaderType);if(targetIssue)return {error:targetIssue,matches:[`${gun.vehicleFile.path} :: ${gunBasePath(gun)}`]};
  const clipSize=Number(meta.clipSize),intraclip=Number(meta.intraclip),full=Number(meta.fullClipReload);
  if(target!=='single'){
    if(!Number.isInteger(clipSize)||clipSize<2||clipSize>30)return {error:'Clip size must be a whole number between 2 and 30.'};
    if(!Number.isFinite(intraclip)||intraclip<=0)return {error:'Intraclip reload must be greater than 0.'};
    if(!Number.isFinite(full)||full<=0)return {error:'Full clip reload must be greater than 0.'};
  }
  if(target==='autoloader'&&targetAutoloaderType==='burst'){
    const burstCount=Number(meta.burstCount),burstRate=Number(meta.burstRate);
    if(!Number.isInteger(burstCount)||burstCount<2)return {error:'Burst shell count must be a whole number of at least 2.'};
    if(burstCount>clipSize)return {error:'Burst shell count cannot be larger than the total clip size.'};
    if(!Number.isInteger(burstRate)||burstRate<=0)return {error:'Burst rate must be a positive whole-number XML rate value (for example 120).'};
  }
  const vv=vehicleGunVariants(req,sources,gun);if(vv.error)return vv;
  const mutations=[];
  for(const vg of vv.variants){
    const vi=firingModeConversionIssue(vg);if(vi)return {error:`${vg.vehicleFile.path}: ${vi}`,matches:[`${vg.vehicleFile.path} :: ${gunBasePath(vg)}`]};
    const ti=firingModeTargetIssue(vg,target,targetAutoloaderType);if(ti)return {error:`${vg.vehicleFile.path}: ${ti}`,matches:[`${vg.vehicleFile.path} :: ${gunBasePath(vg)}`]};
    mutations.push(...firingMutationsForVariant(req,mod,vg,firingModeOf(vg),target,meta));
  }
  const targetLabel=target==='autoloader'&&targetAutoloaderType==='burst'?'burst autoloader':target;
  const currentLabel=current==='autoloader'&&currentAutoloaderType==='burst'?'burst autoloader':current;
  return {mutations,resolvedBy:`${gun.resolvedBy} → ${currentLabel} → ${targetLabel}${vv.variants.length>1?' mirrored to alternate runtime definition':''}`};
}
function specialResolution(req,mod,sources){
  const meta=modMeta(mod);if(!meta?.kind)return null;
  if(meta.kind==='shell')return {type:'edits',result:resolveShellSlot(req,mod,sources,meta)};
  if(meta.kind==='gunSound'){const r=resolveGunSound(req,sources,meta);return {type:r?.mutations?'mutations':'edits',result:r};}
  if(meta.kind==='firingMode')return {type:'mutations',result:resolveFiringMode(req,mod,sources,meta)};
  return {type:'error',result:{error:`Unknown structured modification type ${meta.kind}.`}};
}

export function describeXmlFeatures(req,sources){
  const gun=resolveVehicleGun(req,sources);if(gun.error)return {available:false,error:gun.error};
  const shellFile=shellComponentFile(req,sources),shellByName=new Map(shellFile?shellEntries(shellFile).map(x=>[x.name,x]):[]);
  const shells=gun.entry?gunShotList(gun.entry).slice(0,3).map((shot,index)=>{const sh=shellByName.get(shot.name);return {slot:index,name:shot.name,kind:sh?.fields.get('kind')?.text||'',icon:sh?.fields.get('icon')?.text||'',defaultPortion:firstNumber(shot.fields.get('defaultPortion')?.text),damage:firstNumber(sh?.fields.get('damage/armor')?.text),moduleDamage:firstNumber(sh?.fields.get('damage/devices')?.text),penetration:firstNumber(shot.fields.get('piercingPower')?.text),velocity:firstNumber(shot.fields.get('speed')?.text),maxRange:firstNumber(shot.fields.get('maxDistance')?.text)};}):[];
  const localEffect=gun.gunGroup.fields.get('effects')?.text||'';
  const inheritedEffect=gun.entry?.fields.get('effects')?.text||'';
  const effectiveEffect=localEffect||inheritedEffect;
  const presets=[...new Set([...gunEffectPresets(gun.gunFile),effectiveEffect].filter(Boolean))].sort();
  const mode=firingModeOf(gun),autoloaderType=autoloaderTypeOf(gun),rate=firstNumber(effectiveGunLeaf(gun,'clip/rate')?.text),auto=effectiveGunLeaf(gun,'autoreload/reloadTime')?.text||null;
  const burstCount=firstNumber(effectiveGunLeaf(gun,'burst/count')?.text),burstRate=firstNumber(effectiveGunLeaf(gun,'burst/rate')?.text);
  const modeIssue=firingModeConversionIssue(gun),vv=vehicleGunVariants(req,sources,gun);
  const pairedIssue=vv.error||'';
  return {available:true,gunName:gun.name,firingMode:mode,autoloaderType,firingModeConvertible:!modeIssue&&!pairedIssue,firingModeBlockedReason:modeIssue||pairedIssue||'',fullClipReload:firstNumber(effectiveGunLeaf(gun,'reloadTime')?.text),clipSize:firstNumber(effectiveGunLeaf(gun,'clip/count')?.text),intraclip:rate>0?Math.round((60/rate)*1000)/1000:null,burstCount:Number.isFinite(burstCount)?burstCount:null,burstRate:Number.isFinite(burstRate)?burstRate:null,autoreloadTimes:auto,currentGunSound:effectiveEffect,gunSoundPresets:presets,shells,gunSoundXmlPath:`${gun.vehicleFile.path} :: ${gunBasePath(gun)}/effects`,gunSoundSource:localEffect?'vehicle':'inherited',pairedRuntimeVehicle:vv.variants?.length>1?vv.variants[1].vehicleFile.path:null};
}

function makeEdit(req,mod,rule,file,leaf,resolvedBy='direct XML match',newTextOverride=null){
  return {requestId:req.id,publicId:req.public_id,tank:req.tank_name,stat:mod.stat_key,filePath:file.path,leafPath:leaf.path,leafOccurrence:leaf.occurrence,oldText:leaf.text,newValue:effectiveValue(mod),newText:newTextOverride!=null?String(newTextOverride):requestedText(leaf,mod,rule),rule,resolvedBy,packed:sourceIsPacked(file)};
}

export function planXmlEdits(requests,sources){
  const edits=[],mutations=[],unresolved=[];
  for(const req of requests){
    for(const mod of req.modifications||[]){
      const special=specialResolution(req,mod,sources);
      if(special){
        const resolved=special.result;
        if(resolved?.error){unresolved.push({request:req.public_id,tank:req.tank_name,stat:mod.stat_key,reason:resolved.error,matches:resolved.matches});continue;}
        if(special.type==='edits')for(const {file,leaf,newText} of resolved.targets||[])edits.push(makeEdit(req,mod,{},file,leaf,resolved.resolvedBy,newText));
        else if(special.type==='mutations')mutations.push(...(resolved.mutations||[]));
        else unresolved.push({request:req.public_id,tank:req.tank_name,stat:mod.stat_key,reason:resolved?.error||'Structured modification could not be resolved.'});
        continue;
      }
      const stat=n(mod.stat_key), rule=RULES[stat];
      if(!rule){unresolved.push({request:req.public_id,tank:req.tank_name,stat:mod.stat_key,reason:'No safe XML rule is defined for this statistic yet.'});continue}
      const resolved=resolveComponentMod(req,mod,rule,sources);
      if(resolved){
        if(resolved.error){unresolved.push({request:req.public_id,tank:req.tank_name,stat:mod.stat_key,reason:resolved.error,matches:resolved.matches});continue}
        for(const {file,leaf,newText} of resolved.targets)edits.push(makeEdit(req,mod,rule,file,leaf,resolved.resolvedBy,newText));
        continue;
      }
      const files=candidateFiles(sources,rule,req); const candidates=[];
      for(const file of files){for(const leaf of leafCandidates(file,rule,mod.current_value)){candidates.push({file,leaf})}}
      if(candidates.length!==1){
        unresolved.push({request:req.public_id,tank:req.tank_name,stat:mod.stat_key,reason:candidates.length?`Ambiguous XML target (${candidates.length} matches).`:'XML target not found in the bundled source pack.',matches:candidates.slice(0,8).map(c=>`${c.file.path} :: ${c.leaf.path}`)});continue;
      }
      const {file,leaf}=candidates[0]; edits.push(makeEdit(req,mod,rule,file,leaf));
    }
  }
  const conflicts=[],acceptedEdits=[],acceptedMutations=[];
  const exact=new Map();
  const addExact=(x,kind)=>{const k=`${x.filePath}::${x.leafPath}::${x.leafOccurrence||0}`;(exact.get(k)||exact.set(k,[]).get(k)).push({...x,_kind:kind});};
  edits.forEach(x=>addExact(x,'edit'));mutations.filter(x=>x.action==='set').forEach(x=>addExact(x,'set'));
  for(const [target,arr] of exact){
    const values=[...new Set(arr.map(x=>String(x.newText)))];
    if(values.length>1)conflicts.push({target,filePath:arr[0].filePath,leafPath:arr[0].leafPath,requests:arr.map(x=>({publicId:x.publicId,tank:x.tank,stat:x.stat,value:x.newValue,xmlValue:x.newText})),values});
    else{
      const chosen=arr[0];if(chosen._kind==='edit')acceptedEdits.push(edits.find(e=>e===chosen|| (e.filePath===chosen.filePath&&e.leafPath===chosen.leafPath&&String(e.newText)===String(chosen.newText)&&e.publicId===chosen.publicId))||chosen);
      else acceptedMutations.push(mutations.find(m=>m===chosen|| (m.filePath===chosen.filePath&&m.leafPath===chosen.leafPath&&String(m.newText)===String(chosen.newText)&&m.publicId===chosen.publicId))||chosen);
    }
  }
  // Keep remove operations unless they collide with a set/edit below the same subtree.
  const removals=[];
  for(const r of mutations.filter(x=>x.action==='remove')){
    const overlapping=[...edits,...mutations.filter(x=>x.action==='set')].filter(x=>x.filePath===r.filePath&&(x.leafPath===r.leafPath||x.leafPath.startsWith(r.leafPath+'/')));
    if(overlapping.length){conflicts.push({target:`${r.filePath}::${r.leafPath}`,filePath:r.filePath,leafPath:r.leafPath,requests:[{publicId:r.publicId,tank:r.tank,stat:r.stat,value:'remove subtree'},...overlapping.map(x=>({publicId:x.publicId,tank:x.tank,stat:x.stat,value:x.newText}))],values:['remove',...overlapping.map(x=>String(x.newText))]});}
    else if(!removals.some(x=>x.filePath===r.filePath&&x.leafPath===r.leafPath))removals.push(r);
  }
  acceptedMutations.push(...removals);
  return {edits:acceptedEdits,mutations:acceptedMutations,conflicts,unresolved};
}

function finalPackedBuffer(path,compiledByPath,sourceByPath){
  const changed=compiledByPath.get(path);if(changed)return Buffer.isBuffer(changed.content)?changed.content:Buffer.from(changed.content);
  const src=sourceByPath.get(path);if(!src||!sourceIsPacked(src))return null;return decodePackedSource(src);
}
function componentPathForNation(nationDir,name){return `${nationDir}/components/${name}.xml`}
function validateGunShellReferences(compiled,sourceByPath){
  const compiledByPath=new Map(compiled.map(f=>[f.path,f]));
  const nations=new Set();
  for(const f of compiled){const p=pathBase(f.path);const m=p.match(/^([^/]+)\/components\/(guns|shells)\.xml$/i);if(m)nations.add(m[1]);}
  for(const nation of nations){
    const gunsPath=componentPathForNation(nation,'guns'),shellsPath=componentPathForNation(nation,'shells');
    const gb=finalPackedBuffer(gunsPath,compiledByPath,sourceByPath),sb=finalPackedBuffer(shellsPath,compiledByPath,sourceByPath);
    if(!gb||!sb)throw new Error(`Safety validation: ${nation} guns.xml/shells.xml pair is incomplete.`);
    const gunLeaves=scanPackedLeaves(parsePackedXml(gb)),shellLeaves=scanPackedLeaves(parsePackedXml(sb));
    const referenced=new Set(),defined=new Set();
    for(const l of gunLeaves){const m=l.path.match(/^shared\/[^/]+\/shots\/([^/]+)\//);if(m)referenced.add(m[1]);}
    for(const l of shellLeaves){const m=l.path.match(/^([^/]+)\//);if(m)defined.add(m[1]);}
    const missing=[...referenced].filter(x=>!defined.has(x));
    if(missing.length)throw new Error(`Safety validation: ${nation}/components/guns.xml references ${missing.length} unknown shell type(s): ${missing.slice(0,8).join(', ')}${missing.length>8?' …':''}. Export blocked before WoT can crash.`);
  }
}
function validateChangedVehicleGunReferences(compiled,sourceByPath){
  const compiledByPath=new Map(compiled.map(f=>[f.path,f]));
  for(const f of compiled){
    if(pathKind(f.path)!=='vehicle'||f.format!=='packed')continue;
    const changedGunNames=new Set();
    for(const e of f.edits||[]){const m=String(e.leafPath||'').match(/^turrets\d*\/[^/]+\/guns\/([^/]+)\//);if(m)changedGunNames.add(m[1]);}
    if(!changedGunNames.size)continue;
    const nation=pathBase(f.path).split('/')[0],gunsPath=componentPathForNation(nation,'guns');
    const gb=finalPackedBuffer(gunsPath,compiledByPath,sourceByPath);if(!gb)throw new Error(`Safety validation: ${gunsPath} is missing while validating ${f.path}.`);
    const shared=new Set(componentEntries({path:gunsPath,content:encodePackedSource(gb)},'shared').map(x=>x.name));
    const missing=[...changedGunNames].filter(x=>!shared.has(x));
    if(missing.length)throw new Error(`Safety validation: ${f.path} modifies gun(s) not defined in ${gunsPath}: ${missing.join(', ')}.`);
  }
}
function validateFiringModeShapes(compiled){
  for(const f of compiled){if(pathKind(f.path)!=='vehicle'||f.format!=='packed')continue;
    const relevant=(f.edits||[]).filter(e=>n(e.stat)==='firing mode');if(!relevant.length)continue;
    const tree=parsePackedXml(Buffer.isBuffer(f.content)?f.content:Buffer.from(f.content));const leaves=scanPackedLeaves(tree);const map=new Map(leaves.map(l=>[l.path,l]));
    for(const e of relevant){
      const base=String(e.leafPath||'').replace(/\/(?:reloadTime|clip(?:\/.*)?|burst(?:\/.*)?|autoreload(?:\/.*)?|reloadEffect)$/,'');if(!base.includes('/guns/'))continue;
      const clip=firstNumber(map.get(`${base}/clip/count`)?.text),rate=firstNumber(map.get(`${base}/clip/rate`)?.text),reload=firstNumber(map.get(`${base}/reloadTime`)?.text),auto=map.get(`${base}/autoreload/reloadTime`)?.text;
      const burstCount=firstNumber(map.get(`${base}/burst/count`)?.text),burstRate=firstNumber(map.get(`${base}/burst/rate`)?.text);
      if(Number.isFinite(clip)&&(!Number.isInteger(clip)||clip<2))throw new Error(`Safety validation: invalid clip/count in ${f.path} :: ${base}.`);
      if(Number.isFinite(clip)&&(!Number.isFinite(rate)||rate<=0||!Number.isFinite(reload)||reload<=0))throw new Error(`Safety validation: incomplete autoloader fields in ${f.path} :: ${base}.`);
      if(Number.isFinite(burstCount)){if(!Number.isInteger(burstCount)||burstCount<1)throw new Error(`Safety validation: invalid burst/count in ${f.path} :: ${base}.`);if(!Number.isFinite(burstRate)||!Number.isInteger(burstRate)||burstRate<=0)throw new Error(`Safety validation: invalid burst/rate in ${f.path} :: ${base}.`);if(Number.isFinite(clip)&&burstCount>clip)throw new Error(`Safety validation: burst/count (${burstCount}) exceeds clip/count (${clip}) in ${f.path} :: ${base}.`);}
      if(auto){const vals=numericText(auto);if(!vals||!vals.length||vals.some(v=>v<=0))throw new Error(`Safety validation: invalid autoreload/reloadTime in ${f.path} :: ${base}.`);if(Number.isFinite(clip)&&vals.length!==clip)throw new Error(`Safety validation: autoreload stage count (${vals.length}) does not match clip size (${clip}) in ${f.path} :: ${base}.`);}
    }
  }
}
function prepareNativeMutationStructure(tree,m){
  const p=String(m.leafPath||'');
  const terminal=['models','hitTester','effects','reloadEffect','customizationSlots','customization','edgeByVisualModel','camouflage'];
  let match=p.match(/^(.*\/guns\/[^/]+)\/clip\//);
  if(match)ensurePackedChildElement(tree,match[1],'clip',{beforeNames:['burst','autoreload',...terminal]});
  match=p.match(/^(.*\/guns\/[^/]+)\/burst\//);
  if(match){
    ensurePackedChildElement(tree,match[1],'clip',{beforeNames:['burst','autoreload',...terminal]});
    ensurePackedChildElement(tree,match[1],'burst',{beforeNames:['autoreload',...terminal],afterNames:['clip']});
  }
  match=p.match(/^(.*\/guns\/[^/]+)\/autoreload\//);
  if(match){
    ensurePackedChildElement(tree,match[1],'clip',{beforeNames:['burst','autoreload',...terminal]});
    ensurePackedChildElement(tree,match[1],'autoreload',{beforeNames:terminal,afterNames:['burst','clip']});
  }
}

export function compileXmlFiles(plan,sources){
  if(plan.conflicts.length||plan.unresolved.length)throw new Error('XML plan is not safe to compile. Resolve conflicts/unresolved targets first.');
  for(const x of [...(plan.edits||[]),...(plan.mutations||[])]){
    const stat=n(x.stat);
    if((stat==='firing mode'||stat==='gun sound preset')&&pathKind(x.filePath)!=='vehicle')throw new Error(`Safety validation: ${x.stat} for ${x.tank} attempted to modify shared component ${x.filePath}. These edits must remain vehicle-local.`);
  }
  const byPath=new Map(sources.map(s=>[s.path,s])); const grouped=new Map();
  const add=(x,kind)=>{const arr=grouped.get(x.filePath)||[];arr.push({...x,_kind:kind});grouped.set(x.filePath,arr)};
  for(const e of plan.edits||[])add(e,'edit');for(const m of plan.mutations||[])add(m,'mutation');
  const files=[];
  for(const [path,changes] of grouped){
    const source=byPath.get(path);if(!source)throw new Error(`Missing XML source: ${path}`);
    if(sourceIsPacked(source)){
      const original=decodePackedSource(source),pristine=parsePackedXml(original),canonical=serializePackedXml(pristine);
      if(!canonical.equals(original))throw new Error(`Safety validation: ${path} cannot be reproduced byte-for-byte before editing. Export blocked rather than risking packed XML corruption.`);
      const before=packedSemanticSnapshot(pristine,changes);
      const tree=parsePackedXml(original);
      for(const m of changes.filter(x=>x._kind==='mutation'&&x.action==='remove').sort((a,b)=>b.leafPath.split('/').length-a.leafPath.split('/').length))removePackedPath(tree,m.leafPath);
      for(const m of changes.filter(x=>x._kind==='mutation'&&x.action==='set')){prepareNativeMutationStructure(tree,m);setPackedPathText(tree,m.leafPath,m.newText,{type:m.valueType||'string',beforeNames:m.insertBefore||[],afterNames:m.insertAfter||[]});}
      for(const e of changes.filter(x=>x._kind==='edit')){const leaf=findPackedLeaf(tree,e.leafPath,e.leafOccurrence);if(!leaf)throw new Error(`Target changed or disappeared while compiling ${path} :: ${e.leafPath} #${e.leafOccurrence}`);setPackedValueFromText(leaf.node,e.newText);}
      const after=packedSemanticSnapshot(tree,changes);assertSameArray(before,after,`Safety validation for ${path}`);
      const content=serializePackedXml(tree),reparsed=parsePackedXml(content);assertSameArray(scanPackedLeaves(tree).map(l=>`${l.path}\u0000${l.node.type}\u0000${l.text}`).sort(),scanPackedLeaves(reparsed).map(l=>`${l.path}\u0000${l.node.type}\u0000${l.text}`).sort(),`Serialized verification for ${path}`);
      files.push({path,content,edits:changes.map(({_kind,...x})=>x),format:'packed'});
    }else{
      if(changes.some(x=>x._kind==='mutation'))throw new Error(`Structural firing-mode conversion currently requires BigWorld packed XML: ${path}`);
      let xml=source.content;if(xml==null)throw new Error(`Missing XML source: ${path}`);
      for(const e of changes){const leaf=scanXmlLeaves(xml).find(l=>l.path===e.leafPath&&l.occurrence===e.leafOccurrence);if(!leaf)throw new Error(`Target changed or disappeared while compiling ${path} :: ${e.leafPath} #${e.leafOccurrence}`);xml=applyLeafPatch(xml,leaf,e.newText);}
      files.push({path,content:xml,edits:changes.map(({_kind,...x})=>x),format:'plain'});
    }
  }
  validateGunShellReferences(files,byPath);
  validateChangedVehicleGunReferences(files,byPath);
  validateFiringModeShapes(files);
  return files;
}
export const supportedXmlStats=()=>[...Object.keys(RULES),'Shell 1/2/3 damage','Shell 1/2/3 penetration','Shell 1/2/3 module damage','Shell 1/2/3 velocity','Shell 1/2/3 max range','Gun sound preset','Firing mode'];
export const packedSourcePrefix=PACKED_PREFIX;
