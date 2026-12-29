'use client';
import {useEffect,useState} from 'react';
import {listHistoricalSettlements,settleHistoricalInvoices,type HistoricalSettlementRow} from '@/app/actions/hq-settlement';

export function HqHistoricalSettlement({onSettled}:{onSettled?:()=>void}){
 const [rows,setRows]=useState<HistoricalSettlementRow[]|null>(null);
 const [error,setError]=useState('');
 const [preview,setPreview]=useState<HistoricalSettlementRow[]|null>(null);
 const [confirm,setConfirm]=useState(false);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState('');

 async function refresh(){
  const result=await listHistoricalSettlements();
  if(!result.ok){setError(result.message);setRows([]);return;}
  setError('');
  setRows(result.rows);
 }

 useEffect(()=>{void refresh();},[]);

 async function settle(keys:string[]){
  if(!confirm||busy)return;
  setBusy(true);setNotice('');
  try{
   const result=await settleHistoricalInvoices({keys,confirm:true});
   setNotice(result.message);
   if(result.ok){setPreview(null);setConfirm(false);await refresh();onSettled?.();}
  }catch{
   setNotice('Тэмдэглэл баталгаажсангүй. Дахин оролдоно уу.');
  }finally{setBusy(false);}
 }

 if(rows===null)return <p className="hq-empty">Түүхэн бүртгэл уншиж байна…</p>;
 return <section className="hq-system">
  <h3>Түүхэн төлбөр тэмдэглэх</h3>
  <p className="hq-summary">Эдгээр нь хуучин бүртгэл. Төлөгдөөгүй гэсэн дохио биш. Эзэмшигч баталсны дараа л төлөгдсөн гэж тэмдэглэнэ. Банкны шилжүүлэг хийхгүй, шинэ дүн зохиохгүй.</p>
  {error&&<p className="hq-error" role="alert">{error}</p>}
  {notice&&<p className="hq-calm">{notice}</p>}
  {!rows.length&&<p className="hq-empty">Тэмдэглэх түүхэн бүртгэл алга.</p>}
  {rows.map(row=><article className="hq-record" key={row.key}>
   <strong>{row.name} · {row.invoiceNumber}</strong>
   <p>{row.period} · {row.status} · {row.amountLabel}</p>
   <button type="button" disabled={busy} onClick={()=>{setPreview([row]);setConfirm(false);}}>Төлөгдсөн гэж тэмдэглэх</button>
  </article>)}
  {rows.length>1&&<button type="button" className="hq-main" disabled={busy} onClick={()=>{setPreview(rows);setConfirm(false);}}>Бүгдийг жагсааж тэмдэглэх</button>}
  {preview&&<div className="hq-system">
   <p>Дараах {preview.length} бүртгэлийг төлөгдсөн гэж тэмдэглэх үү?</p>
   {preview.map(row=><p key={row.key}>{row.name} · {row.invoiceNumber} · {row.period} · {row.amountLabel}</p>)}
   <label><input type="checkbox" checked={confirm} onChange={event=>setConfirm(event.target.checked)}/> Би эдгээрийг төлөгдсөн гэж баталж байна. Банкны шинэ шилжүүлэг хийхгүй.</label>
   <button type="button" className="hq-main" disabled={!confirm||busy} onClick={()=>void settle(preview.map(row=>row.key))}>Баталгаажуулж тэмдэглэх</button>
   <button type="button" disabled={busy} onClick={()=>{setPreview(null);setConfirm(false);}}>Болих</button>
  </div>}
 </section>;
}
