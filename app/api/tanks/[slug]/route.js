import { NextResponse } from 'next/server';
import { tankProfile } from '../../../../lib/tanksgg';
import { adminDb } from '../../../../lib/supabase';
export const dynamic='force-dynamic';
export const maxDuration=45;

export async function GET(req,{params}){
  const {slug}=await params; const db=adminDb();
  if(db){
    const {data}=await db.from('tank_profiles').select('*').eq('slug',slug).gt('fetched_at',new Date(Date.now()-7*864e5).toISOString()).maybeSingle();
    if(data?.profile?.verified)return NextResponse.json({...data.profile,cache:true});
  }
  try{
    const p=await tankProfile(slug);
    if(!p.verified)return NextResponse.json({...p,error:'Exact tanks.gg profile could not be verified.'},{status:422});
    if(db)await db.from('tank_profiles').upsert({slug,profile:p,fetched_at:new Date().toISOString()});
    return NextResponse.json(p);
  }catch(e){return NextResponse.json({error:e.message||'Unable to load tanks.gg profile'},{status:502})}
}
