import { NextResponse } from 'next/server';
import { tankProfile } from '../../../../lib/tanksgg';
import { adminDb } from '../../../../lib/supabase';
import { prepareBuiltInXml } from '../../../../lib/builtinXml';
import { describeXmlFeatures } from '../../../../lib/xmlForge';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=45;

function profileHints(req){
  try{
    const u=new URL(req.url);
    const n=(k)=>String(u.searchParams.get(k)||'').trim();
    const tier=Number(n('tier'));
    return {name:n('name'),nation:n('nation'),type:n('type'),category:n('category'),tier:Number.isFinite(tier)&&tier>0?tier:0,xmlIdentityHints:n('xmlHint').split(',').map(x=>x.trim()).filter(Boolean)};
  }catch{return {}}
}
function enrichProfile(profile,hints={}){
  // Directory metadata comes from tanks.gg's vehicle directory and is much more
  // stable than trying to scrape nation/type from each human-readable profile
  // page. Prefer explicit directory hints where available; otherwise preserve
  // the profile values.
  return {...profile,
    name:hints.name||profile.name,
    nation:hints.nation||profile.nation||'',
    type:hints.type||profile.type||'',
    category:hints.category||profile.category||'Tech tree',
    tier:hints.tier||profile.tier||0,
    xmlIdentityHints:[...new Set([...(hints.xmlIdentityHints||[]),...(profile.xmlIdentityHints||[])])]
  };
}

function withXmlFeatures(profile){
  try{
    const req={public_id:'PROFILE',tank_name:profile.name,tank_slug:profile.slug,tank_tier:profile.tier,tank_nation:profile.nation,tank_type:profile.type,tank_category:profile.category,xmlIdentityHints:profile.xmlIdentityHints||[],xmlProfile:profile,modifications:[]};
    const prep=prepareBuiltInXml([req]);const resolved=prep.requests[0];
    if(prep.resolutionErrors.length||!resolved?.xmlVehiclePath)return {...profile,xmlFeatures:{available:false,error:prep.resolutionErrors[0]?.reason||'Vehicle XML could not be resolved.'}};
    return {...profile,xmlFeatures:describeXmlFeatures(resolved,prep.sources),xmlVehicle:{path:resolved.xmlVehiclePath,id:resolved.xmlVehicleId}};
  }catch(e){return {...profile,xmlFeatures:{available:false,error:e.message||'XML feature scan failed.'}}}
}
export async function GET(req,{params}){
  const {slug}=await params; const hints=profileHints(req); const db=adminDb();
  if(db){
    const {data}=await db.from('tank_profiles').select('*').eq('slug',slug).gt('fetched_at',new Date(Date.now()-7*864e5).toISOString()).maybeSingle();
    if(data?.profile?.verified){const repaired=enrichProfile(data.profile,hints);return NextResponse.json({...withXmlFeatures(repaired),cache:true,metadataRepaired:Boolean(hints.nation||hints.type||hints.tier)});}
  }
  try{
    const p=enrichProfile(await tankProfile(slug),hints);
    if(!p.verified)return NextResponse.json({...p,error:'Exact tanks.gg profile could not be verified.'},{status:422});
    if(db)await db.from('tank_profiles').upsert({slug,profile:p,fetched_at:new Date().toISOString()});
    return NextResponse.json(withXmlFeatures(p));
  }catch(e){return NextResponse.json({error:e.message||'Unable to load tanks.gg profile'},{status:502})}
}
