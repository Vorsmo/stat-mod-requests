import {NextResponse} from 'next/server';
import {cookies} from 'next/headers';
import {ADMIN_COOKIE,adminKey,isAdmin,safeEqual,sessionToken} from '../../../../lib/adminAuth';

export async function GET(){
  return NextResponse.json({authenticated:await isAdmin(),configured:Boolean(adminKey())});
}

export async function POST(req){
  const configured=adminKey();
  if(!configured) return NextResponse.json({error:'Owner key is not configured on the server.'},{status:503});
  const body=await req.json().catch(()=>({}));
  if(!safeEqual(body.key,configured)) return NextResponse.json({error:'Invalid owner key.'},{status:401});
  const store=await cookies();
  store.set(ADMIN_COOKIE,sessionToken(),{
    httpOnly:true,
    sameSite:'strict',
    secure:process.env.NODE_ENV==='production',
    path:'/',
    maxAge:60*60*8
  });
  return NextResponse.json({authenticated:true});
}

export async function DELETE(){
  const store=await cookies();
  store.set(ADMIN_COOKIE,'',{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',path:'/',maxAge:0});
  return NextResponse.json({authenticated:false});
}
