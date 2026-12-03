'use client';
import {useState,useTransition} from 'react';
import {getInvoiceBankEvidence} from '@/app/actions/office-bank-evidence';
import type {BankEvidence} from '@/lib/office/bank-evidence';

const messages={
 match:'Инвойс дээрх BSB, дансны дугаар Office-д бүртгэлтэй данстай таарч байна.',
 different:'Дансны мэдээлэл зөрүүтэй. Шилжүүлэхээс өмнө баталгаатай сувгаар шалгана уу.',
 'registered-only':'Зөвхөн Office-д бүртгэлтэй данс олдлоо. Эх инвойстой тулгана уу.',
 'invoice-only':'Зөвхөн инвойс дээрх данс олдлоо. Шилжүүлэхийн өмнө баталгаажуулна уу.',
 missing:'Тулгах данс олдсонгүй. Эх инвойсыг нээгээрэй.',
};
export function InvoiceBankDetails({id,digest}:{id:string;digest:string}){
 const [data,setData]=useState<BankEvidence|null>(null),[error,setError]=useState(''),[busy,start]=useTransition();
 return <div className="ember-footnote"><button type="button" className="ember-link" disabled={busy} onClick={()=>start(async()=>{
  setError('');try{setData(await getInvoiceBankEvidence(id,digest));}catch{setData(null);setError('Дансны мэдээлэл уншигдсангүй. Дахин шалгана уу.');}
 })}>{busy?'Тулгаж байна…':'Дансны мэдээлэл харах'}</button>
 {error&&<p role="alert">{error}</p>}
 {data&&<section><p role="status">{messages[data.status]}</p>{data.status!=='different'&&(data.registered??data.printed)&&(()=>{
  const x=(data.registered??data.printed)!;
  return <p>{x.payee&&<>{x.payee} · </>}BSB <strong>{x.bsb}</strong> · Данс <strong>{x.account}</strong></p>;
 })()}</section>}
 </div>;
}
