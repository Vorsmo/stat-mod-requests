import fs from 'node:fs';
import path from 'node:path';
import {readZip} from './zip.js';
import {isPackedXml,parsePackedXml,scanPackedLeaves} from './packedXml.js';
import {encodePackedSource} from './xmlForge.js';
import {modMeta} from './modMeta.js';

const DATA_DIR=path.join(process.cwd(),'data','wotxml');
const NATION_DIR={
  'USSR':'ussr','Germany':'germany','USA':'usa','United Kingdom':'uk','France':'france','China':'china',
  'Japan':'japan','Czechoslovakia':'czech','Sweden':'sweden','Poland':'poland','Italy':'italy'
};
const NATION_DIR_NORMALIZED={
  'ussr':'ussr','soviet':'ussr','russia':'ussr','russian':'ussr',
  'germany':'germany','german':'germany','usa':'usa','american':'usa','united states':'usa',
  'united kingdom':'uk','uk':'uk','gb':'uk','british':'uk','britain':'uk','great britain':'uk','england':'uk','france':'france','french':'france',
  'china':'china','chinese':'china','japan':'japan','japanese':'japan',
  'czechoslovakia':'czech','czech':'czech','czechoslovakian':'czech','sweden':'sweden','swedish':'sweden',
  'poland':'poland','polish':'poland','italy':'italy','italian':'italy'
};
const TYPE_WORDS={
  'Heavy Tank':'heavy tank','Medium Tank':'medium tank','Light Tank':'light tank','Tank Destroyer':'tank destroyer','Artillery':'artillery',
  'heavy':'heavy tank','medium':'medium tank','light':'light tank','td':'tank destroyer','spg':'artillery'
};

// Public display names for playable reskins/clones whose localized name does not
// resemble the internal WoT XML id. These are deterministic identity aliases,
// not stat guesses. They prevent identical-stat clones from being confused with
// their parent vehicle (for example Hurricane vs CS-63).
const PUBLIC_INTERNAL_ID={
  'hurricane':'Pl21_CS_63_OSP3',
  'monkey king':'Ch25_121_mod_1971B_MK',
  'first warrior':'Ch65_Type59_IC4_3DSt',
  'peregrine':'R115_IS-3_auto_S',
  'alembic':'A140_ASTRON_REX_105mm_SPD',
  'project ion':'Cz14_Skoda_T-56_WT24_3Dst',
  'miel':'F116_Bat_Chatillon_Bourrasque_DV',
  'forest spirit':'R159_SU_130PM_DR',
  'nomad':'GB133_Charioteer_MkVII',
  'cdt':'F129_ARL_44_BPXIV',
  'crocodile':'GB136_Churchill_BPXIV',
  'mars':'It13_Progetto_M35_mod_46_LE',
  'white dragon':'G154_Kpz_07_RH_LN',
  'stone sentinel':'It36_Progetto_C45_mod_71_M',
  'vz 55 gothic warrior':'Cz17_Vz_55_CN',
  'gothic warrior':'Cz17_Vz_55_CN',
  'ashbringer':'Pl15_60TP_Lewandowskiego_CFE_A',
  'peerless':'R172_Object_752_CFE_T',
  'dzt 159 dragon s soul':'Ch61_DZT_159_CFE_A',
  'dragon s soul':'Ch61_DZT_159_CFE_A'
};
const VARIANT_RE=/(?:7x7|storymode|mapstraining|maptraining|newonboarding|training|(?:^|[_-])bot(?:$|[_-])|(?:^|[_-])igr(?:$|[_-])|(?:^|[_-])cfe(?:$|[_-])|comp7|frontline|(?:^|[_-])fl(?:$|[_-])|(?:^|[_-])sh(?:$|[_-])|(?:^|[_-])tm(?:$|[_-])|(?:^|[_-])bob(?:$|[_-])|(?:^|[_-])dv(?:$|[_-]))/i;
let INDEX=null; const PACK_CACHE=new Map();

