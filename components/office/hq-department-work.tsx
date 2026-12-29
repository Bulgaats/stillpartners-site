'use client';
import {Suspense,useCallback,useEffect,useMemo,useRef,useState,useTransition,type FormEvent,type MouseEvent,type ReactNode} from 'react';
import {loadHqLiveInvoices,loadHqWorkspaceBundle,type HqWorkspaceBundle} from '@/app/actions/hq-workspace';
import {type OfficeResult} from '@/app/actions/office';
import type {OperationsActionResult} from '@/app/actions/operations';
import {DailyBoard} from './daily-board';
import {PlanAttention,SitePlans} from './site-plans';
import {LocationsPanel,ClientInvoiceHistory} from './company-management';
import {Contacts,History,Rates} from './office-workspace';
import {InvoiceRegister} from './invoice-register';
import {ClientDrafts} from './client-drafts';
import {DocumentCatalog} from './document-catalog';
import {CompanyRecords} from './company-records';
import {WorkMail} from './work-mail';
import {InvoiceReconciliation} from './invoice-reconciliation';
import {IntakeTabs} from '@/app/office/payrun/intake-tabs';
import {HqDecisionActions} from './hq-decision-actions';
import {HqTenderBrief} from './hq-tender-brief';
import {isBaselineArchivedSnapshot} from '@/lib/office/invoice-baseline';
import {invoicePaymentSection,invoiceState} from '@/lib/office/invoice-events';
import {snapshotNeedsPaymentReview,type HqSummary} from '@/lib/office/hq-types';
import {billingTonnes,formatHqNumber} from '@/lib/office/hq-types';
import {HQ_WORK_VIEWS,hqViewLabel,legacyOfficeTarget,type HqWorkspaceTarget,type HqWorkRoom} from '@/lib/office/hq-workspace';
import {upcomingPayday} from '@/lib/office/payrun';
import type {HqBoard} from '@/lib/office/hq-board';
import type {HqRankedTender} from '@/lib/office/hq-tenders';
import './ember.css';

const FOLDERS=[
 {id:'Company',label:'Компани'},
 {id:'HR',label:'Хүний нөөц'},
 {id:'Operations',label:'Үйл ажиллагаа'},
 {id:'Finance',label:'Санхүү'}
] as const;

const money=(cents:number|null)=>cents===null?'Дүн тодорхойгүй':new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'}).format(cents/100);

function needsBundle(target:HqWorkspaceTarget){
 if(target.room==='ops')return true;
 if(target.room==='hr')return target.view==='roster'||target.view==='documents';
 if(target.room==='finance')return target.view==='payrun'||target.view==='clients'||target.view==='rates';
 if(target.room==='archive')return target.view!=='mail';
 if(target.room==='audit')return target.view!=='findings';
 return false;
}

function needsMail(target:HqWorkspaceTarget){
 return target.room==='hr'&&target.view==='connections'||target.room==='finance'&&target.view==='incoming'||target.room==='archive'&&target.view==='mail'||target.room==='audit'&&target.view==='diagnostics';
}

