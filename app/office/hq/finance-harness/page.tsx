import {notFound} from 'next/navigation';
import {HqCommandCenter} from '@/components/office/hq-command-center';
import {hqSyntheticAllowed} from '@/lib/office/hq-store';
import {emptyHqBoard} from '@/lib/office/hq-board';
import {hqCapability} from '@/lib/office/hq-capability';
import {emptyHqSummary} from '@/lib/office/hq-types';
import '@/components/office/hq.css';

export const dynamic='force-dynamic';

export default function HqFinanceHarnessPage(){
 if(!hqSyntheticAllowed())notFound();
 const summary=emptyHqSummary('2026-12-29','2026-12-29T04:13:00.000Z');
 summary.unavailable=[];
 summary.rooms.finance.summary='Синтетик шалгалт. 2026-12-29-ээс өмнөх инвойс төлөгдсөн түүх.';
 summary.rooms.finance.count=1;
 summary.rooms.finance.warn=true;
 summary.rooms.finance.metrics=[
  {label:'Ирсэн, төлөгдөөгүй',value:'1',hint:'14 хоногийн мөчлөг'},
  {label:'Нэг удаагийн төлбөр',value:'0',hint:'14 хоногийн мөчлөгөөс тусдаа'},
  {label:'Төлбөр баталгаажаагүй',value:'0',hint:'Зөвхөн 2026-12-29-ээс хойш ирсэн инвойс'},
  {label:'Хянаагүй инвойс имэйл',value:'0'}
 ];
 summary.rooms.finance.records=[{id:'exception',title:'14 хоногийн гэрээт инвойс EXAMPLE-OPEN',detail:'submitted · одоогийн мөчлөг · төлбөр бүртгэгдээгүй',at:'2026-12-18T00:00:00.000Z'}];
 return <HqCommandCenter initial={summary} initialLocation={{room:'finance',workspace:null}} harness={{summary,board:emptyHqBoard(hqCapability({NODE_ENV:'test'}))}}/>;
}
