import {NextResponse} from 'next/server';
import {adminDb} from '../../../../lib/supabase';
import {isAdmin} from '../../../../lib/adminAuth';
import {planXmlEdits,compileXmlFiles,supportedXmlStats} from '../../../../lib/xmlForge';
import {closeSharedGunShellPairs,runtimeWarnings} from '../../../../lib/xmlPackage';
import {prepareBuiltInXml} from '../../../../lib/builtinXml';

export const runtime='nodejs';
async function withProfiles(db,requests){
  const slugs=[...new Set((requests||[]).map(r=>r.tank_slug).filter(Boolean))];if(!slugs.length)return requests||[];
  const {data}=await db.from('tank_profiles').select('slug,profile').in('slug',slugs);const map=new Map((data||[]).map(x=>[x.slug,x.profile]));return (requests||[]).map(r=>({...r,xmlProfile:map.get(r.tank_slug)||null}));
}
export async function POST(req){
  if(!(await isAdmin()))return NextResponse.json({error:'Owner authentication required.'},{status:401});
  const db=adminDb();if(!db)return NextResponse.json({error:'Supabase not configured'},{status:503});
  const b=await req.json();const ids=Array.isArray(b.requestIds)?b.requestIds.filter(Boolean):[];if(!ids.length)return NextResponse.json({error:'Select at least one request.'},{status:400});
  const rq=await db.from('requests').select('*,modifications(*)').in('id',ids);if(rq.error)return NextResponse.json({error:rq.error.message},{status:500});
  const profiled=await withProfiles(db,rq.data||[]);const prep=prepareBuiltInXml(profiled);const plan=planXmlEdits(prep.requests,prep.sources);plan.unresolved=[...prep.resolutionErrors,...plan.unresolved];
  let compiled=[],warnings=[];
  if(!plan.conflicts.length&&!plan.unresolved.length){try{compiled=compileXmlFiles(plan,prep.sources);const runtime=closeSharedGunShellPairs(compiled,prep.sources);warnings=runtimeWarnings({sharedNations:runtime.sharedNations,changed:runtime.files,requests:prep.requests});}catch(e){plan.unresolved.push({request:'SAFETY',tank:'Batch',stat:'Packed XML/runtime-package safety validation',reason:e.message||'Generated XML failed safety validation.'});}}
  return NextResponse.json({ok:!plan.conflicts.length&&!plan.unresolved.length,editCount:(plan.edits?.length||0)+(plan.mutations?.length||0),conflicts:plan.conflicts,unresolved:plan.unresolved,warnings,supportedStats:supportedXmlStats(),dataset:prep.status,resolvedVehicles:prep.requests.filter(r=>r.xmlVehiclePath).map(r=>({request:r.public_id,tank:r.tank_name,file:r.xmlVehiclePath,internalId:r.xmlVehicleId,score:r.xmlVehicleResolution?.score,resolvedBy:r.xmlVehicleResolution?.resolvedBy})),mapped:[...(plan.edits||[]),...(plan.mutations||[])].map(e=>({request:e.publicId,tank:e.tank,stat:e.stat,file:e.filePath,path:e.leafPath,action:e.action||'set',from:e.oldText,to:e.newText,resolvedBy:e.resolvedBy,packed:e.packed}))});
}