export function HqDepartmentWork({
 target,summary,board,rankedTenders,busy,harness,auditSlot,onBack,onOpen,onDecide,onRefreshTenders
}:{
 target:HqWorkspaceTarget;
 summary:HqSummary;
 board:HqBoard|null;
 rankedTenders:HqRankedTender[];
 busy?:boolean;
 harness?:boolean;
 auditSlot?:ReactNode;
 onBack:()=>void;
 onOpen:(next:HqWorkspaceTarget)=>void;
 onDecide:(id:string,decision:'approved'|'rejected')=>void;
 onRefreshTenders:()=>void;
}){
 const [bundle,setBundle]=useState<HqWorkspaceBundle|null>(null);
 const [loadError,setLoadError]=useState('');
 const [loading,setLoading]=useState(false);
 type LiveInvoices=Extract<Awaited<ReturnType<typeof loadHqLiveInvoices>>,{ok:true}>;
 const [intake,setIntake]=useState<LiveInvoices|null|'failed'>(null);
 const [pending,start]=useTransition();
 const [notice,setNotice]=useState<OfficeResult|null>(null);
 const [planDate,setPlanDate]=useState<{day:string;nonce:number}|null>(target.date?{day:target.date,nonce:0}:null);
 const loadedKey=useRef('');
 const room=summary.rooms[target.room];
 const views=HQ_WORK_VIEWS[target.room];
 const payday=target.payday||upcomingPayday(summary.today);

 const rangeKey=[target.from??'',target.to??'',target.payday??''].join('|');
 const reload=useCallback(async()=>{
  if(harness)return;
  const key=rangeKey;
  setLoading(true);setLoadError('');
  try{
   const next=await loadHqWorkspaceBundle({from:target.from,to:target.to,payday:target.payday});
   loadedKey.current=key;
   setBundle(next);
  }catch{
   loadedKey.current='';
   setLoadError('Албаны бүртгэл ачаалагдсангүй. Дахин оролдоно уу.');
  }finally{setLoading(false);}
 },[harness,rangeKey,target.from,target.payday,target.to]);

 useEffect(()=>{
  if(harness||(!needsBundle(target)&&!needsMail(target)))return;
  if(loadedKey.current===rangeKey)return;
  void reload();
 },[harness,rangeKey,reload,target]);

 useEffect(()=>{
  if(harness||target.room!=='finance'||target.view!=='payrun'||!bundle?.finance)return;
  let alive=true;
  setIntake(null);
  void loadHqLiveInvoices(payday).then(result=>{
   if(!alive)return;
   setIntake(result.ok?result:'failed');
  }).catch(()=>{if(alive)setIntake('failed');});
  return()=>{alive=false;};
 },[bundle,harness,payday,target.room,target.view]);

 useEffect(()=>{
  if(target.date)setPlanDate({day:target.date,nonce:Date.now()});
 },[target.date]);

 const run=(action:()=>Promise<OfficeResult>)=>start(async()=>{
  try{const result=await action();setNotice(result);if(result.ok)await reload();}
  catch{setNotice({ok:false,message:'Хадгалж чадсангүй. Дахин оролдоно уу.'});}
 });
 const runManagement=(action:()=>Promise<OperationsActionResult>)=>run(async()=>{
  const result=await action();
  return {ok:result.ok,message:result.message??result.error??(result.ok?'Хадгаллаа.':'Хадгалж чадсангүй.')};
 });

 function interceptClick(event:MouseEvent<HTMLDivElement>){
  const anchor=(event.target as HTMLElement).closest('a');
  if(!anchor||anchor.target==='_blank')return;
  const href=anchor.getAttribute('href');
  if(!href||href.startsWith('#')||href.startsWith('/api/'))return;
  let url:URL;
  try{url=new URL(anchor.href,window.location.origin);}catch{return;}
  if(url.origin!==window.location.origin)return;
  const next=legacyOfficeTarget(url.pathname,url.searchParams);
  if(!next)return;
  event.preventDefault();
  onOpen(next);
 }
 function interceptSubmit(event:FormEvent<HTMLDivElement>){
  const form=event.target;
  if(!(form instanceof HTMLFormElement))return;
  const action=form.getAttribute('action');
  if(!action||action.startsWith('/api/'))return;
  const url=new URL(action,window.location.origin);
  if(url.origin!==window.location.origin)return;
  const params=new URLSearchParams(url.search);
  const data=new FormData(form);
  for(const [key,value] of data.entries())if(typeof value==='string')params.set(key,value);
  const next=legacyOfficeTarget(url.pathname,params);
  if(!next)return;
  event.preventDefault();
  onOpen(next);
 }

 const inductionWarnings=summary.rooms.hr.records.filter(item=>item.title.startsWith('Индукц'));
 const hours=bundle?bundle.data.entries.reduce((sum,entry)=>sum+entry.actualHours,0):0;
 const paymentDecisions=(board?.decisions??[]).filter(item=>item.status==='pending'&&(item.action==='payment'||/инвойс|төлбөр|invoice|pay/i.test(`${item.title} ${item.detail} ${item.target}`)));
 const paidDocs=useMemo(()=>{
  if(!bundle?.snapshot)return [];
  return bundle.snapshot.documents.filter(doc=>isBaselineArchivedSnapshot(doc)||invoicePaymentSection(doc,bundle.snapshot!.sourceDigest,bundle.invoiceEvents)==='paid');
 },[bundle]);
 const reviewDocs=useMemo(()=>{
  if(!bundle?.snapshot)return [];
  return bundle.snapshot.documents.filter(doc=>!isBaselineArchivedSnapshot(doc)&&snapshotNeedsPaymentReview(invoiceState(doc,bundle.snapshot!.sourceDigest,bundle.invoiceEvents).status));
 },[bundle]);

 const showBundle=needsBundle(target)||needsMail(target);

 return <div className="hq-work" onClickCapture={interceptClick} onSubmitCapture={interceptSubmit}>
  {target.view!=='tenders'&&<>
   <button type="button" className="hq-tender-back" onClick={onBack}>← Буцах</button>
   <h3>{room.label}</h3>
   <p className="hq-summary">{hqViewLabel(target.room,target.view)}</p>
   <div className="hq-command-row hq-work-tabs">
    {views.map(item=><button key={item.id} type="button" aria-pressed={item.id===target.view} onClick={()=>onOpen({...target,room:target.room,view:item.id})}>{item.label}</button>)}
   </div>
  </>}
  {notice&&<p className={notice.ok?'hq-calm':'hq-error'} role="status">{notice.message}</p>}
  {loadError&&<p className="hq-error" role="alert">{loadError} <button type="button" onClick={()=>void reload()}>Дахин унших</button></p>}
  {showBundle&&loading&&!bundle&&<p className="hq-empty" role="status">Албаны бүртгэл уншиж байна…</p>}
  {harness&&target.view!=='tenders'&&<p className="hq-empty">Энэ туршилтын самбар зөвхөн тендерийн танилцуулгыг харуулна.</p>}

  {target.room==='sales'&&target.view==='tenders'&&<HqTenderBrief items={rankedTenders} busy={busy} onBack={onBack} onDecide={onDecide} toolbar={<button type="button" disabled={busy||harness} onClick={onRefreshTenders}>Скан шинэчлэх</button>}/>}

  {target.room==='ceo'&&target.view==='departments'&&<section>
   <p className="hq-summary">Алба сонгоход тухайн өрөө болон ажлын самбар энд нээгдэнэ.</p>
   {(['ops','finance','hr','sales','archive','audit'] as HqWorkRoom[]).map(id=><button key={id} type="button" className="hq-main" onClick={()=>onOpen({room:id,view:HQ_WORK_VIEWS[id][0].id})}>{summary.rooms[id].label}</button>)}
  </section>}

  {target.room==='ops'&&bundle&&<>
   <div className="hq-metrics">
    <article><small>Сүүлийн цаг</small><strong>{formatHqNumber(hours,2)}</strong></article>
    <article><small>Тооцооны тонн</small><strong>{formatHqNumber(billingTonnes(hours),2)} t</strong></article>
    <article><small>Идэвхтэй талбай</small><strong>{formatHqNumber(bundle.data.projects.filter(item=>item.active).length)}</strong></article>
    <article><small>Бүртгэл</small><strong>{formatHqNumber(bundle.data.entries.length)}</strong></article>
   </div>
   {inductionWarnings.length>0&&<section className="hq-system">
    <h3>Талбайн индукцийн анхааруулга</h3>
    {inductionWarnings.map(item=><article className="hq-record" key={item.id}><strong>{item.title}</strong><p>{item.detail}</p></article>)}
    <button type="button" onClick={()=>onOpen({room:'hr',view:'inductions'})}>Индукц нээх</button>
   </section>}
   <div className="ember hq-embed">
    {target.view==='daily'&&<>
     <PlanAttention open={day=>onOpen({room:'ops',view:'sites',date:day||summary.today})}/>
     <DailyBoard data={bundle.data} today={bundle.today} dateRequest={planDate} addresses={Object.fromEntries(bundle.management.projects.map(item=>[item.id,item.location||'']))} openSites={()=>onOpen({...target,view:'sites'})}/>
    </>}
    {target.view==='sites'&&<>
     <SitePlans data={bundle.data} today={bundle.today} dateRequest={planDate} addresses={Object.fromEntries(bundle.management.projects.map(item=>[item.id,item.location||'']))} openWork={selection=>{setPlanDate({day:selection.day,nonce:selection.nonce});onOpen({room:'ops',view:'daily',date:selection.day});}} openSites={()=>onOpen({...target,view:'sites'})}/>
     <LocationsPanel data={bundle.management} isPending={pending} runAction={runManagement}/>
    </>}
    {target.view==='history'&&<History data={bundle.data}/>}
   </div>
  </>}

  {target.room==='finance'&&<>
   {target.view==='payrun'&&<p className="hq-summary">Энгийн 14 хоногийн мөчлөг болон нэг удаагийн төлбөр тусдаа харагдана. Төлсөн гэж тэмдэглэхийн өмнө банкны шилжүүлгээ шалгана.</p>}
   {target.view==='payrun'&&<form className="hq-payday" onSubmit={event=>{event.preventDefault();const value=new FormData(event.currentTarget).get('payday');if(typeof value==='string')onOpen({...target,payday:value});}}>
    <label>Цалин тавих өдөр <input type="date" name="payday" defaultValue={payday} required/></label>
    <button type="submit">Мөчлөг нээх</button>
   </form>}
   {target.view==='payrun'&&bundle?.financeError&&<p className="hq-error" role="alert">{bundle.financeError}</p>}
   {target.view==='payrun'&&bundle&&!bundle.finance&&<p className="hq-empty">Санхүүгийн бүртгэл зөвхөн эзэмшигчид нээлттэй.</p>}
   {target.view==='payrun'&&bundle?.finance&&<Suspense fallback={<p className="hq-empty" role="status">Төлбөрийн дэлгэц нээж байна…</p>}><div className="ember hq-embed">
    <InvoiceRegister key={payday} data={bundle.data} snapshot={bundle.snapshot} events={bundle.invoiceEvents} today={bundle.today} sync={bundle.macSync} dedicatedPayrun initialPayday={payday}/>
    <section id="live-invoices" className="ember-panel">
     <h2>Ажлын Gmail-ээс шинэ инвойс</h2>
     {intake===null&&<p role="status">Ажлын Gmail-ээс шинэ инвойс шалгаж байна…</p>}
     {intake==='failed'&&<p>Ажлын Gmail-ийг одоо шалгаж чадсангүй. Хадгалсан бүртгэл хэвээр.</p>}
     {intake&&intake!=='failed'&&<>
      <p className="ember-footnote">Бүртгэлтэй тулгасан шинэ баримтууд. Энэ жагсаалт төлбөрийн төлөвийг өөрчлөхгүй.</p>
      {(intake.partial||intake.failures>0)&&<p role="status">Gmail-ийн шалгалт бүрэн биш. {intake.failures?intake.failures+' имэйл уншигдаагүй. ':''}Бүх инвойсыг шалгасан гэж үзэхгүй.</p>}
      <IntakeTabs rows={intake.rows} checkedAt={intake.checkedAt} payday={payday}/>
     </>}
     </section>
   </div></Suspense>}
   {target.view==='incoming'&&bundle&&<div className="ember hq-embed"><WorkMail key="incoming" connected={!!bundle.mail?.connected} initialQuery="newer_than:14d (invoice OR has:attachment)"/></div>}
   {target.view==='clients'&&bundle?.finance&&<div className="ember hq-embed">
    <p className="hq-summary">Илгээсэн, шилжүүлэг, банкны орлого тусдаа бүртгэгдэнэ.</p>
    {summary.rooms.finance.records.filter(item=>item.title.includes('Харилцагч')).map(item=><article className="hq-record" key={item.id}><strong>{item.title}</strong><p>{item.detail}</p></article>)}
    <ClientDrafts clients={bundle.data.clients} today={bundle.today} from={bundle.data.from} to={bundle.data.to}/>
    <details><summary>Өмнөх харилцагчийн нэхэмжлэх</summary><ClientInvoiceHistory data={bundle.management}/></details>
   </div>}
   {target.view==='rates'&&bundle?.finance&&<div className="ember hq-embed"><Rates data={bundle.data} today={bundle.today} pending={pending} run={run}/></div>}
   {target.view==='decisions'&&<>
    <p className="hq-summary">Хүлээгдэж буй санхүүгийн шийдвэрийг эндээс батална. Төлбөр өөрөө хийгдэхгүй.</p>
    {paymentDecisions.length?paymentDecisions.map(item=><article className="hq-task" key={item.id}>
     <strong>{item.title}</strong>
     <p>{item.detail}</p>
     <HqDecisionActions id={item.id} busy={busy} onDecide={onDecide}/>
    </article>):<p className="hq-empty">Санхүүгийн шийдвэр хүлээгээгүй. Гэрээт инвойсын төлбөрийг төлбөрийн дэлгэцээс тэмдэглэнэ.</p>}
    <button type="button" className="hq-main" onClick={()=>onOpen({room:'finance',view:'payrun'})}>Төлбөрийн дэлгэц нээх</button>
   </>}
  </>}

  {target.room==='hr'&&<>
   {target.view==='roster'&&bundle&&<div className="ember hq-embed"><Contacts data={bundle.data} pending={pending} run={run}/></div>}
   {target.view==='inductions'&&<>
    <p className="hq-summary">Индукц хүлээгдэж буй, дууссан эсвэл удахгүй дуусах бүртгэл. Индукцийг Үйл ажиллагаа руу дамжуулна.</p>
    {summary.rooms.hr.records.filter(item=>item.title.startsWith('Индукц')).length?summary.rooms.hr.records.filter(item=>item.title.startsWith('Индукц')).map(item=><article className="hq-task" key={item.id}><strong>{item.title}</strong><p>{item.detail}</p></article>):<p className="hq-empty">Хянах индукц алга.</p>}
    <button type="button" onClick={()=>onOpen({room:'ops',view:'daily'})}>Үйл ажиллагаа руу</button>
   </>}
   {target.view==='documents'&&bundle&&<>
    {summary.rooms.hr.records.filter(item=>!item.title.startsWith('Индукц')).map(item=><article className="hq-record" key={item.id}><strong>{item.title}</strong><p>{item.detail}</p></article>)}
    <div className="ember hq-embed"><DocumentCatalog data={bundle.data} today={bundle.today} folder="HR"/></div>
   </>}
   {target.view==='connections'&&!loadError&&<ConnectionsPanel bundle={bundle} notice={target.notice} onOpenMail={()=>onOpen({room:'archive',view:'mail'})}/>}
  </>}

  {target.room==='sales'&&target.view==='inbox'&&<div className="ember hq-embed">
   <CompanyRecords kind="work" today={summary.today} navigate={section=>{
    if(section==='rates')onOpen({room:'finance',view:'rates'});
    else if(section==='invoices')onOpen({room:'finance',view:'clients'});
    else if(section==='contractor-invoices')onOpen({room:'finance',view:'payrun'});
    else if(section==='documents')onOpen({room:'archive',view:'documents'});
    else onOpen({room:'sales',view:'inbox'});
   }}/>
  </div>}

  {target.room==='archive'&&<>
   {target.view==='cabinet'&&<section>
    <p className="hq-summary">Архив бол шүүгээ: Компани, Хүний нөөц, Үйл ажиллагаа, Санхүү.</p>
    <div className="hq-command-row">
     {FOLDERS.map(folder=><button key={folder.id} type="button" aria-pressed={target.folder===folder.id} onClick={()=>onOpen({...target,view:'cabinet',folder:folder.id})}>{folder.label}</button>)}
    </div>
    {target.folder==='Operations'&&<button type="button" onClick={()=>onOpen({room:'ops',view:'history'})}>Ажлын түүх нээх</button>}
    {target.folder==='Finance'&&<button type="button" onClick={()=>onOpen({room:'archive',view:'paid'})}>Төлсөн инвойс нээх</button>}
    {bundle&&target.folder&&target.folder!=='Operations'&&<div className="ember hq-embed"><DocumentCatalog data={bundle.data} today={bundle.today} folder={target.folder}/></div>}
    {bundle&&target.folder==='Operations'&&<div className="ember hq-embed"><DocumentCatalog data={bundle.data} today={bundle.today} folder="Operations"/></div>}
    {!target.folder&&<p className="hq-empty">Хавтас сонгоно уу.</p>}
   </section>}
   {target.view==='documents'&&bundle&&<div className="ember hq-embed"><DocumentCatalog data={bundle.data} today={bundle.today}/></div>}
   {target.view==='paid'&&<>
    <p className="hq-summary">2026-12-29-ээс өмнөх гэрээт инвойс энд төлөгдсөн түүхээр харагдана. Төлбөрийн төлөв эндээс өөрчлөгдөхгүй.</p>
    {paidDocs.length?paidDocs.map(doc=><article className="hq-task" key={doc.id}><strong>{doc.name||'Нийлүүлэгч'} · {doc.invoiceNumber||'Дугааргүй'}</strong><p>{money(doc.amountCents)} · {doc.workPeriod||'Хугацаа тодорхойгүй'}</p></article>):<p className="hq-empty">{bundle?'Төлсөн инвойс алга.':'Бүртгэл уншиж байна…'}</p>}
   </>}
   {target.view==='mail'&&bundle&&<div className="ember hq-embed"><WorkMail key="mail" connected={!!bundle.mail?.connected}/></div>}
  </>}

  {target.room==='audit'&&<>
   {target.view==='findings'&&<>
    <p className="hq-summary">{room.summary}</p>
    {(board?.audit??[]).filter(item=>!item.resolved).length?(board?.audit??[]).filter(item=>!item.resolved).map(item=><article className="hq-record" key={item.id}><strong>{item.title}</strong><p>{item.detail}</p></article>):<p className="hq-empty">Хараат бус аудитын дүгнэлт хараахан нийтлэгдээгүй.</p>}
    {summary.rooms.audit.records.map(item=>{const href=item.href;return <article className="hq-task" key={item.id}><strong>{item.title}</strong><p>{item.detail}</p>{href&&<button type="button" onClick={()=>{const url=new URL(href,'https://stillpartners.local');onOpen(legacyOfficeTarget(url.pathname,url.searchParams)??{room:'audit',view:'findings'});}}>Нээх</button>}</article>;})}
   </>}
   {target.view==='reconcile'&&bundle?.finance&&<div className="ember hq-embed">
    <p>Төлбөр баталгаажаагүй инвойсын тооцооллыг ажлын цагтай тулгана. Unknown нь төлөгдөөгүй гэсэн үг биш.</p>
    {reviewDocs.slice(0,12).map(doc=><article className="ember-panel" key={doc.id}><strong>{doc.name||'Нийлүүлэгч'} · {doc.invoiceNumber||'Дугааргүй'}</strong><InvoiceReconciliation document={doc} data={bundle.data} documents={bundle.snapshot?.documents??[]}/></article>)}
    {!reviewDocs.length&&<p className="ember-empty">Тулгах инвойс алга.</p>}
    {reviewDocs.length>12&&<p>{reviewDocs.length-12} инвойс төлбөрийн дэлгэцэд үлдсэн.</p>}
    <button type="button" className="ember-primary" onClick={()=>onOpen({room:'finance',view:'payrun'})}>Төлбөрийн дэлгэц</button>
   </div>}
   {target.view==='reconcile'&&bundle&&!bundle.finance&&<p className="hq-empty">Тулгалт зөвхөн эзэмшигчид нээлттэй.</p>}
   {target.view==='diagnostics'&&<details className="hq-system" open>
    <summary>Системийн оношлогоо</summary>
    <p>Эх бүртгэл уншигдаагүй бол тоог бүрэн гэж үзэхгүй.</p>
    {summary.unavailable.length?<ul>{summary.unavailable.map(item=><li key={item}>{item}</li>)}</ul>:<p className="hq-calm">HQ хураангуйн эх бүртгэл уншигдсан.</p>}
    {bundle?.macSync.devices.map(device=><p key={device.id}>{device.name} · {device.revoked?'Салсан':device.last_seen?`Сүүлд холбогдсон ${device.last_seen}`:'Холбогдоогүй'}</p>)}
    {bundle?.mail&&<p>Ажлын Gmail: {bundle.mail.connected?'холбогдсон':bundle.mail.gmailReady?'холбоход бэлэн':'тохиргоо дутуу'}</p>}
    {auditSlot}
   </details>}
  </>}

 </div>;
}

