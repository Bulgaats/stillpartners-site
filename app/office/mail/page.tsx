import {redirect} from 'next/navigation';
import {legacyRedirectHref} from '@/lib/office/hq-workspace';

export const dynamic='force-dynamic';

export default async function MailPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 redirect(legacyRedirectHref('/office/mail',await searchParams));
}
