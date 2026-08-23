import {createHash, timingSafeEqual} from 'crypto';
import {cookies} from 'next/headers';

export const ADMIN_COOKIE='vorsmo_owner_session';
const SESSION_SALT='vorsmo-wot-owner-v1';

export function adminKey(){
  return process.env.ADMIN_KEY || process.env.ADMIN_PIN || '';
}

export function sessionToken(){
  const key=adminKey();
  if(!key) return '';
  return createHash('sha256').update(`${SESSION_SALT}:${key}`).digest('hex');
}

export function safeEqual(a,b){
  const aa=Buffer.from(String(a||''));
  const bb=Buffer.from(String(b||''));
  if(aa.length!==bb.length) return false;
  return timingSafeEqual(aa,bb);
}

export async function isAdmin(){
  const expected=sessionToken();
  if(!expected) return false;
  const store=await cookies();
  return safeEqual(store.get(ADMIN_COOKIE)?.value,expected);
}
