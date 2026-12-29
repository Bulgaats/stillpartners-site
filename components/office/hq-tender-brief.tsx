'use client';
import type {ReactNode} from 'react';
import {formatPerth} from '@/lib/office/hq-types';
import {latestRankedTenderAt,workStatusLabel,type HqRankedTender} from '@/lib/office/hq-tenders';
import {HqDecisionActions} from './hq-decision-actions';

function DetailLine({label,text,urls}:{label:string|null;text:string;urls:string[]}){
 if(!label)return <p className="hq-tender-line">{text}</p>;
 if(label==='Холбоос:'&&urls.length){
  const parts=text.split(/(https?:\/\/[^\s]+)/g);
  return <p className="hq-tender-line"><strong>{label}</strong> {parts.map((part,index)=>urls.includes(part)?<a key={part+index} href={part} target="_blank" rel="noreferrer">{part}</a>:part)}</p>;
 }
 return <p className="hq-tender-line"><strong>{label}</strong> {text}</p>;
}

export function HqTenderBrief({items,busy,onBack,onDecide,toolbar}:{items:HqRankedTender[];busy?:boolean;onBack:()=>void;onDecide:(id:string,decision:'approved'|'rejected')=>void;toolbar?:ReactNode}){
 const latest=latestRankedTenderAt(items);
 return <section className="hq-tender-brief">
  <div className="hq-command-row">
   <button type="button" className="hq-tender-back" onClick={onBack}>← Буцах</button>
   {toolbar}
  </div>
  <h3>Борлуулалтын агентын танилцуулга — тендерийн боломжууд</h3>
  <p className="hq-summary">Бид толгой тендерт шууд орохгүй — үнэ авч буй барилгачдад ган арматурын угсралтын үнэ өгнө. Эрэмбэ: манайд хамгийн тохирохоос эхлэн.</p>
  {latest&&<small>Шинэчилсэн · {formatPerth(latest)}</small>}
  {items.length?items.map(item=><article className="hq-tender-card" key={item.item.id}>
   <div className="hq-tender-rank">{item.rank}</div>
   <div>
    <strong>{item.title}</strong>
    <span className="hq-status">{workStatusLabel(item.item.status)}</span>
    <div className="hq-tender-detail">{item.lines.map((line,index)=><DetailLine key={index} {...line}/>)}</div>
    {item.decision&&<HqDecisionActions id={item.decision.id} busy={busy} onDecide={onDecide}/>}
   </div>
  </article>):<p className="hq-empty">Эрэмбэлсэн тендерийн танилцуулга хараахан нийтлэгдээгүй.</p>}
 </section>;
}
