import type {Metadata,Viewport} from 'next';
import {redirect} from 'next/navigation';
import {legacyRedirectHref} from '@/lib/office/hq-workspace';

export const metadata:Metadata={title:'Still Partners Office',manifest:'/office.webmanifest',appleWebApp:{capable:true,title:'SP Office',statusBarStyle:'black-translucent'}};
export const viewport:Viewport={themeColor:'#0c0e11',width:'device-width',initialScale:1};
export const dynamic='force-dynamic';

export default async function OfficePage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 redirect(legacyRedirectHref('/office',await searchParams));
}
