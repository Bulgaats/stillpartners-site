import type {Metadata} from 'next';
import {Suspense} from 'react';
import {LiveInvoices} from './live-invoices';
import Link from 'next/link';
import {redirect} from 'next/navigation';
import {loadOfficeFinance} from '@/app/actions/office-finance';
import {getSessionProfile} from '@/lib/auth/session';
import {officeData} from '@/lib/office/data';
import {validDate} from '@/lib/office/foundation';
import {payrunPeriod,upcomingPayday} from '@/lib/office/payrun';
import {getPerthIsoDate} from '@/lib/operations/dates';
import {InvoiceRegister} from '@/components/office/invoice-register';
import '@/components/office/ember.css';

export const metadata:Metadata={title:'Төлбөрийн дэлгэц · Still Partners Office',robots:{index:false,follow:false}};
export const maxDuration=60;
export const dynamic='force-dynamic';

export default async function PayrunPage({searchParams}:{searchParams:Promise<{payday?:string}>}){
 const session=await getSessionProfile();
 if(!session)redirect('/login?next=%2Foffice%2Fpayrun');
 if(session.profile.role!=='admin'||!session.profile.is_active)redirect('/office');
 const params=await searchParams;
 const today=getPerthIsoDate();
 const selected=typeof params.payday==='string'&&validDate(params.payday)?params.payday:upcomingPayday(today);
 const range=payrunPeriod(selected)!;
 const result=await Promise.all([
  officeData(true,range.from,range.to),
  loadOfficeFinance(range.from,range.to,false)
 ]).catch(()=>null);
 return <main className="ember"><div className="ember-shell"><div className="ember-content">
  <nav className="ember-chips" aria-label="Office"><Link className="ember-link" href="/office" prefetch={false}>Office</Link><Link className="ember-link" href="/office/mail?view=invoices" prefetch={false}>Ирсэн инвойс хайх</Link><a className="ember-link" href="#live-invoices">Шинэ баримтууд ↓</a></nav>
  <div className="ember-heading"><p className="eyebrow">STILL PARTNERS / OFFICE</p><h1>Төлбөрийн дэлгэц</h1></div>
  <form className="ember-panel" action="/office/payrun"><label>Цалин тавих өдөр <input type="date" name="payday" defaultValue={selected} required/></label><button type="submit" className="ember-primary">Мөчлөг нээх</button></form>
  {!result?<section className="ember-panel" role="alert"><p>Бүртгэл ачаалагдсангүй. Энэ нь төлбөргүй гэсэн үг биш.</p><a className="ember-link" href={'/office/payrun?payday='+encodeURIComponent(selected)}>Дахин унших</a></section>:<InvoiceRegister key={selected} data={result[0]} snapshot={result[1].snapshot} events={result[1].invoiceEvents} today={today} sync={result[1].macSync} dedicatedPayrun/>}
 {result&&<Suspense fallback={<section className="ember-panel"><p role="status">Ажлын Gmail-ээс шинэ инвойс шалгаж байна…</p></section>}><LiveInvoices owner={session.userId} from={range.from} to={range.to} today={today} payday={selected} snapshot={result[1].snapshot}/></Suspense>}
 </div></div></main>;
}
