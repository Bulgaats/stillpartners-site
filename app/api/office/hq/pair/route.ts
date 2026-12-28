import {NextResponse} from 'next/server';
import {z} from 'zod';
import {getSessionProfile} from '@/lib/auth/session';
import {pairHqBridge,revokeHqBridge} from '@/lib/office/hq-runtime';
import {HQ_PAIR_HASH} from '@/lib/office/hq-bridge-auth';
import {HqStorageError} from '@/lib/office/hq-store';

export const dynamic='force-dynamic';

async function admin(){
 const session=await getSessionProfile().catch(()=>null);
 if(!session)return {error:NextResponse.json({error:'Sign in required'},{status:401,headers:{'Cache-Control':'no-store'}})};
 if(session.profile.role!=='admin'||!session.profile.is_active)return {error:NextResponse.json({error:'Finance admin required'},{status:403,headers:{'Cache-Control':'no-store'}})};
 return {session};
}

const bodySchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('pair'),hash:z.string().regex(HQ_PAIR_HASH)}),
 z.object({action:z.literal('revoke')})
]);

export async function POST(request:Request){
 if(request.headers.get('origin')!==new URL(request.url).origin)return NextResponse.json({error:'Invalid origin'},{status:403});
 const auth=await admin();
 if(auth.error)return auth.error;
 const parsed=bodySchema.safeParse(await request.json().catch(()=>null));
 if(!parsed.success)return NextResponse.json({error:'Invalid pairing request'},{status:400});
 try{
  if(parsed.data.action==='revoke')return NextResponse.json(await revokeHqBridge(),{headers:{'Cache-Control':'no-store'}});
  return NextResponse.json(await pairHqBridge(parsed.data.hash,auth.session.userId),{headers:{'Cache-Control':'no-store'}});
 }catch(error){
  const message=error instanceof Error?error.message:'Pairing failed';
  return NextResponse.json({error:message},{status:error instanceof HqStorageError?503:400,headers:{'Cache-Control':'no-store'}});
 }
}
