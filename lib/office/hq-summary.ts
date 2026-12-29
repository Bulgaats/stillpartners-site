import 'server-only';
import {createServerSupabaseClient} from '@/lib/supabase/server';
import {getPerthIsoDate,addIsoDays} from '@/lib/operations/dates';
import {invoiceSnapshotSchema} from './invoice-snapshot';
import {invoiceState,type InvoiceEvent} from './invoice-events';
import {loadTenderSnapshot} from './tenders/store';
import {locationsFromJobs} from './hq-locations';
import {
 BILLING_HOURS_PER_TONNE
} from './tonnage';
import {
 HQ_HANDOFFS,billingTonnes,ceoReviewTotal,clientInvoiceMoneyLabel,emptyHqSummary,formatHqNumber,formatPerth,
 isExpiringSoon,isOpenClientDraft,isOpenClientInvoice,isOpenCompanyWork,
 isUnreviewedInvoiceMail,
 type HqRecord,type HqRoom,type HqSummary
} from './hq-types';
import {classifySnapshotInvoice,classifyWorkerInvoice} from './hq-finance';
import {workspaceHref} from './hq-workspace';

const hqOpsDaily=workspaceHref({room:'ops',view:'daily'});
const hqOpsSites=workspaceHref({room:'ops',view:'sites'});
const hqOpsHistory=workspaceHref({room:'ops',view:'history'});
const hqFinancePayrun=workspaceHref({room:'finance',view:'payrun'});
const hqFinanceIncoming=workspaceHref({room:'finance',view:'incoming'});
const hqFinanceClients=workspaceHref({room:'finance',view:'clients'});
const hqHrRoster=workspaceHref({room:'hr',view:'roster'});
const hqHrInductions=workspaceHref({room:'hr',view:'inductions'});
const hqHrDocuments=workspaceHref({room:'hr',view:'documents'});
const hqHrConnections=workspaceHref({room:'hr',view:'connections'});
const hqSalesTenders=workspaceHref({room:'sales',view:'tenders'});
const hqSalesInbox=workspaceHref({room:'sales',view:'inbox'});
const hqArchiveCabinet=workspaceHref({room:'archive',view:'cabinet'});
const hqArchiveDocuments=workspaceHref({room:'archive',view:'documents'});
const hqArchiveMail=workspaceHref({room:'archive',view:'mail'});
const hqAuditFindings=workspaceHref({room:'audit',view:'findings'});
const hqAuditReconcile=workspaceHref({room:'audit',view:'reconcile'});

type Row=Record<string,unknown>;

const RECENT=16;
const WORK_LOOKBACK_DAYS=28;

function text(value:unknown,fallback=''){
 return value==null||value===''?fallback:String(value);
}

function num(value:unknown){
 const n=Number(value);
 return Number.isFinite(n)?n:0;
}

async function safeQuery<T>(label:string,unavailable:string[],run:()=>Promise<T>,fallback:T):Promise<T>{
 try{return await run();}
 catch{
  unavailable.push(label);
  return fallback;
 }
}

async function allRows(fetchPage:(start:number,end:number)=>PromiseLike<{data:Row[]|null;error:{message:string}|null}>,cap=2000){
 const rows:Row[]=[];
 for(let start=0;start<cap;start+=500){
  const result=await fetchPage(start,Math.min(start+499,cap-1));
  if(result.error)throw new Error(result.error.message);
  rows.push(...(result.data??[]));
  if((result.data?.length??0)<500)return rows;
 }
 return rows;
}

export const HQ_SUMMARY_SELECTS={
 workers:['id,full_name,is_active,account_enabled,created_at','id,full_name,is_active,account_enabled,updated_at,created_at'],
 worker_invoices:['id,worker_id,invoice_number,status,period_start,period_end,paid_at,submitted_at,updated_at,created_at','id,worker_id,invoice_number,status,payment_status,period_start,period_end,paid_at,submitted_at,updated_at,created_at'],
 worker_documents:['id,worker_id,document_type,title,status,expires_on,created_at','id,worker_id,document_type,title,status,expires_on,updated_at,created_at'],
 certificates:['id,worker_id,certificate_type,title,status,expires_on','id,worker_id,certificate_type,title,status,expires_on,updated_at,created_at'],
 project_inductions:['id,job_id,worker_id,status,expires_on,marked_at,updated_at'],
 project_participations:['id,job_id,worker_id,induction_status,inducted_at,notes,updated_at','id,job_id,worker_id,induction_status,inducted_at,notes,created_at']
} as const;

async function allRowsWithFallback(db:Awaited<ReturnType<typeof createServerSupabaseClient>>,table:string,selects:readonly string[],order:string,cap:number){
 let last='';
 for(const select of selects){
  try{
   return await allRows((a,b)=>db.from(table).select(select).order(order,{ascending:order==='id'}).range(a,b) as PromiseLike<{data:Row[]|null;error:{message:string}|null}>,cap);
  }catch(error){
   last=error instanceof Error?error.message:String(error);
  }
 }
 throw new Error(last||`${table} could not be read`);
}

