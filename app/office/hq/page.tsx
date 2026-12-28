import type {Metadata,Viewport} from 'next';
import {redirect} from 'next/navigation';
import {getSessionProfile} from '@/lib/auth/session';
import {loadHqSummary,hqLoadFailure} from '@/lib/office/hq-summary';
import {HqCommandCenter} from '@/components/office/hq-command-center';
import '@/components/office/hq.css';

export const metadata:Metadata={
 title:'Still Partners HQ',
 robots:{index:false,follow:false},
 manifest:'/office-hq.webmanifest',
 appleWebApp:{capable:true,title:'Still Partners HQ',statusBarStyle:'black-translucent'},
 applicationName:'Still Partners HQ'
};
export const viewport:Viewport={themeColor:'#040b14',width:'device-width',initialScale:1,maximumScale:1,viewportFit:'cover'};
export const dynamic='force-dynamic';
export const maxDuration=60;

export default async function OfficeHqPage({searchParams}:{searchParams:Promise<{pair?:string}>}){
 const session=await getSessionProfile().catch(()=>null);
 const pair=(await searchParams).pair??'';
 const next= /^[a-f0-9]{64}$/.test(pair)?`/office/hq?pair=${pair}`:'/office/hq';
 if(!session)redirect(`/login?next=${encodeURIComponent(next)}`);
 if(session.profile.role!=='admin'||!session.profile.is_active)redirect('/office');
 const summary=await loadHqSummary().catch(()=>hqLoadFailure());
 return <HqCommandCenter initial={summary} pairHash={/^[a-f0-9]{64}$/.test(pair)?pair:''}/>;
}
