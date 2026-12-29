import type {Metadata} from 'next';
import {redirect} from 'next/navigation';
import {legacyRedirectHref} from '@/lib/office/hq-workspace';

export const metadata:Metadata={title:'Төлбөрийн дэлгэц · Still Partners Office',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';

export default async function PayrunPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 redirect(legacyRedirectHref('/office/payrun',await searchParams));
}