function inductionsFromParticipations(rows:Row[]):Row[]{
 return rows.map(row=>({
  id:row.id,
  job_id:row.job_id,
  worker_id:row.worker_id,
  status:row.induction_status??row.status??'pending',
  expires_on:row.expires_on??null,
  marked_at:row.inducted_at??row.marked_at??null,
  updated_at:row.updated_at??row.inducted_at??row.created_at??null
 }));
}

function room(partial:HqRoom):HqRoom{
 return {...partial,notes:[...partial.notes,'Энэ өрөө зөвхөн уншина. Төлбөр, имэйл, бүртгэл эндээс өөрчлөгдөхгүй.']};
}

export async function loadHqSummary(dbClient?:Awaited<ReturnType<typeof createServerSupabaseClient>>,options?:{deriveLocations?:boolean}):Promise<HqSummary>{
 const db=dbClient??await createServerSupabaseClient();
 const today=getPerthIsoDate();
 const generatedAt=new Date().toISOString();
 const unavailable:string[]=[];
 const from=addIsoDays(today,-WORK_LOOKBACK_DAYS);

 const [
  workEntries,unapprovedCount,locations,sites,clients,jobs,
  workerInvoices,clientInvoices,clientDrafts,invoiceEvents,invoiceMail,snapshot,
  workers,inductions,workerDocuments,certificates,officeDocuments,documentFiles,
  companyRecords,auditLogs,tenders,contractorSettings
 ]=await Promise.all([
  safeQuery('work_entries',unavailable,()=>allRows((a,b)=>db.from('work_entries').select('id,worker_id,job_id,work_date,hours,tonnes,approved,locked,updated_at,created_at').gte('work_date',from).lte('work_date',today).order('work_date',{ascending:false}).order('id').range(a,b)),[]),
  safeQuery('unapproved_work',unavailable,async()=>{
   const {count,error}=await db.from('work_entries').select('id',{count:'exact',head:true}).eq('approved',false);
   if(error)throw new Error(error.message);
   return count??0;
  },0),
  options?.deriveLocations?Promise.resolve([] as {id:string;client_id:string;client_name:string;client_active:boolean;site_name:string;project_active:boolean}[]):safeQuery('office_locations',unavailable,async()=>{
   const {data,error}=await db.rpc('office_locations');
   if(error)throw new Error(error.message);
   return (data??[]) as {id:string;client_id:string;client_name:string;client_active:boolean;site_name:string;project_active:boolean}[];
  },[]),
  safeQuery('sites',unavailable,()=>allRows((a,b)=>db.from('sites').select('id,client_id,name,suburb,updated_at').order('id').range(a,b),1000),[]),
  safeQuery('clients',unavailable,()=>allRows((a,b)=>db.from('clients').select('id,name,is_active,updated_at').order('id').range(a,b),1000),[]),
  safeQuery('jobs',unavailable,()=>allRows((a,b)=>db.from('jobs').select('id,client_id,site_id,site_name,title,status,project_status,updated_at').order('id').range(a,b),1000),[]),
  safeQuery('worker_invoices',unavailable,()=>allRowsWithFallback(db,'worker_invoices',HQ_SUMMARY_SELECTS.worker_invoices,'updated_at',1000),[]),
  safeQuery('client_invoices',unavailable,()=>allRows((a,b)=>db.from('client_invoices').select('id,client_id,invoice_number,payment_status,period_start,period_end,paid_at,due_on,updated_at,created_at').order('updated_at',{ascending:false}).range(a,b),1000),[]),
  safeQuery('office_client_drafts',unavailable,()=>allRows((a,b)=>db.from('office_client_drafts').select('id,client_id,invoice_number,status,period_start,period_end,due_date,created_at,approved_at').order('created_at',{ascending:false}).range(a,b),500),[]),
  safeQuery('office_invoice_events',unavailable,()=>allRows((a,b)=>db.from('office_invoice_events').select('id,document_id,kind,source_digest,amount_cents,payment_date,reason,target_id,created_at').order('created_at',{ascending:false}).range(a,b),2000),[]),
  safeQuery('office_invoice_mail',unavailable,()=>allRows((a,b)=>db.from('office_invoice_mail').select('id,invoice_id,subject,status,created_at,approved_at,finished_at').order('created_at',{ascending:false}).range(a,b),500),[]),
  safeQuery('office_invoice_snapshots',unavailable,async()=>{
   const {data,error}=await db.from('office_invoice_snapshots').select('payload,exported_at,source_digest').order('exported_at',{ascending:false}).limit(1).maybeSingle();
   if(error)throw new Error(error.message);
   if(!data)return null;
   const parsed=invoiceSnapshotSchema.safeParse(data.payload);
   if(!parsed.success)throw new Error('Invoice register needs attention');
   return {snapshot:parsed.data,exportedAt:String(data.exported_at),digest:String(data.source_digest)};
  },null),
  safeQuery('workers',unavailable,()=>allRowsWithFallback(db,'workers',HQ_SUMMARY_SELECTS.workers,'id',2000),[]),
  safeQuery('project_inductions',unavailable,async()=>{
   try{return await allRowsWithFallback(db,'project_inductions',HQ_SUMMARY_SELECTS.project_inductions,'updated_at',2000);}
   catch{
    return inductionsFromParticipations(await allRowsWithFallback(db,'project_participations',HQ_SUMMARY_SELECTS.project_participations,'id',2000));
   }
  },[]),
  safeQuery('worker_documents',unavailable,()=>allRowsWithFallback(db,'worker_documents',HQ_SUMMARY_SELECTS.worker_documents,'created_at',2000),[]),
  safeQuery('certificates',unavailable,()=>allRowsWithFallback(db,'certificates',HQ_SUMMARY_SELECTS.certificates,'id',2000),[]),
  safeQuery('office_documents',unavailable,()=>allRows((a,b)=>db.from('office_documents').select('id,title,entity_type,category,status,expires_on,expiry_confirmed,updated_at,created_at').order('updated_at',{ascending:false}).range(a,b),2000),[]),
  safeQuery('office_document_files',unavailable,()=>allRows((a,b)=>db.from('office_document_files').select('id,document_id,filename,mime,bytes,status,created_at').eq('status','ready').order('created_at',{ascending:false}).range(a,b),1000),[]),
  safeQuery('office_company_records',unavailable,()=>allRows((a,b)=>db.from('office_company_records').select('id,kind,title,status,priority,due_date,next_action,source_ref,updated_at,created_at,detection').order('updated_at',{ascending:false}).range(a,b),2000),[]),
  safeQuery('audit_logs',unavailable,()=>allRows((a,b)=>db.from('audit_logs').select('id,entity_table,entity_id,action,created_at').order('created_at',{ascending:false}).range(a,b),200),[]),
  safeQuery('tenders',unavailable,()=>loadTenderSnapshot(),{snapshot:{version:1 as const,scannedAt:null,opportunities:[],sources:[]},storage:'unavailable' as const,note:'Tender storage unavailable'}),
  safeQuery('office_contractor_settings',unavailable,()=>allRows((a,b)=>db.from('office_contractor_settings').select('worker_id,engagement_group,updated_at').order('worker_id').range(a,b),2000),[])
 ]);

 const locationRows=options?.deriveLocations?locationsFromJobs(jobs as {id:string;client_id:string;site_name?:string|null;title?:string|null;status?:string|null;project_status?:string|null}[],clients as {id:string;name:string;is_active?:boolean|null}[]):locations;
 const workerName=new Map(workers.map(w=>[text(w.id),text(w.full_name,'Гэрээт')]));
 const jobName=new Map(jobs.map(j=>[text(j.id),text(j.site_name)||text(j.title,'Талбай')]));
 const clientName=new Map(clients.map(c=>[text(c.id),text(c.name,'Харилцагч')]));

 const recentHours=workEntries.reduce((sum,row)=>sum+num(row.hours),0);
 const recentTonnes=billingTonnes(recentHours);
 const unapprovedRecent=workEntries.filter(row=>row.approved!==true);
 const activeSites=locationRows.filter(row=>row.project_active&&row.client_active!==false);
 const activeClients=clients.filter(row=>row.is_active!==false);
 const activeWorkers=workers.filter(row=>row.is_active!==false&&row.account_enabled!==false);

 const engagement=new Map(contractorSettings.map(row=>[text(row.worker_id),text(row.engagement_group,'regular')]));
 const unpaidWorker=workerInvoices.filter(row=>classifyWorkerInvoice(row,today,engagement.get(text(row.worker_id))==='occasional')==='unpaid'||classifyWorkerInvoice(row,today,engagement.get(text(row.worker_id))==='occasional')==='one-off');
 const unpaidRegular=unpaidWorker.filter(row=>engagement.get(text(row.worker_id))!=='occasional');
 const unpaidOccasional=unpaidWorker.filter(row=>engagement.get(text(row.worker_id))==='occasional');
 const historicalWorker=workerInvoices.filter(row=>classifyWorkerInvoice(row,today,engagement.get(text(row.worker_id))==='occasional')==='historical');
 const openClientInvoices=clientInvoices.filter(row=>isOpenClientInvoice({payment_status:text(row.payment_status),paid_at:row.paid_at?text(row.paid_at):null}));
 const openDrafts=clientDrafts.filter(row=>isOpenClientDraft(text(row.status)));
 const unreviewedMail=invoiceMail.filter(row=>isUnreviewedInvoiceMail(text(row.status)));
 const paymentEvents=invoiceEvents.filter(row=>text(row.kind)==='payment');

 const eventsForState=invoiceEvents as unknown as InvoiceEvent[];
 const snapshotDocs=snapshot?.snapshot.documents??[];
 const snapshotReview=snapshot?snapshotDocs.filter(doc=>classifySnapshotInvoice(doc,snapshot.digest,eventsForState,today)==='review'):[];
 const historicalSnapshot=snapshot?snapshotDocs.filter(doc=>classifySnapshotInvoice(doc,snapshot.digest,eventsForState,today)==='historical'):[];
 const historicalSettlement=historicalWorker.length+historicalSnapshot.length;

 const pendingInductions=inductions.filter(row=>{
  const status=text(row.status);
  return status==='pending'||status==='expired'||isExpiringSoon(row.expires_on?text(row.expires_on):null,today);
 });
 const expiringWorkerDocs=workerDocuments.filter(row=>text(row.status)==='pending'||isExpiringSoon(row.expires_on?text(row.expires_on):null,today));
 const expiringCerts=certificates.filter(row=>text(row.status)==='pending'||isExpiringSoon(row.expires_on?text(row.expires_on):null,today));
 const expiringOfficeDocs=officeDocuments.filter(row=>text(row.status)==='active'&&row.expiry_confirmed===true&&isExpiringSoon(row.expires_on?text(row.expires_on):null,today));
 const expiringDocuments=expiringWorkerDocs.length+expiringCerts.length+expiringOfficeDocs.length;

 const openWork=companyRecords.filter(row=>text(row.kind)==='work'&&isOpenCompanyWork(text(row.status)));
 const incomingMailWork=openWork.filter(row=>{
  const detection=row.detection as {rule?:string}|null;
  return detection?.rule==='incoming_mail';
 });
 const tenderItems=(tenders.snapshot.opportunities??[]).filter(item=>item.state!=='closed'&&item.state!=='not_seen');
 const openSalesItems=tenderItems.length+openWork.length;

 const auditExceptions=[
  unapprovedCount?{id:'unapproved-work',title:`Батлагдаагүй ажлын бүртгэл · ${unapprovedCount}`,detail:'Ажлын бүртгэл хараахан батлагдаагүй.',at:unapprovedRecent[0]?text(unapprovedRecent[0].updated_at):null,href:hqOpsDaily}:null,
  pendingInductions.length?{id:'inductions',title:`Индукц шалгах · ${pendingInductions.length}`,detail:'Индукц хүлээгдэж буй, дууссан эсвэл удахгүй дуусна.',at:pendingInductions[0]?text(pendingInductions[0].updated_at||pendingInductions[0].marked_at):null,href:hqHrInductions}:null,
  unpaidWorker.length?{id:'unpaid-worker',title:`Төлөгдөөгүй гэрээт инвойс · ${unpaidWorker.length}`,detail:'Одоогийн мөчлөгт ирсэн, төлбөр бүртгэгдээгүй инвойс.',at:unpaidWorker[0]?text(unpaidWorker[0].updated_at):null,href:hqFinancePayrun}:null,
  snapshotReview.length?{id:'snapshot-review',title:`Төлбөр баталгаажаагүй бүртгэл · ${snapshotReview.length}`,detail:'Одоогийн мөчлөгийн тодорхойгүй төлбөр. Unknown нь төлөгдөөгүй гэсэн үг биш.',at:snapshot?.exportedAt??null,href:hqFinancePayrun}:null,
  unreviewedMail.length?{id:'invoice-mail',title:`Хянаагүй инвойс имэйл · ${unreviewedMail.length}`,detail:'Инвойс имэйл хараахан илгээгдээгүй.',at:unreviewedMail[0]?text(unreviewedMail[0].created_at):null,href:hqFinanceIncoming}:null,
  incomingMailWork.length?{id:'incoming-mail',title:`Ирсэн имэйл хянах · ${incomingMailWork.length}`,detail:'Ирсэн имэйлийн ажил хяналт хүлээж байна.',at:incomingMailWork[0]?text(incomingMailWork[0].updated_at):null,href:hqArchiveMail}:null
 ].filter((item):item is NonNullable<typeof item>=>item!==null);

 const reviewTotal=ceoReviewTotal({
  unapprovedWork:unapprovedCount,
  unpaidWorkerInvoices:unpaidWorker.length,
  snapshotPaymentReview:snapshotReview.length,
  openClientInvoices:openClientInvoices.length,
  openClientDrafts:openDrafts.length,
  unreviewedInvoiceMail:unreviewedMail.length+incomingMailWork.length,
  pendingInductions:pendingInductions.length,
  expiringDocuments,
  openSalesItems:tenderItems.length,
  auditExceptions:auditExceptions.length
 });

 const opsRecords:HqRecord[]=workEntries.slice(0,RECENT).map(row=>({
  id:text(row.id),
  title:`${workerName.get(text(row.worker_id))??'Гэрээт'} · ${formatHqNumber(num(row.hours),2)} цаг`,
  detail:`${jobName.get(text(row.job_id))??'Талбай'} · ${text(row.work_date)} · ${row.approved===true?'Батлагдсан':'Хүлээгдэж буй'} · ${formatHqNumber(billingTonnes(num(row.hours)),2)} t`,
  at:text(row.updated_at||row.created_at)||null,
  href:hqOpsDaily
 }));

 const financeRecords:HqRecord[]=[
  ...snapshotReview.slice(0,4).map(doc=>({
   id:doc.id,
   title:`${doc.name||'Нийлүүлэгч'} · ${doc.invoiceNumber||'Дугааргүй'}`,
   detail:`Төлбөрийн төлөв: ${invoiceState(doc,snapshot!.digest,eventsForState).status} · Unknown нь төлөгдөөгүй гэсэн үг биш`,
   at:doc.received||snapshot?.exportedAt||null,
   href:hqFinancePayrun
  })),
  ...unpaidRegular.slice(0,3).map(row=>({
   id:text(row.id),
   title:`14 хоногийн гэрээт инвойс ${text(row.invoice_number,'дугааргүй')}`,
   detail:`${text(row.status)} / ${text(row.payment_status,'төлөвгүй')} · ${text(row.period_start)} – ${text(row.period_end)}`,
   at:text(row.updated_at||row.created_at)||null,
   href:hqFinancePayrun
  })),
  ...unpaidOccasional.slice(0,3).map(row=>({
   id:text(row.id),
   title:`Нэг удаагийн төлбөр ${text(row.invoice_number,'дугааргүй')}`,
   detail:`Тусдаа нэг өдрийн төлбөр · ${text(row.status)} / ${text(row.payment_status,'төлөвгүй')} · ${text(row.period_start)} – ${text(row.period_end)}`,
   at:text(row.updated_at||row.created_at)||null,
   href:hqFinancePayrun
  })),
  ...openClientInvoices.slice(0,3).map(row=>({
   id:text(row.id),
   title:`Харилцагчийн нэхэмжлэх ${text(row.invoice_number,'дугааргүй')}`,
   detail:`${clientName.get(text(row.client_id))??'Харилцагч'} · ${clientInvoiceMoneyLabel({payment_status:text(row.payment_status),paid_at:row.paid_at?text(row.paid_at):null})}`,
   at:text(row.updated_at||row.created_at)||null,
   href:hqFinanceClients
  })),
  ...openDrafts.slice(0,3).map(row=>({
   id:text(row.id),
   title:`Харилцагчийн ноорог ${text(row.invoice_number,text(row.status))}`,
   detail:`${clientName.get(text(row.client_id))??'Харилцагч'} · ${text(row.period_start)} – ${text(row.period_end)} · ноорог, илгээгээгүй`,
   at:text(row.approved_at||row.created_at)||null,
   href:hqFinanceClients
  })),
  ...paymentEvents.slice(0,3).map(row=>({
   id:text(row.id),
   title:`Төлбөрийн үйл явдал · ${text(row.kind)}`,
   detail:text(row.reason,'Шалтгаан бүртгэгдээгүй'),
   at:text(row.created_at)||null,
   href:hqFinancePayrun
  })),
  ...unreviewedMail.slice(0,3).map(row=>({
   id:text(row.id),
   title:text(row.subject,'Инвойс имэйл'),
   detail:`Илгээх төлөв: ${text(row.status)}`,
   at:text(row.created_at)||null,
   href:hqFinanceIncoming
  }))
 ].slice(0,RECENT);

 const hrRecords:HqRecord[]=[
  ...pendingInductions.slice(0,4).map(row=>({
   id:text(row.id),
   title:`Индукц · ${workerName.get(text(row.worker_id))??'Гэрээт'}`,
   detail:`${jobName.get(text(row.job_id))??'Талбай'} · ${text(row.status)}${row.expires_on?` · дуусах ${text(row.expires_on)}`:''}`,
   at:text(row.updated_at||row.marked_at)||null,
   href:hqHrInductions
  })),
  ...expiringCerts.slice(0,3).map(row=>({
   id:text(row.id),
   title:text(row.title,text(row.certificate_type,'Гэрчилгээ')),
   detail:`${workerName.get(text(row.worker_id))??'Гэрээт'} · ${text(row.status)}${row.expires_on?` · ${text(row.expires_on)}`:''}`,
   at:text(row.updated_at||row.created_at)||null,
   href:hqHrDocuments
  })),
  ...expiringWorkerDocs.slice(0,3).map(row=>({
   id:text(row.id),
   title:text(row.title,text(row.document_type,'Баримт')),
   detail:`${text(row.status)}${row.expires_on?` · дуусах ${text(row.expires_on)}`:''}`,
   at:text(row.updated_at||row.created_at)||null,
   href:hqHrDocuments
  }))
 ].slice(0,RECENT);

 const salesRecords:HqRecord[]=[
  ...tenderItems.slice(0,5).map(item=>({
   id:item.id,
   title:item.title,
   detail:`${item.organisation} · ${item.kind} · ${item.closing||'Хаах хугацаагүй'}`,
   at:item.lastSeen||tenders.snapshot.scannedAt,
   href:item.url
  })),
  ...openWork.slice(0,4).map(row=>({
   id:text(row.id),
   title:text(row.title,'Нээлттэй ажил'),
   detail:`${text(row.status)} · ${text(row.priority)} · ${text(row.next_action,'Дараагийн алхамгүй')}`,
   at:text(row.updated_at||row.created_at)||null,
   href:hqSalesInbox
  }))
 ].slice(0,RECENT);

 const archiveRecords:HqRecord[]=[
  ...[['Company','Компани'],['HR','Хүний нөөц'],['Operations','Үйл ажиллагаа'],['Finance','Санхүү']].map(([folder,label])=>({
   id:`folder-${folder}`,
   title:label,
   detail:'Шүүгээний хавтас',
   at:generatedAt,
   href:workspaceHref({room:'archive',view:'cabinet',folder})
  })),
  ...documentFiles.slice(0,5).map(row=>({
   id:text(row.id),
   title:text(row.filename,'Файл'),
   detail:`${text(row.mime)} · ${formatHqNumber(num(row.bytes)/1024,0)} KB`,
   at:text(row.created_at)||null,
   href:hqArchiveDocuments
  })),
  ...officeDocuments.slice(0,4).map(row=>({
   id:text(row.id),
   title:text(row.title,'Баримт'),
   detail:`${text(row.entity_type)} · ${text(row.category)} · ${text(row.status)}`,
   at:text(row.updated_at||row.created_at)||null,
   href:hqArchiveDocuments
  }))
 ].slice(0,RECENT);

 const auditRecords:HqRecord[]=[
  ...auditExceptions,
  ...auditLogs.slice(0,RECENT).map(row=>({
   id:text(row.id),
   title:text(row.action,'audit'),
   detail:text(row.entity_table,'record'),
   at:text(row.created_at)||null
  }))
 ].slice(0,RECENT+auditExceptions.length);

 const ceoRecords:HqRecord[]=[
  ...auditExceptions,
  ...unapprovedRecent.slice(0,3).map(row=>({
   id:`ceo-${text(row.id)}`,
   title:`Батлах ажил · ${workerName.get(text(row.worker_id))??'Гэрээт'}`,
   detail:`${text(row.work_date)} · ${formatHqNumber(num(row.hours),2)} цаг`,
   at:text(row.updated_at)||null,
   href:hqOpsDaily
  })),
  ...openWork.filter(row=>text(row.status)==='needs_review'||text(row.priority)==='urgent').slice(0,3).map(row=>({
   id:`ceo-work-${text(row.id)}`,
   title:text(row.title),
   detail:`${text(row.status)} · ${text(row.next_action)}`,
   at:text(row.updated_at)||null,
   href:hqSalesInbox
  }))
 ].slice(0,RECENT);

 const rooms:HqSummary['rooms']={
  owner:room({
   id:'owner',label:'Эзэмшигч',short:'Эзэмшигч',count:boardApprovalsHint(reviewTotal),warn:reviewTotal>0,
   summary:'Эзэмшигч Enkhbulgan / Булгаа AI CEO-гийн дээр сууна. Зорилго өгч, шийдвэр батална.',
   metrics:[
    {label:'Хянах ажил',value:formatHqNumber(reviewTotal)},
    {label:'CEO',value:'AI CEO'},
    {label:'Баталгаа',value:'Төлбөр / илгээлт / устгал'},
    {label:'Шинэчилсэн',value:formatPerth(generatedAt)}
   ],
   records:ceoRecords,
   links:[{href:hqOpsDaily,label:'Үйл ажиллагаа'},{href:hqHrConnections,label:'Холболт'}],
   notes:['Эзэмшигч AI CEO-гийн дээр сууна.']
  }),
  ceo:room({
   id:'ceo',label:'CEO · Захирал',short:'CEO',count:reviewTotal,warn:reviewTotal>0,
   summary:'Эзэмшигч Булгаа AI CEO-гийн дээр сууна. CEO албадад ажил хуваарилна. HQ төлбөр, имэйл, устгал хийхгүй.',
   metrics:[
    {label:'Хянах ажил',value:formatHqNumber(reviewTotal),hint:'Бүх албаны нээлттэй анхааруулга'},
    {label:'Батлагдаагүй цаг',value:formatHqNumber(unapprovedCount)},
    {label:'Төлбөр хянах',value:formatHqNumber(unpaidWorker.length+snapshotReview.length+openClientInvoices.length+openDrafts.length)},
    {label:'Шинэчилсэн',value:formatPerth(generatedAt)}
   ],
   records:ceoRecords,
   links:[
    {href:hqOpsDaily,label:'Үйл ажиллагаа'},
    {href:hqFinancePayrun,label:'Санхүү'},
    {href:hqHrRoster,label:'Хүний нөөц'},
    {href:hqSalesTenders,label:'Борлуулалт'},
    {href:hqArchiveCabinet,label:'Дундын Архив'},
    {href:hqAuditFindings,label:'Аудит'}
   ],
   notes:['Эзэмшигч · Булгаа CEO-гийн дээр.','Албаны товчлол тухайн өрөөний ажлын самбарыг HQ дотор нээнэ.']
  }),
  hr:room({
   id:'hr',label:'Хүний нөөц',short:'Хүний нөөц',count:pendingInductions.length+expiringDocuments,warn:pendingInductions.length+expiringDocuments>0,
   summary:'Идэвхтэй гэрээт, индукц, дуусах баримт, гэрчилгээ, компанийн нийцлийн баримт.',
   metrics:[
    {label:'Идэвхтэй гэрээт',value:formatHqNumber(activeWorkers.length)},
    {label:'Индукц хянах',value:formatHqNumber(pendingInductions.length)},
    {label:'Дуусах баримт',value:formatHqNumber(expiringDocuments),hint:`${HQ_LOOKAHEAD_LABEL}`},
    {label:'Гэрчилгээ',value:formatHqNumber(certificates.length)}
   ],
   records:hrRecords,
   links:[{href:hqHrRoster,label:'Компанийн бүртгэл'},{href:hqHrConnections,label:'Холболт'}],
   notes:['Индукцийг Үйл ажиллагаа руу дамжуулна.']
  }),
  ops:room({
   id:'ops',label:'Үйл ажиллагаа',short:'Үйл ажиллагаа',count:unapprovedCount,warn:unapprovedCount>0,
   summary:`Сүүлийн ${WORK_LOOKBACK_DAYS} хоногийн цаг. ${BILLING_HOURS_PER_TONNE} цаг = 1 t тооцооны тонн.`,
   metrics:[
    {label:'Сүүлийн цаг',value:formatHqNumber(recentHours,2),hint:`${from} – ${today}`},
    {label:'Тооцооны тонн',value:`${formatHqNumber(recentTonnes,2)} t`,hint:`${BILLING_HOURS_PER_TONNE} цаг = 1 t`},
    {label:'Батлагдаагүй',value:formatHqNumber(unapprovedCount)},
    {label:'Идэвхтэй талбай',value:formatHqNumber(activeSites.length)},
    {label:'Талбайн бүртгэл',value:formatHqNumber(sites.length||jobs.length)}
   ],
   records:opsRecords,
   links:[{href:hqOpsDaily,label:'Үйл ажиллагаа нээх'},{href:hqOpsSites,label:'Талбай ба төлөвлөгөө'},{href:hqOpsHistory,label:'Өдрийн бүртгэл'}],
   notes:['Батлагдсан цаг Санхүү рүү нэхэмжлэхэд очно. Тонн нь биет үйлдвэрлэл биш.']
  }),
  finance:room({
   id:'finance',label:'Санхүү',short:'Санхүү',
   count:unpaidWorker.length+snapshotReview.length+openClientInvoices.length+openDrafts.length+unreviewedMail.length,
   warn:unpaidWorker.length+snapshotReview.length+openClientInvoices.length+openDrafts.length+unreviewedMail.length>0||historicalSettlement>0,
   summary:'Ирсэн инвойс шалгалт, гэрээт болон харилцагчийн нээлттэй нэхэмжлэх, төлбөрийн үйл явдал, хянаагүй имэйл. Илгээсэн, шилжүүлэг, банкны орлого тусдаа.',
   metrics:[
    {label:'Ирсэн, төлөгдөөгүй',value:unavailable.includes('worker_invoices')||unavailable.includes('office_contractor_settings')?'Тодорхойгүй':formatHqNumber(unpaidRegular.length),hint:'14 хоногийн мөчлөг'},
    {label:'Нэг удаагийн төлбөр',value:unavailable.includes('worker_invoices')||unavailable.includes('office_contractor_settings')?'Тодорхойгүй':formatHqNumber(unpaidOccasional.length),hint:'14 хоногийн мөчлөгөөс тусдаа'},
    {label:'Түүхэн тэмдэглэл',value:unavailable.includes('worker_invoices')&&unavailable.includes('office_invoice_snapshots')?'Тодорхойгүй':formatHqNumber(historicalSettlement),hint:'Төлөгдөөгүй дохио биш. Эзэмшигч нэг удаа тэмдэглэнэ'},
    {label:'Төлбөр баталгаажаагүй',value:unavailable.includes('office_invoice_snapshots')?'Тодорхойгүй':formatHqNumber(snapshotReview.length),hint:'Одоогийн мөчлөг. Тодорхойгүй нь төлөгдөөгүй гэсэн үг биш'},
    {label:'Нээлттэй харилцагч инвойс',value:unavailable.includes('client_invoices')||unavailable.includes('office_client_drafts')?'Тодорхойгүй':formatHqNumber(openClientInvoices.length+openDrafts.length)},
    {label:'Төлбөрийн үйл явдал',value:unavailable.includes('office_invoice_events')?'Тодорхойгүй':formatHqNumber(paymentEvents.length)},
    {label:'Хянаагүй инвойс имэйл',value:unavailable.includes('office_invoice_mail')?'Тодорхойгүй':formatHqNumber(unreviewedMail.length+incomingMailWork.length)}
   ],
   records:financeRecords,
   links:[{href:hqFinancePayrun,label:'Төлбөрийн дэлгэц'},{href:hqFinanceIncoming,label:'Ирсэн инвойс'},{href:hqFinanceClients,label:'Харилцагчийн нэхэмжлэх'}],
   notes:['HQ-аас төлбөр хийхгүй. Unknown төлөвийг төлөгдөөгүй гэж үзэхгүй.']
  }),
  sales:room({
   id:'sales',label:'Борлуулалт',short:'Борлуулалт',count:openSalesItems,warn:openSalesItems>0,
   summary:'Нээлттэй тендер, лийд, компанийн ажлын бүртгэл, идэвхтэй харилцагч, вэб болон хайлтын ажил.',
   metrics:[
    {label:'Нээлттэй тендер/лийд',value:formatHqNumber(tenderItems.length),hint:tenders.storage==='stored'?'Хадгалсан скан':'Судалгааны жагсаалт эсвэл хоосон'},
    {label:'Нээлттэй ажлын бүртгэл',value:formatHqNumber(openWork.length)},
    {label:'Идэвхтэй харилцагч',value:formatHqNumber(activeClients.length)},
    {label:'Скан',value:tenders.snapshot.scannedAt?formatPerth(tenders.snapshot.scannedAt):'Скан хийгдээгүй'}
   ],
   records:salesRecords,
   links:[{href:hqSalesTenders,label:'Тендер нээх'},{href:hqSalesInbox,label:'Ажлын хайрцаг'}],
   notes:[tenders.note||'Гадаад холбоо барих, тендер илгээх нь эзэмшигчийн зөвшөөрөлтэй.']
  }),
  archive:room({
   id:'archive',label:'Дундын Архив',short:'Архив',count:officeDocuments.length+documentFiles.length,warn:false,
   summary:'Архив бол алба биш, төв шүүгээ: Компани, Хүний нөөц, Үйл ажиллагаа, Санхүү. Өдрийн цагийн архив устахгүй. Инвойс зөвхөн төлөгдсөн үед нэг удаа архивлана.',
   metrics:[
    {label:'Баримтын бүртгэл',value:formatHqNumber(officeDocuments.length)},
    {label:'Хадгалсан файл',value:formatHqNumber(documentFiles.length)},
    {label:'Идэвхтэй баримт',value:formatHqNumber(officeDocuments.filter(row=>text(row.status)==='active').length)},
    {label:'Сүүлийн хуулалт',value:documentFiles[0]?formatPerth(text(documentFiles[0].created_at)):'Хоосон'}
   ],
   records:archiveRecords,
   links:[{href:hqArchiveCabinet,label:'Шүүгээ'},{href:hqArchiveDocuments,label:'Баримт нээх'},{href:hqArchiveMail,label:'Имэйлийн эх сурвалж'}],
   notes:['Архив бол шүүгээ: Компани, Хүний нөөц, Үйл ажиллагаа, Санхүү.']
  }),
  audit:room({
   id:'audit',label:'Аудит',short:'Аудит',count:auditExceptions.length,warn:auditExceptions.length>0,
   summary:'Сүүлийн аудитын бүртгэл болон эх бүртгэлээс гарсан бодит зөрчил.',
   metrics:[
    {label:'Зөрчлийн туг',value:formatHqNumber(auditExceptions.length)},
    {label:'Аудитын бүртгэл',value:formatHqNumber(auditLogs.length)},
    {label:'Батлагдаагүй ажил',value:formatHqNumber(unapprovedCount)},
    {label:'Дуусах индукц',value:formatHqNumber(pendingInductions.length)}
   ],
   records:auditRecords,
   links:[{href:hqAuditFindings,label:'Дүгнэлт нээх'},{href:hqAuditReconcile,label:'Төлбөр тулгах'}],
   notes:['Хараат бус аудит албадын үр дүнг шалгаж эзэмшигчид тайлагнана.']
  })
 };

 const roomSources:Record<string,string[]>={
  ops:['work_entries','unapproved_work'],
  finance:['worker_invoices','client_invoices','office_client_drafts','office_invoice_events','office_invoice_mail','office_invoice_snapshots','office_contractor_settings'],
  hr:['workers','project_inductions','worker_documents','certificates','office_documents'],
  sales:['office_company_records','tenders'],
  archive:['office_documents','office_document_files'],
  audit:['audit_logs','work_entries','project_inductions','worker_invoices','office_invoice_snapshots','office_invoice_mail','office_company_records'],
  ceo:['work_entries','worker_invoices','client_invoices','office_company_records']
 };
 for(const room of Object.values(rooms)){
  const missing=(roomSources[room.id]??[]).filter(source=>unavailable.includes(source));
  if(missing.length){
   room.summary=`Энэ өрөөний зарим эх бүртгэл уншигдсангүй: ${missing.join(', ')}. Тоо болон жагсаалтыг бүрэн гэж бүү үз.`;
   room.metrics=room.metrics.map(metric=>({...metric,value:metric.value==='0'?'Тодорхойгүй':metric.value}));
  }else if(!room.records.length){
   room.summary=room.summary||'Энэ өрөөнд харуулах нээлттэй бүртгэл алга.';
  }
  room.notes=[...room.notes,`Шинэчилсэн: ${formatPerth(generatedAt)}`];
  room.warn=room.records.length>0||missing.length>0;
 }

 return {generatedAt,today,source:'live',rooms,handoffs:HQ_HANDOFFS,unavailable};
}

const HQ_LOOKAHEAD_LABEL='30 хоногт дуусах эсвэл pending';
function boardApprovalsHint(count:number){return count;}

export function hqLoadFailure(today=getPerthIsoDate()){
 return emptyHqSummary(today);
}
