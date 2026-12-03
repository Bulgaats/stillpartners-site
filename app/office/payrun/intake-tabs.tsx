'use client';
import {useState,useTransition} from 'react';
import {pullWorkInvoices} from '@/app/actions/office-intake';
import {useRouter} from 'next/navigation';
import type {Candidate} from '@/lib/office/hosted-intake';

const label={cycle:'Энэ мөчлөг',later:'Мөчлөгөөс хойш',review:'Бусад / Шалгах'} as const;
const money=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
export function IntakeTabs({rows,checkedAt,payday}:{rows:Candidate[];checkedAt:string;payday:string}){
 const router=useRouter();
 const [view,setView]=useState<keyof typeof label>('cycle');
 const [pending,start]=useTransition();
 const [notice,setNotice]=useState('');
 const bucket=(x:Candidate)=>x.bucket==='cycle'||x.bucket==='later'?x.bucket:'review';
 const visible=rows.filter(x=>bucket(x)===view);
 return <>
  <button type="button" className="ember-primary" disabled={pending}
   onClick={()=>start(async()=>{try{const r=await pullWorkInvoices(payday);setNotice(r.message);router.refresh();}catch{setNotice('Имэйлийг татаж чадсангүй. Дахин оролдоно уу.');}})}>
   {pending?'Шинэ имэйл татаж байна…':'Шинэ имэйл татах'}
  </button>
  {notice&&<p role="status">{notice}</p>}
  <p className="ember-footnote" aria-live="polite">Сүүлд шалгасан: {new Date(checkedAt).toLocaleString('en-AU',{timeZone:'Australia/Perth'})} (Перт)</p>
  <div className="office-payment-sections" role="group" aria-label="Шинэ инвойсын хугацаа">
   {(Object.keys(label) as (keyof typeof label)[]).map(key=><button key={key} type="button" onClick={()=>setView(key)} aria-pressed={key===view}>{label[key]} · {rows.filter(x=>bucket(x)===key).length}</button>)}
  </div>
  {!visible.length&&<p>Энэ ангилалд шинэ баримт илрээгүй.</p>}
  {visible.map(x=><details key={x.key} className="ember-person">
   <summary><strong>{x.claim?.issuer??x.filename}</strong>{x.claim&&' · '+money.format(x.claim.cents/100)}</summary>
   {x.claim&&<p>{x.claim.number} · {x.claim.from} – {x.claim.to}</p>}
   <p>{x.reason}</p><a className="ember-link" target="_blank" rel="noreferrer" href={x.source}>Эх имэйл ↗</a>
  </details>)}
 </>;
}
