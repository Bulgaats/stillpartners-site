import {redirect} from 'next/navigation';
import {legacyRedirectHref} from '@/lib/office/hq-workspace';

export default async function OperationsPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 redirect(legacyRedirectHref('/operations',await searchParams));
}
