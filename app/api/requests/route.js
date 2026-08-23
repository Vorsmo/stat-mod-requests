import {NextResponse} from 'next/server';
import {adminDb} from '../../../lib/supabase';
import {isAdmin} from '../../../lib/adminAuth';

const PUBLIC_SELECT='public_id,viewer_name,tank_slug,tank_name,tank_tier,tank_nation,tank_type,status,context,created_at,modifications(stat_key,current_value,requested_value,unit,operation,details,position)';
const ADMIN_SELECT='*, modifications(*)';
const STATUSES=new Set(['submitted','under_review','approved','in_progress','completed','rejected','needs_clarification']);

export async function GET(req){
  const db=adminDb();
  if(!db)return NextResponse.json({error:'Supabase not configured'},{status:503});
  const owner=await isAdmin();
  const {searchParams}=new URL(req.url);
  const id=searchParams.get('id');
  let q=db.from('requests').select(owner?ADMIN_SELECT:PUBLIC_SELECT).order('created_at',{ascending:false});
  if(id)q=q.eq('public_id',id);
  const {data,error}=await q;
  if(error)return NextResponse.json({error:error.message},{status:500});
  const rows=(data||[]).map(r=>({...r,modifications:[...(r.modifications||[])].sort((a,b)=>(a.position||0)-(b.position||0))}));
  return NextResponse.json({requests:rows,admin:owner});
}

export async function POST(req){
  const db=adminDb();
  if(!db)return NextResponse.json({error:'Supabase not configured'},{status:503});
  const b=await req.json();
  if(!b.tank?.slug||!Array.isArray(b.modifications)||!b.modifications.length)return NextResponse.json({error:'Incomplete request'},{status:400});
  if(b.modifications.some(m=>m.requested===''||m.requested==null||!Number.isFinite(Number(m.requested))))return NextResponse.json({error:'Every modification needs a valid numeric requested value.'},{status:400});
  const public_id='VOR-'+crypto.randomUUID().slice(0,8).toUpperCase();
  const {data:r,error}=await db.from('requests').insert({public_id,viewer_name:b.viewerName||null,tank_slug:b.tank.slug,tank_name:b.tank.name,tank_tier:b.tank.tier||null,tank_nation:b.tank.nation||null,tank_type:b.tank.type||null,status:'submitted',context:b.context||null}).select().single();
  if(error)return NextResponse.json({error:error.message},{status:500});
  const mods=b.modifications.map((m,i)=>({request_id:r.id,position:i,stat_key:m.key,current_value:Number(m.current),requested_value:Number(m.requested),unit:m.unit||null,operation:m.operation||'replace',details:m.details||null}));
  const x=await db.from('modifications').insert(mods);
  if(x.error){await db.from('requests').delete().eq('id',r.id);return NextResponse.json({error:x.error.message},{status:500});}
  await db.from('status_history').insert({request_id:r.id,status:'submitted'});
  return NextResponse.json({publicId:public_id,status:'submitted'});
}

export async function PATCH(req){
  if(!(await isAdmin()))return NextResponse.json({error:'Owner authentication required.'},{status:401});
  const db=adminDb();
  if(!db)return NextResponse.json({error:'Supabase not configured'},{status:503});
  const b=await req.json();
  if(!b.id)return NextResponse.json({error:'Missing request id.'},{status:400});
  if(b.status&&!STATUSES.has(b.status))return NextResponse.json({error:'Invalid status.'},{status:400});

  const patch={};
  if(b.status)patch.status=b.status;
  if(Object.prototype.hasOwnProperty.call(b,'internalNotes'))patch.internal_notes=b.internalNotes||null;
  if(Object.prototype.hasOwnProperty.call(b,'context'))patch.context=b.context||null;
  if(Object.prototype.hasOwnProperty.call(b,'viewerName'))patch.viewer_name=b.viewerName||null;

  if(Object.keys(patch).length){
    const {error}=await db.from('requests').update(patch).eq('id',b.id);
    if(error)return NextResponse.json({error:error.message},{status:500});
  }

  if(Array.isArray(b.modifications)){
    if(!b.modifications.length)return NextResponse.json({error:'A request must contain at least one modification.'},{status:400});
    if(b.modifications.some(m=>!String(m.stat_key||'').trim()||m.current_value===''||m.current_value==null||!Number.isFinite(Number(m.current_value))||m.requested_value===''||m.requested_value==null||!Number.isFinite(Number(m.requested_value))))return NextResponse.json({error:'Every modification needs a statistic name and valid numeric values.'},{status:400});
    const del=await db.from('modifications').delete().eq('request_id',b.id);
    if(del.error)return NextResponse.json({error:del.error.message},{status:500});
    const rows=b.modifications.map((m,i)=>({request_id:b.id,position:i,stat_key:m.stat_key,current_value:Number(m.current_value),requested_value:Number(m.requested_value),unit:m.unit||null,operation:m.operation||'replace',details:m.details||null}));
    const ins=await db.from('modifications').insert(rows);
    if(ins.error)return NextResponse.json({error:ins.error.message},{status:500});
  }

  if(b.status)await db.from('status_history').insert({request_id:b.id,status:b.status});
  const {data,error}=await db.from('requests').select(ADMIN_SELECT).eq('id',b.id).single();
  return error?NextResponse.json({error:error.message},{status:500}):NextResponse.json({request:data});
}


export async function DELETE(req){
  if(!(await isAdmin()))return NextResponse.json({error:'Owner authentication required.'},{status:401});
  const db=adminDb();
  if(!db)return NextResponse.json({error:'Supabase not configured'},{status:503});
  const b=await req.json().catch(()=>({}));
  if(!b.id)return NextResponse.json({error:'Missing request id.'},{status:400});
  const {data:row,error:lookupError}=await db.from('requests').select('id,public_id').eq('id',b.id).single();
  if(lookupError)return NextResponse.json({error:lookupError.message},{status:404});
  const {error}=await db.from('requests').delete().eq('id',b.id);
  if(error)return NextResponse.json({error:error.message},{status:500});
  return NextResponse.json({deleted:true,publicId:row.public_id});
}
