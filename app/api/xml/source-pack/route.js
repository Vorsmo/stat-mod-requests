import {NextResponse} from 'next/server';
import {isAdmin} from '../../../../lib/adminAuth';
import {xmlDatasetStatus} from '../../../../lib/builtinXml';

export const runtime='nodejs';
export async function GET(){
  if(!(await isAdmin()))return NextResponse.json({error:'Owner authentication required.'},{status:401});
  return NextResponse.json(xmlDatasetStatus());
}
export async function POST(){return NextResponse.json({error:'Manual XML imports are disabled. This build uses the bundled WoT XML database.'},{status:405});}
export async function DELETE(){return NextResponse.json({error:'The built-in WoT XML database cannot be deleted from the owner panel.'},{status:405});}
