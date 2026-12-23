import {NextResponse} from 'next/server';
import {getSessionProfile} from '@/lib/auth/session';
import {loadTenderSnapshot,saveTenderSnapshot} from '@/lib/office/tenders/store';
import {runTenderScan} from '@/lib/office/tenders/scan';

export const dynamic='force-dynamic';
export const maxDuration=120;

async function adminSession(){
 const s=await getSessionProfile().catch(()=>null);
 return !!s&&s.profile.role==='admin'&&s.profile.is_active;
}

export async function GET(){
 if(!await adminSession())return NextResponse.json({error:'Not authorised'},{status:401});
 const loaded=await loadTenderSnapshot();
 return NextResponse.json(loaded,{headers:{'Cache-Control':'no-store'}});
}

export async function POST(){
 if(!await adminSession())return NextResponse.json({error:'Not authorised'},{status:401});
 const loaded=await loadTenderSnapshot();
 const snapshot=await runTenderScan({previous:loaded.snapshot});
 const saved=await saveTenderSnapshot(snapshot);
 return NextResponse.json({snapshot,storage:saved?'stored':loaded.storage,saved,note:saved?undefined:'The scan ran, but the result could not be saved to storage, so it will not persist.'},{headers:{'Cache-Control':'no-store'}});
}
