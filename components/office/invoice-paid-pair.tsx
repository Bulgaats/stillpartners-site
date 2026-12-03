'use client';
import {useRef,useState,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {markOfficeInvoicePairPaid} from '@/app/actions/invoice-events';
import {invoiceState,type InvoiceEvent} from '@/lib/office/invoice-events';
import type {InvoiceSnapshot} from '@/lib/office/invoice-snapshot';
import {paymentSourceIssues} from '@/lib/office/payment-readiness';

const money=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
export function InvoicePaidPair({items,digest,events,today,onRecorded}:{
 items:InvoiceSnapshot['documents'];digest:string;events:InvoiceEvent[];today:string;onRecorded:(rows:InvoiceEvent[])=>void;
}){
 const candidates=items.flatMap(d=>{
  if(!d.supplierId||!d.invoiceNumber||paymentSourceIssues(d).length)return [];
  const state=invoiceState(d,digest,events);
  const remaining=(d.amountCents??0)-state.paid;
  return remaining>0?[{d,remaining,paid:state.paid}]:[];
 });
 const router=useRouter();
 const [chosen,setChosen]=useState<string[]>([]),[day,setDay]=useState(today),[reference,setReference]=useState(''),[notice,setNotice]=useState(''),[pending,start]=useTransition();
 const request=useRef<{key:string;ids:{id:string;reviewId:string}[]}|null>(null),saving=useRef(false);
 if(candidates.length<2)return null;
 const selected=candidates.filter(x=>chosen.includes(x.d.id));
 const total=selected.reduce((sum,x)=>sum+x.remaining,0);
 function commit(){
  if(selected.length!==2||!day||day>today||saving.current)return;
  const allocations=selected.map(x=>({documentId:x.d.id,amount:x.remaining,expectedPaid:x.paid}));
  const key=JSON.stringify([allocations,digest,day,reference]);
  if(request.current?.key!==key)request.current={key,ids:allocations.map(()=>({id:crypto.randomUUID(),reviewId:crypto.randomUUID()}))};
  const pair=allocations.map((x,i)=>({...x,...request.current!.ids[i]}));
  saving.current=true;
  start(async()=>{try{
   const result=await markOfficeInvoicePairPaid({digest,day,reference,pair});
   setNotice(result.message);
   if(result.ok){onRecorded(result.payments);setChosen([]);router.refresh();}
  }catch{setNotice('Бүртгэлийг баталгаажуулсангүй. Ижил мэдээллээр дахин оролдоно уу.');}
  finally{saving.current=false;}});
 }
 return <details className="ember-panel"><summary>Хоёр инвойс хамт төлснөөр бүртгэх</summary>
  <p className="ember-footnote">Хийсэн нэг шилжүүлгийг хоёр инвойст хуваарилна. Мөнгө шилжүүлэхгүй.</p>
  {candidates.map(({d,remaining})=><label className="office-pair-choice" key={d.id}><input type="checkbox" checked={chosen.includes(d.id)}
   disabled={pending||(chosen.length===2&&!chosen.includes(d.id))}
   onChange={e=>setChosen(xs=>e.target.checked?[...xs,d.id]:xs.filter(x=>x!==d.id))}/>
   {d.invoiceNumber} · {d.workPeriod||'Хугацаа тодорхойгүй'} · {money.format(remaining/100)}</label>)}
  {selected.length===2&&<><p><strong>Нэг шилжүүлгийн дүн: {money.format(total/100)}</strong></p>
   <label>Шилжүүлсэн огноо <input type="date" value={day} max={today} disabled={pending} onChange={e=>setDay(e.target.value)}/></label>
   <label>Гүйлгээний дугаар (заавал биш) <input value={reference} maxLength={500} disabled={pending} onChange={e=>setReference(e.target.value)}/></label>
   <button className="ember-primary" type="button" disabled={pending||!day||day>today} onClick={commit}>{pending?'Хадгалж байна…':'Хоёуланг төлсөн'}</button></>}
  {notice&&<p role="status">{notice}</p>}
 </details>;
}
