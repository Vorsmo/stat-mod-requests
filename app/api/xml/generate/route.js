import {NextResponse} from 'next/server';
import {writeZip} from '../../../../lib/zip';
import {adminDb} from '../../../../lib/supabase';
import {isAdmin} from '../../../../lib/adminAuth';
import {planXmlEdits,compileXmlFiles} from '../../../../lib/xmlForge';
import {closeSharedGunShellPairs,datasetFingerprint,makeInstaller,runtimeWarnings} from '../../../../lib/xmlPackage';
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
  if(plan.conflicts.length||plan.unresolved.length)return NextResponse.json({error:'XML export blocked: resolve true same-node conflicts or unresolved mappings first.',conflicts:plan.conflicts,unresolved:plan.unresolved,dataset:prep.status},{status:409});
  let changed;try{changed=compileXmlFiles(plan,prep.sources)}catch(e){return NextResponse.json({error:'XML safety validation blocked export.',unresolved:[{request:'SAFETY',tank:'Batch',stat:'Packed XML safety validation',reason:e.message||'Generated XML failed safety validation.'}],dataset:prep.status},{status:409})}
  let runtime;try{runtime=closeSharedGunShellPairs(changed,prep.sources)}catch(e){return NextResponse.json({error:'XML runtime-package safety blocked export.',unresolved:[{request:'SAFETY',tank:'Batch',stat:'Shared component closure',reason:e.message}],dataset:prep.status},{status:409})}
  const datasetId=datasetFingerprint(prep.status);const affectedNations=[...new Set(prep.requests.map(r=>r.xmlNationDir).filter(Boolean))];const warnings=runtimeWarnings({sharedNations:runtime.sharedNations,changed:runtime.files,requests:prep.requests});
  const zipFiles=[];for(const f of runtime.files)zipFiles.push({name:`payload/scripts/item_defs/vehicles/${f.path}`,data:f.content});
  const manifest={generatedAt:new Date().toISOString(),dataset:{...prep.status,id:datasetId},affectedNations,sharedComponentNations:runtime.sharedNations,warnings,requests:prep.requests.map(r=>({id:r.public_id,tank:r.tank_name,status:r.status,vehicleFile:r.xmlVehiclePath,internalVehicleId:r.xmlVehicleId})),files:runtime.files.map(f=>({path:f.path,format:f.format,companion:Boolean(f.companion),changes:(f.edits||[]).map(e=>({request:e.publicId,tank:e.tank,stat:e.stat,action:e.action||'set',from:e.oldText,to:e.newText,xmlPath:e.leafPath,resolvedBy:e.resolvedBy}))}))};
  const installer=makeInstaller({affectedNations,datasetId});
  zipFiles.push({name:'VORSMO_XML_MANIFEST.json',data:JSON.stringify(manifest,null,2)});
  zipFiles.push({name:'INSTALL_VORSMO.ps1',data:installer.ps});zipFiles.push({name:'INSTALL_VORSMO.bat',data:installer.bat});
  zipFiles.push({name:'README.txt',data:`VORSMO automatic WoT XML export\n\nRECOMMENDED: run INSTALL_VORSMO.bat instead of manually layering files. The installer backs up overwritten files, tracks files owned by the previous VORSMO batch, and can remove legacy stale guns.xml/shells.xml overrides.\n\n${warnings.map(x=>'• '+x).join('\n')}\n\nPayload location inside this ZIP: payload/scripts/item_defs/vehicles/...\nDataset ID: ${datasetId}\n\nIMPORTANT: shared component XML replaces a whole nation component file. If your active WoT build contains guns/shells that do not exist in the bundled dataset, do not install a batch that replaces shared components until the exact active-build XML dataset is supplied. Vehicle-local edits (including ordinary firing-mode conversion and vehicle-local <effects>) do not require guns.xml.\n`});
  const bytes=writeZip(zipFiles,{level:6});return new NextResponse(bytes,{headers:{'content-type':'application/zip','content-disposition':`attachment; filename="vorsmo-wot-xml-${Date.now()}.zip"`,'cache-control':'no-store'}});
}
