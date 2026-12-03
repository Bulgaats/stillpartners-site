import {inspectHostedIntake} from '@/lib/office/hosted-intake';
import type {InvoiceSnapshot} from '@/lib/office/invoice-snapshot';
import {IntakeTabs} from './intake-tabs';

export async function LiveInvoices({owner,from,to,today,payday,snapshot}:{owner:string;from:string;to:string;today:string;payday:string;snapshot:InvoiceSnapshot|null}){
 const result=await inspectHostedIntake(owner,from,to,today,snapshot).catch(()=>null);
 if(!result)return <section id="live-invoices" className="ember-panel"><h2>Ажлын Gmail-ээс шинэ инвойс</h2><p>Ажлын Gmail-ийг одоо шалгаж чадсангүй. Хадгалсан бүртгэл хэвээр.</p><a href={'/office/payrun?payday='+encodeURIComponent(payday)+'#live-invoices'}>Дахин татах</a></section>;
 return <section id="live-invoices" className="ember-panel"><h2>Ажлын Gmail-ээс шинэ инвойс</h2>
  <p className="ember-footnote">Бүртгэлтэй тулгасан шинэ баримтууд. Энэ жагсаалт төлбөрийн төлөвийг өөрчлөхгүй.</p>
  {(result.partial||result.failures>0)&&<p role="status">Gmail-ийн шалгалт бүрэн биш. {result.failures?result.failures+' имэйл уншигдаагүй. ':''}Бүх инвойсыг шалгасан гэж үзэхгүй.</p>}
  <IntakeTabs rows={result.rows} checkedAt={result.checkedAt} payday={payday}/>
 </section>;
}