function norm(s=''){return String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/ł/g,'l').replace(/[^a-z0-9]+/g,' ').trim()}
function compact(s=''){return norm(s).replace(/\s+/g,'')}
function tokens(s=''){return norm(s).split(/\s+/).filter(x=>x.length>=2&&!['tank','the','mod'].includes(x))}
function typeNorm(s=''){const v=norm(s);for(const [k,val] of Object.entries(TYPE_WORDS))if(v===norm(k)||v.includes(norm(k)))return val;return v}
function lev(a,b){a=String(a);b=String(b);const m=b.length,n=a.length,d=Array.from({length:n+1},(_,i)=>[i]);for(let j=1;j<=m;j++)d[0][j]=j;for(let i=1;i<=n;i++)for(let j=1;j<=m;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[n][m]}
function approx(a,b,tol=.012){return Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=Math.max(.002,Math.abs(b)*tol)}
function number(x){const m=String(x??'').match(/-?\d+(?:\.\d+)?/);return m?Number(m[0]):null}
function profileValue(req,...names){const stats=req.xmlProfile?.stats||req.profile?.stats||{};for(const name of names){const key=Object.keys(stats).find(k=>norm(k)===norm(name));const v=Number(key?stats[key]?.value:stats[name]?.value);if(Number.isFinite(v))return v;}for(const mod of req.modifications||[]){if(names.some(x=>norm(x)===norm(mod.stat_key))){const v=Number(mod.current_value);if(Number.isFinite(v))return v;}}return null}

export function xmlDatasetIndex(){if(!INDEX)INDEX=JSON.parse(fs.readFileSync(path.join(DATA_DIR,'index.json'),'utf8'));return INDEX}
export function xmlDatasetStatus(){const i=xmlDatasetIndex();const dirs=[...new Set(Object.values(NATION_DIR))];const packStatus=Object.fromEntries(dirs.map(dir=>[dir,fs.existsSync(path.join(DATA_DIR,`${dir}.zip`))]));return {builtIn:true,vehicleCount:i.vehicleCount,componentCount:i.componentCount,nations:i.nations,generatedAt:i.generatedAt,packs:packStatus,allPacksAvailable:Object.values(packStatus).every(Boolean)};}
function loadPack(dir){if(PACK_CACHE.has(dir))return PACK_CACHE.get(dir);const p=path.join(DATA_DIR,`${dir}.zip`);const entries=readZip(fs.readFileSync(p));const map=new Map(entries.filter(e=>!e.dir).map(e=>[e.name,e.data]));PACK_CACHE.set(dir,map);return map}
function entryToSource(name,data){return {path:name,content:isPackedXml(data)?encodePackedSource(data):Buffer.from(data).toString('utf8'),size_bytes:data.length,builtIn:true}}

function aliasKeys(value=''){
  const base=norm(value);if(!base)return [];
  const variants=new Set([compact(base)]);
  // Common WoT internal-name wording that is omitted from public/Tanks.gg names.
  // Example: E 50 M <-> E50_Ausf_M. Keep both forms; never discard the original.
  const withoutAusf=base.replace(/\bausf(?:uhrung)?\b/g,' ').replace(/\s+/g,' ').trim();
  if(withoutAusf)variants.add(compact(withoutAusf));
  // Object/Obj. are routinely interchanged between the game files and public names.
  if(/\bobject\b/.test(base))variants.add(compact(base.replace(/\bobject\b/g,'obj')));
  if(/\bobj\b/.test(base))variants.add(compact(base.replace(/\bobj\b/g,'object')));
  // Tanks.gg shortens Centurion Action X to "Centurion AX". The live WoT XML
  // uses Centurion_Action_X. Expand/contract this public alias deterministically
  // instead of relying on fuzzy matching.
  if(/\bcenturion\s+ax\b/.test(base))variants.add(compact(base.replace(/\bcenturion\s+ax\b/g,'centurion action x')));
  if(/\bcenturion\s+action\s+x\b/.test(base))variants.add(compact(base.replace(/\bcenturion\s+action\s+x\b/g,'centurion ax')));
  return [...variants].filter(Boolean);
}
function requestAliasKeys(req){return [...new Set([...(aliasKeys(req.tank_name)),...(aliasKeys(req.tank_slug))])];}
function rawAliasKeys(value=''){const base=norm(value);return base?[compact(base)]:[];}
function requestRawAliasKeys(req){return [...new Set([...(rawAliasKeys(req.tank_name)),...(rawAliasKeys(req.tank_slug))])];}
function requestIdentityHints(req){
  const raw=[req.xmlVehicleId,req.xmlIdentityHint,...(req.xmlIdentityHints||[]),...(req.xmlProfile?.xmlIdentityHints||[]),...(req.profile?.xmlIdentityHints||[]),...(req.modifications||[]).flatMap(m=>{const meta=m?.meta||modMeta(m)||{};return [meta.vehicleId,meta.xmlVehicleId]})];
  return [...new Set(raw.map(x=>String(x||'').trim()).filter(Boolean))];
}
function publicMappedInternalId(req){
  for(const raw of [req.tank_name,req.tank_slug]){
    const k=norm(raw).replace(/\s+/g,' ');if(PUBLIC_INTERNAL_ID[k])return PUBLIC_INTERNAL_ID[k];
  }
  return '';
}
function styledClone(v){const t=String(v?.tags||'');return /\blockOutfit\b/i.test(t)&&/\brestoreWithStyle\b/i.test(t)}
function vehicleRawAliasKeys(v){return [...new Set([...(v.aliases||[]),v.internalId,path.basename(v.path,'.xml')].flatMap(rawAliasKeys))];}
function vehicleAliasKeys(v){return [...new Set([...(v.aliases||[]),v.internalId,path.basename(v.path,'.xml')].flatMap(aliasKeys))];}
function hasRequestedVariant(req){return VARIANT_RE.test(`${req.tank_name||''} ${req.tank_slug||''}`)}
function aliasScore(req,v){
  const rName=norm(req.tank_name), rSlug=norm(req.tank_slug), rCompact=requestAliasKeys(req);
  let score=0;
  const vKeys=vehicleAliasKeys(v);
  if(rCompact.some(k=>vKeys.includes(k)))score=Math.max(score,240);
  for(const a0 of v.aliases||[]){const a=norm(a0);if(!a)continue;for(const ac of aliasKeys(a0)){
    if(rCompact.includes(ac))score=Math.max(score,210);
    // Partial matches are deliberately much weaker than exact aliases. They are
    // useful for unusual historical IDs, but must never overpower tier/type.
    if(ac&&rCompact.some(r=>r.length>=4&&(r.includes(ac)||ac.includes(r))))score=Math.max(score,68);
    const rt=[...new Set([...tokens(req.tank_name),...tokens(req.tank_slug)])],at=tokens(a);
    let local=0;for(const t of rt){let best=0;for(const u of at){if(t===u)best=Math.max(best,t.length>=5?18:10);else if(!/^\d+$/.test(t)&&!/^\d+$/.test(u)&&t.length>=4&&u.length>=4&&lev(t,u)<=1)best=Math.max(best,9);else if((t.includes(u)||u.includes(t))&&Math.min(t.length,u.length)>=4)best=Math.max(best,7);}local+=best;}score=Math.max(score,local);
    const numsEqual=(x,y)=>{const ax=String(x).match(/\d+/g)||[],ay=String(y).match(/\d+/g)||[];return !ax.length&&!ay.length||JSON.stringify(ax)===JSON.stringify(ay)};
    if(rName&&a&&numsEqual(rName,a)&&lev(compact(rName),ac)<=2)score=Math.max(score,90);
    if(rSlug&&a&&numsEqual(rSlug,a)&&lev(compact(rSlug),ac)<=2)score=Math.max(score,90);
  }}
  if(VARIANT_RE.test(v.internalId)&&!hasRequestedVariant(req))score-=80;
  // A few live client display names intentionally differ from their historical internal XML ids.
  const rq=compact(`${req.tank_name} ${req.tank_slug}`), vi=compact(v.internalId);
  if((rq.includes('object279early')||rq.includes('object279e')||rq.includes('obj279e'))&&vi.includes('r157object279r'))score+=180;
  return score;
}
function leafMap(leaves){const m=new Map();for(const l of leaves)if(!m.has(l.path))m.set(l.path,l);return m}
function anyMatch(leaves,re,expected,weight,tol=.015,transform=x=>x){if(!Number.isFinite(expected))return 0;for(const l of leaves){if(!re.test(l.path))continue;const v=transform(number(l.text));if(approx(v,expected,tol))return weight;}return 0}
function vehicleSignatureScore(req,bytes){
  try{
    if(!isPackedXml(bytes))return 0;const leaves=scanPackedLeaves(parsePackedXml(bytes));const m=leafMap(leaves);let s=0;
    const exact=(p,name,w,tol=.015,scale=1)=>{const e=profileValue(req,name),v=number(m.get(p)?.text);if(Number.isFinite(e)&&Number.isFinite(v)&&approx(v*scale,e,tol))s+=w;};
    // Public WoT/Tanks.gg health is hull health + active turret health, while the
    // vehicle XML stores those separately. Use any matching hull+turret sum as a
    // signature instead of incorrectly comparing total HP to hull HP alone.
    const expectedHealth=profileValue(req,'Health'),hullHealth=number(m.get('hull/maxHealth')?.text);
    if(Number.isFinite(expectedHealth)&&Number.isFinite(hullHealth)){
      const turretHealth=leaves.filter(l=>/^turrets\d*\/[^/]+\/maxHealth$/i.test(l.path)).map(l=>number(l.text)).filter(Number.isFinite);
      if((!turretHealth.length&&approx(hullHealth,expectedHealth,.005))||turretHealth.some(v=>approx(hullHealth+v,expectedHealth,.005)))s+=10;
    }
    exact('speedLimits/forward','Top speed',9,.005);exact('speedLimits/backward','Reverse speed',7,.005);exact('invisibility/still','Stationary camo',3,.03,100);exact('invisibility/moving','Moving camo',3,.03,100);
    s+=anyMatch(leaves,/^chassis\/[^/]+\/rotationSpeed$/i,profileValue(req,'Tank traverse'),7,.02);
    s+=anyMatch(leaves,/^chassis\/[^/]+\/maxHealth$/i,profileValue(req,'Track health'),5,.02);
    s+=anyMatch(leaves,/^turrets\d*\/[^/]+\/rotationSpeed$/i,profileValue(req,'Turret traverse'),7,.02);
    s+=anyMatch(leaves,/^turrets\d*\/[^/]+\/circularVisionRadius$/i,profileValue(req,'View range'),6,.01);
    s+=anyMatch(leaves,/^turrets\d*\/[^/]+\/guns\/[^/]+\/reloadTime$/i,profileValue(req,'Reload time'),10,.015);
    s+=anyMatch(leaves,/^turrets\d*\/[^/]+\/guns\/[^/]+\/aimingTime$/i,profileValue(req,'Aim time'),7,.02);
    s+=anyMatch(leaves,/^turrets\d*\/[^/]+\/guns\/[^/]+\/shotDispersionRadius$/i,profileValue(req,'Dispersion'),8,.02);
    s+=anyMatch(leaves,/^turrets\d*\/[^/]+\/guns\/[^/]+\/maxAmmo$/i,profileValue(req,'Ammo capacity'),5,.002);
    s+=anyMatch(leaves,/^turrets\d*\/[^/]+\/guns\/[^/]+\/clip\/count$/i,profileValue(req,'Clip size'),5,.002);
    const intra=profileValue(req,'Intra-clip reload');if(Number.isFinite(intra))for(const l of leaves){if(!/^turrets\d*\/[^/]+\/guns\/[^/]+\/clip\/rate$/i.test(l.path))continue;const r=number(l.text);if(r>0&&approx(60/r,intra,.02)){s+=6;break;}}
    return s;
  }catch{return 0}
}
function resolveNationDir(value=''){
  const nationKey=norm(value);
  if(!nationKey)return '';
  return NATION_DIR[value]||NATION_DIR_NORMALIZED[nationKey]||NATION_DIR_NORMALIZED[compact(nationKey)]||'';
}
function candidatePool(req){
  const dir=resolveNationDir(req.tank_nation);
  // Tanks.gg profile pages do not expose nation/type metadata in one stable text
  // format. A missing/unknown scraped nation must NOT disable XML features. When
  // that happens, search the complete built-in vehicle index and let exact
  // vehicle aliases + tier/class identify the tank. The resolved vehicle then
  // becomes the authoritative nation for all component-file lookups.
  let all=dir?xmlDatasetIndex().vehicles.filter(v=>v.nationDir===dir):xmlDatasetIndex().vehicles.slice();
  if(!all.length)return {error:`No built-in XML nation pack for ${req.tank_nation||'this nation'}.`,all:[]};
  const tier=Number(req.tank_tier);
  if(Number.isFinite(tier)&&tier>0){
    const tierMatches=all.filter(v=>Number(v.tier)===tier);
    if(!tierMatches.length)return {error:`No ${req.tank_nation||''} vehicle XML exists at tier ${tier}; refusing to fall back to a different tier.`,all};
    all=tierMatches;
  }
  const rt=typeNorm(req.tank_type);
  if(rt){
    const typed=all.filter(v=>typeNorm(v.type)===rt);
    if(!typed.length)return {error:`No tier ${Number.isFinite(tier)&&tier>0?tier:'?'} ${rt} XML matches this request; refusing to use a different class.`,all};
    all=typed;
  }
  // Public Tanks.gg requests should map to production vehicle definitions. Keep
  // explicit variants only when the request itself names one, or when there is
  // literally no production candidate left.
  if(!hasRequestedVariant(req)){
    const pinned=new Set([...requestIdentityHints(req),publicMappedInternalId(req)].filter(Boolean).map(compact));
    if(!pinned.size){
      const production=all.filter(v=>!VARIANT_RE.test(v.internalId)||(styledClone(v)&&!/(?:storymode|newonboarding|mapstraining|maptraining|(?:^|[_-])sh(?:$|[_-]))/i.test(v.internalId)));
      if(production.length)all=production;
    }else{
      // Explicit identity wins over generic variant suppression. This is
      // required for legitimate playable reskins such as Miel (_DV) whose
      // suffix resembles an internal/event variant marker.
      const exactPinned=all.filter(v=>pinned.has(compact(v.internalId))||pinned.has(compact(path.basename(v.path,'.xml'))));
      if(exactPinned.length)all=[...new Map([...exactPinned,...all].map(v=>[v.path,v])).values()];
    }
  }
  return {all};
}
function rankCandidates(req){const pool=candidatePool(req);if(pool.error)return pool;return {all:pool.all,ranked:pool.all.map(v=>({v,score:aliasScore(req,v)})).sort((a,b)=>b.score-a.score)}}
export function resolveXmlVehicle(req){
  const rankedResult=rankCandidates(req);if(rankedResult.error)return {error:rankedResult.error,matches:(rankedResult.all||[]).slice(0,8).map(v=>v.path)};
  const ranked=rankedResult.ranked;if(!ranked.length)return {error:'No XML vehicle candidates remain after nation/tier/class validation.'};
  // Strongest possible signal: an internal WoT id explicitly discovered from
  // Tanks.gg/API metadata or a known public clone name. This is checked only
  // inside the already validated nation/tier/class pool.
  const explicitIds=[...requestIdentityHints(req),publicMappedInternalId(req)].filter(Boolean).map(compact);
  if(explicitIds.length){
    const exactIdentity=ranked.filter(({v})=>explicitIds.includes(compact(v.internalId))||explicitIds.includes(compact(path.basename(v.path,'.xml'))));
    if(exactIdentity.length===1)return {vehicle:exactIdentity[0].v,score:1600,nameScore:1600,signatureScore:0,resolvedBy:`explicit public/internal vehicle identity → ${exactIdentity[0].v.internalId}`};
  }
  // First honor an exact raw internal/display alias before applying any alias
  // expansion. This prevents useful expansions such as "Ausf" removal from
  // making historical vehicles (Panther/Tiger/Sherman variants) ambiguous.
  const rawReqKeys=requestRawAliasKeys(req);
  const directInternal=ranked.filter(({v})=>rawReqKeys.includes(compact(v.internalId))||rawReqKeys.includes(compact(path.basename(v.path,'.xml'))));
  if(directInternal.length===1)return {vehicle:directInternal[0].v,score:1400,nameScore:1400,signatureScore:0,resolvedBy:`exact internal vehicle id → ${directInternal[0].v.internalId}`};
  const exactRaw=ranked.filter(({v})=>vehicleRawAliasKeys(v).some(k=>rawReqKeys.includes(k)));
  if(exactRaw.length===1)return {vehicle:exactRaw[0].v,score:1300,nameScore:1300,signatureScore:0,resolvedBy:`exact raw vehicle alias → ${exactRaw[0].v.internalId}`};
  // Exact expanded public/internal alias resolution comes before fuzzy matching.
  // This handles names such as E 50 M -> E50_Ausf_M without ever touching E 50.
  const reqKeys=requestAliasKeys(req);
  const exactAlias=ranked.filter(({v})=>vehicleAliasKeys(v).some(k=>reqKeys.includes(k)));
  if(exactAlias.length===1)return {vehicle:exactAlias[0].v,score:1200,nameScore:1200,signatureScore:0,resolvedBy:`exact vehicle alias → ${exactAlias[0].v.internalId}`};
  if(exactAlias.length>1){
    const normal=exactAlias.filter(({v})=>!VARIANT_RE.test(v.internalId));
    if(normal.length===1)return {vehicle:normal[0].v,score:1190,nameScore:1190,signatureScore:0,resolvedBy:`exact production alias → ${normal[0].v.internalId}`};
  }
  const pack=loadPack(ranked[0].v.nationDir);
  // Evaluate more candidates than before. Metadata filtering makes this cheap and
  // prevents a correct but oddly named vehicle from being dropped too early.
  const shortlist=ranked.slice(0,Math.min(24,ranked.length));
  for(const c of shortlist){const b=pack.get(c.v.path);c.signature=b?vehicleSignatureScore(req,b):0;c.total=c.score+c.signature;}
  shortlist.sort((a,b)=>b.total-a.total||b.signature-a.signature||b.score-a.score);
  const top=shortlist[0],second=shortlist[1];
  if(!top||top.total<25)return {error:'Could not map the Tanks.gg vehicle to a built-in WoT XML file without guessing.',matches:ranked.slice(0,8).map(x=>`${x.v.path} [name score ${x.score}]`)};
  // Require a meaningful margin unless the top candidate has an exact-ish name
  // or a strong stat signature. Ambiguity is safer than silently editing a wrong tank.
  if(second){
    const margin=top.total-second.total;
    const topStrong=top.score>=90||top.signature>=18;
    if((top.total===second.total&&top.score===second.score)||(!topStrong&&margin<8)){
      // Playable reskins often have deliberately unrelated public names while
      // sharing every gameplay stat with their parent. If the public name has
      // no useful overlap with any candidate and exactly one of the tied best
      // candidates is a locked built-in-style clone, that clone is the only
      // structurally meaningful choice. This remains fail-closed if there is
      // more than one styled clone.
      const tied=shortlist.filter(x=>Math.abs((x.total??0)-(top.total??0))<0.001&&Math.abs((x.signature??0)-(top.signature??0))<0.001);
      const styled=tied.filter(x=>styledClone(x.v));
      const noUsefulName=tied.every(x=>(x.score||0)<25);
      if(noUsefulName&&styled.length===1)return {vehicle:styled[0].v,score:styled[0].total,nameScore:styled[0].score,signatureScore:styled[0].signature,resolvedBy:`unique styled-clone signature → ${styled[0].v.internalId}`};
      return {error:'Vehicle XML mapping is ambiguous; refusing to edit a possibly wrong vehicle.',matches:shortlist.slice(0,8).map(x=>`${x.v.path} [score ${x.total}, name ${x.score}, stats ${x.signature}]`)};
    }
  }
  return {vehicle:top.v,score:top.total,nameScore:top.score,signatureScore:top.signature,resolvedBy:`validated built-in index → ${top.v.internalId}`};
}

export function prepareBuiltInXml(requests){
  const resolved=[],resolutionErrors=[],neededByNation=new Map();
  for(const req of requests||[]){const r=resolveXmlVehicle(req);if(r.error){resolutionErrors.push({request:req.public_id,tank:req.tank_name,stat:'Vehicle mapping',reason:r.error,matches:r.matches});resolved.push(req);continue;}const v=r.vehicle;const rr={...req,
    // Once the exact WoT vehicle is known, its canonical metadata is safer than
    // an empty/unstable scraped Tanks.gg header. This also makes downstream
    // nationFits() calls deterministic for guns/shells/engines.
    tank_nation:v.nation,
    tank_tier:req.tank_tier||v.tier,
    tank_type:req.tank_type||v.type,
    xmlVehiclePath:v.path,xmlVehicleId:v.internalId,xmlNationDir:v.nationDir,xmlVehicleResolution:r};resolved.push(rr);if(!neededByNation.has(v.nationDir))neededByNation.set(v.nationDir,new Set());neededByNation.get(v.nationDir).add(v.path);}
  const sources=[];
  for(const [dir,vehicles] of neededByNation){
    const pack=loadPack(dir);const wanted=new Set(vehicles);
    // Normal/siege definitions are two runtime faces of the same playable tank.
    // Include the paired definition automatically so vehicle-local gun changes
    // can be mirrored safely when the game switches modes in battle.
    for(const name of vehicles){
      if(/_siege_mode\.xml$/i.test(name))wanted.add(name.replace(/_siege_mode\.xml$/i,'.xml'));
      else if(/\.xml$/i.test(name))wanted.add(name.replace(/\.xml$/i,'_siege_mode.xml'));
    }
    for(const [name,data] of pack){if(wanted.has(name)||name.startsWith(`${dir}/components/`))sources.push(entryToSource(name,data));}
  }
  return {requests:resolved,sources,resolutionErrors,status:xmlDatasetStatus()};
}
