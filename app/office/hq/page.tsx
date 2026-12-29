import type {Metadata,Viewport} from 'next';
import {redirect} from 'next/navigation';
import {getSessionProfile} from '@/lib/auth/session';
import {canAccessOperations} from '@/lib/auth/roles';
import {loadHqSummary,hqLoadFailure} from '@/lib/office/hq-summary';
import {hqLoginNext,parseHqSearch,searchParamsFromRecord} from '@/lib/office/hq-workspace';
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

export default async function OfficeHqPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const query=await searchParams;
 const params=searchParamsFromRecord(query);
 const pair=typeof query.pair==='string'?query.pair:'';
 const session=await getSessionProfile().catch(()=>null);
 const next=hqLoginNext(params,/^[a-f0-9]{64}$/.test(pair)?pair:'');
 if(!session)redirect(`/login?next=${encodeURIComponent(next)}`);
 if(!canAccessOperations(session.profile.role)||!session.profile.is_active)redirect('/login');
 const summary=await loadHqSummary().catch(()=>hqLoadFailure());
 return <HqCommandCenter initial={summary} pairHash={/^[a-f0-9]{64}$/.test(pair)?pair:''} initialLocation={parseHqSearch(params)}/>;
}
