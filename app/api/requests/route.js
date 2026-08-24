import {NextResponse} from 'next/server';
import {adminDb} from '../../../lib/supabase';
import {isAdmin} from '../../../lib/adminAuth';
import {hydrateModification,dbModification} from '../../../lib/modMeta';

const PUBLIC_SELECT='public_id,viewer_name,tank_slug,tank_name,tank_tier,tank_nation,tank_type,status,context,created_at,modifications(stat_key,current_value,requested_value,unit,operation,details,position)';
const ADMIN_SELECT='*, modifications(*)';
const STATUSES=new Set(['submitted','under_review','approved','in_progress','completed','rejected','needs_clarification']);
const SHELL_FIELDS=new Set(['damage','moduleDamage','penetration','velocity','maxRange']);
function hydrated(row){return {...row,modifications:[...(row.modifications||[])].sort((a,b)=>(a.position||0)-(b.position||0)).map(hydrateModification)}}
function validMod(m){
  if(!String(m?.key??m?.stat_key??'').trim())return false;
  const meta=m?.meta;
  if(meta?.kind==='gunSound')return Boolean(String(meta.to||'').trim());
  if(meta?.kind==='firingMode'){
    if(!['single','autoloader','autoreloader'].includes(String(meta.to||'')))return false;
    if(meta.to!=='single'){
      const clipSize=Number(meta.clipSize),intraclip=Number(meta.intraclip),fullClipReload=Number(meta.fullClipReload);
      if(!Number.isInteger(clipSize)||clipSize<2||!Number.isFinite(intraclip)||intraclip<=0||!Number.isFinite(fullClipReload)||fullClipReload<=0)return false;
      if(meta.to==='autoloader'){
        const autoloaderType=String(meta.autoloaderType||'regular');if(!['regular','burst'].includes(autoloaderType))return false;
        if(autoloaderType==='burst'){
          const burstCount=Number(meta.burstCount),burstRate=Number(meta.burstRate);
          if(!Number.isInteger(burstCount)||burstCount<2||burstCount>clipSize||!Number.isInteger(burstRate)||burstRate<=0)return false;
        }
      }
    }
    return true;
  }
  if(meta?.kind==='shell'&&(!Number.isInteger(Number(meta.slot))||Number(meta.slot)<0||Number(meta.slot)>2||!SHELL_FIELDS.has(meta.field)))return false;
  const requested=m?.requested??m?.requested_value,current=m?.current??m?.current_value;
  return requested!==''&&requested!=null&&Number.isFinite(Number(requested))&&current!==''&&current!=null&&Number.isFinite(Number(current));
}
function modRow(m,i,request_id){
  const current=m.current??m.current_value??0,requested=m.requested??m.requested_value??0;
  return dbModification(m,{request_id,position:i,stat_key:String(m.key??m.stat_key),current_value:Number(current)||0,requested_value:Number(requested)||0,unit:m.unit||null,operation:m.operation||'replace'});
}

export async function GET(req){
  const db=adminDb();if(!db)return NextResponse.json({error:'Supabase not configured'},{status:503});
  const owner=await isAdmin();const {searchParams}=new URL(req.url);const id=searchParams.get('id');
  let q=db.from('requests').select(owner?ADMIN_SELECT:PUBLIC_SELECT).order('created_at',{ascending:false});if(id)q=q.eq('public_id',id);
  const {data,error}=await q;if(error)return NextResponse.json({error:error.message},{status:500});
  return NextResponse.json({requests:(data||[]).map(hydrated),admin:owner});
}

export async function POST(req){
  const db=adminDb();if(!db)return NextResponse.json({error:'Supabase not configured'},{status:503});
  const b=await req.json();if(!b.tank?.slug||!Array.isArray(b.modifications)||!b.modifications.length)return NextResponse.json({error:'Incomplete request'},{status:400});
  if(b.modifications.some(m=>!validMod(m)))return NextResponse.json({error:'One or more modifications are incomplete or invalid.'},{status:400});
  const public_id='VOR-'+crypto.randomUUID().slice(0,8).toUpperCase();
  const {data:r,error}=await db.from('requests').insert({public_id,viewer_name:b.viewerName||null,tank_slug:b.tank.slug,tank_name:b.tank.name,tank_tier:b.tank.tier||null,tank_nation:b.tank.nation||null,tank_type:b.tank.type||null,status:'submitted',context:b.context||null}).select().single();
  if(error)return NextResponse.json({error:error.message},{status:500});
  const x=await db.from('modifications').insert(b.modifications.map((m,i)=>modRow(m,i,r.id)));
  if(x.error){await db.from('requests').delete().eq('id',r.id);return NextResponse.json({error:x.error.message},{status:500});}
  await db.from('status_history').insert({request_id:r.id,status:'submitted'});return NextResponse.json({publicId:public_id,status:'submitted'});
}

export async function PATCH(req){
  if(!(await isAdmin()))return NextResponse.json({error:'Owner authentication required.'},{status:401});
  const db=adminDb();if(!db)return NextResponse.json({error:'Supabase not configured'},{status:503});
  const b=await req.json();if(!b.id)return NextResponse.json({error:'Missing request id.'},{status:400});if(b.status&&!STATUSES.has(b.status))return NextResponse.json({error:'Invalid status.'},{status:400});
  const patch={};if(b.status)patch.status=b.status;if(Object.prototype.hasOwnProperty.call(b,'internalNotes'))patch.internal_notes=b.internalNotes||null;if(Object.prototype.hasOwnProperty.call(b,'context'))patch.context=b.context||null;if(Object.prototype.hasOwnProperty.call(b,'viewerName'))patch.viewer_name=b.viewerName||null;
  if(Object.keys(patch).length){const {error}=await db.from('requests').update(patch).eq('id',b.id);if(error)return NextResponse.json({error:error.message},{status:500});}
  if(Array.isArray(b.modifications)){
    if(!b.modifications.length)return NextResponse.json({error:'A request must contain at least one modification.'},{status:400});if(b.modifications.some(m=>!validMod(m)))return NextResponse.json({error:'One or more modifications are incomplete or invalid.'},{status:400});
    const del=await db.from('modifications').delete().eq('request_id',b.id);if(del.error)return NextResponse.json({error:del.error.message},{status:500});
    const ins=await db.from('modifications').insert(b.modifications.map((m,i)=>modRow(m,i,b.id)));if(ins.error)return NextResponse.json({error:ins.error.message},{status:500});
  }
  if(b.status)await db.from('status_history').insert({request_id:b.id,status:b.status});
  const {data,error}=await db.from('requests').select(ADMIN_SELECT).eq('id',b.id).single();return error?NextResponse.json({error:error.message},{status:500}):NextResponse.json({request:hydrated(data)});
}

export async function DELETE(req){
  if(!(await isAdmin()))return NextResponse.json({error:'Owner authentication required.'},{status:401});
  const db=adminDb();if(!db)return NextResponse.json({error:'Supabase not configured'},{status:503});
  const b=await req.json().catch(()=>({}));if(!b.id)return NextResponse.json({error:'Missing request id.'},{status:400});
  const {data:row,error:lookupError}=await db.from('requests').select('id,public_id').eq('id',b.id).single();if(lookupError)return NextResponse.json({error:lookupError.message},{status:404});
  const {error}=await db.from('requests').delete().eq('id',b.id);if(error)return NextResponse.json({error:error.message},{status:500});return NextResponse.json({deleted:true,publicId:row.public_id});
}
