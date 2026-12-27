import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {getSessionProfile} from '@/lib/auth/session';
import {loadHqSummary,hqLoadFailure} from '@/lib/office/hq-summary';
import {HqCommandCenter} from '@/components/office/hq-command-center';
import '@/components/office/hq.css';

export const metadata:Metadata={title:'Digital Office · Still Partners',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export const maxDuration=60;

export default async function OfficeHqPage(){
 const session=await getSessionProfile().catch(()=>null);
 if(!session)redirect('/login?next=%2Foffice%2Fhq');
 if(session.profile.role!=='admin'||!session.profile.is_active)redirect('/office');
 const summary=await loadHqSummary().catch(()=>hqLoadFailure());
 return <HqCommandCenter initial={summary}/>;
}
