import { NextResponse } from 'next/server'; import { tankDirectory } from '../../../lib/tanksgg';
export const dynamic='force-dynamic';
export const maxDuration=45;
export async function GET(){try{return NextResponse.json({tanks:await tankDirectory(),source:'tanks.gg canonical'});}catch(e){return NextResponse.json({error:e.message,tanks:[]},{status:502})}}
