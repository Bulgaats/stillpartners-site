import {notFound} from 'next/navigation';
import {HqCommandCenter} from '@/components/office/hq-command-center';
import {hqSyntheticAllowed} from '@/lib/office/hq-store';
import {hqTenderHarnessBoard,hqTenderHarnessSummary} from '@/lib/office/hq-tender-harness';
import '@/components/office/hq.css';

export const dynamic='force-dynamic';

export default function HqTenderHarnessPage(){
 if(!hqSyntheticAllowed())notFound();
 const summary=hqTenderHarnessSummary();
 return <HqCommandCenter initial={summary} harness={{summary,board:hqTenderHarnessBoard(),openSalesBrief:true}}/>;
}