function ConnectionsPanel({bundle,notice,onOpenMail}:{bundle:HqWorkspaceBundle|null;notice?:string;onOpenMail:()=>void}){
 if(!bundle)return <p className="hq-empty" role="status">Холболтын төлөв уншиж байна…</p>;
 if(!bundle.mail)return <p className="hq-empty">Холболт зөвхөн эзэмшигчид нээлттэй.</p>;
 return <section className="hq-connections">
  <h3>Үүлэн холболт</h3>
  {notice==='connected'&&<p className="hq-calm" role="status">Ажлын Gmail унших эрхээр холбогдлоо.</p>}
  {notice==='disconnected'&&<p className="hq-calm" role="status">Үүлэн Gmail холболт саллаа. Mac холболт хэвээр.</p>}
  {notice?.startsWith('error:')&&<p className="hq-error" role="alert">Холболт дуусаагүй ({notice.slice(6)}). Mac холболт өөрчлөгдөөгүй.</p>}
  <p>Ажлын Gmail хайлт болон хавсралт татах нь AI API-гүйгээр ажиллана. Bobby-ийн хариу Mac дээр үргэлжилнэ, үүлэн AI тусад нь асаагаагүй бол.</p>
  <button type="button" onClick={onOpenMail}>Ажлын Gmail нээх</button>
  <h3>Үүлэн туслах: {bundle.mail.aiEnabled?'Асаалттай':'Идэвхжээгүй'}</h3>
  <p>{bundle.mail.aiEnabled?'Шинэ чат тохируулсан үүлэн загварыг ашиглана.':'Хүсэлт одоогоор Mac-аар үргэлжилнэ.'}</p>
  <h3>Ажлын Gmail: {bundle.mail.connected?'Холбогдсон':bundle.mail.gmailReady?'Холбоход бэлэн':'Тохиргоо хэрэгтэй'}</h3>
  <p>Холбосноор оффис work@stillpartners.net-ийг уншина. Энэ холболт имэйл илгээх, устгах, өөрчлөхгүй. Эх файл Gmail-д үлдэнэ.</p>
  <form method="post" action="/api/office/gmail/connect"><button disabled={!bundle.mail.gmailReady}>{bundle.mail.connected?'Ажлын Gmail дахин холбох':'Ажлын Gmail холбох (зөвхөн унших)'}</button></form>
  <form method="post" action="/api/office/gmail/disconnect"><button disabled={!bundle.mail.connected}>Үүлэн Gmail салгах</button></form>
  <p className="hq-note">Хадгалсан компанийн бүртгэл болон инвойсын мета өгөгдлийг үүлэн чат хайна. Холбогдсон шуудан амьд уншилт нэмнэ. Инвойсын бүртгэл шинэчлэх, файл хадгалах, зөвшөөрсөн гарах имэйл Mac ажилтнаар хийгдэнэ.</p>
 </section>;
}
