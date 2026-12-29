'use server';

import {z} from 'zod';
import {revalidatePath} from 'next/cache';
import {getSessionProfile} from '@/lib/auth/session';
import {createServerSupabaseClient} from '@/lib/supabase/server';
import {writeAuditLog} from '@/lib/audit';
import {getPerthIsoDate} from '@/lib/operations/dates';
import {invoiceSnapshotSchema} from '@/lib/office/invoice-snapshot';
import {invoiceState,type InvoiceEvent} from '@/lib/office/invoice-events';
import {classifySnapshotInvoice,classifyWorkerInvoice,HISTORICAL_SETTLEMENT_NOTE} from '@/lib/office/hq-finance';
import {markOfficeInvoicePaid} from '@/app/actions/invoice-events';

export type HistoricalSettlementRow={
 key:string;
 kind:'worker'|'snapshot';
 id:string;
 invoiceNumber:string;
 name:string;
 period:string;
 status:string;
 amountLabel:string;
};

async function admin(){
 const session=await getSessionProfile();
 if(!session||session.profile.role!=='admin'||!session.profile.is_active)return null;
 return session;
}

export async function listHistoricalSettlements():Promise<{ok:true;rows:HistoricalSettlementRow[]}|{ok:false;message:string}>{
 const session=await admin();
 if(!session)return {ok:false,message:'Finance admin access required.'};
 const db=await createServerSupabaseClient();
 const today=getPerthIsoDate();
 const workers=await db.from('workers').select('id,full_name').limit(2000);
 const names=new Map((workers.data??[]).map(row=>[String(row.id),String(row.full_name??'Гэрээт')]));
 const settings=await db.from('office_contractor_settings').select('worker_id,engagement_group').limit(2000);
 const occasional=new Set((settings.data??[]).filter(row=>row.engagement_group==='occasional').map(row=>String(row.worker_id)));
 const first=await db.from('worker_invoices').select('id,worker_id,invoice_number,status,period_start,period_end,paid_at,total').limit(1000);
 const invoices=first.error?await db.from('worker_invoices').select('id,worker_id,invoice_number,payment_status,period_start,period_end,paid_at,total').limit(1000):first;
 if(invoices.error)return {ok:false,message:'Гэрээт инвойс уншигдсангүй.'};
 const rows:HistoricalSettlementRow[]=[];
  for(const raw of invoices.data??[]){
  const row=raw as {id:unknown;worker_id:unknown;invoice_number?:unknown;status?:unknown;payment_status?:unknown;period_start?:unknown;period_end?:unknown;paid_at?:unknown;total?:unknown};
  if(classifyWorkerInvoice(row,today,occasional.has(String(row.worker_id)))!=='historical')continue;
  rows.push({
   key:'worker:'+row.id,
   kind:'worker',
   id:String(row.id),
   invoiceNumber:String(row.invoice_number??'дугааргүй'),
   name:names.get(String(row.worker_id))??'Гэрээт',
   period:`${row.period_start??''} – ${row.period_end??''}`,
   status:String(row.status??row.payment_status??'төлөвгүй'),
   amountLabel:row.total==null?'Дүн бүртгэлгүй':`A$${Number(row.total).toFixed(2)}`
  });
 }
 const saved=await db.from('office_invoice_snapshots').select('payload').order('exported_at',{ascending:false}).limit(1).maybeSingle();
 const snapshot=invoiceSnapshotSchema.safeParse(saved.data?.payload);
 if(snapshot.success){
  const events:InvoiceEvent[]=[];
  for(let offset=0;;offset+=500){
   const page=await db.from('office_invoice_events').select('id,document_id,kind,source_digest,amount_cents,payment_date,reason,target_id,created_at').order('id').range(offset,offset+499);
   if(page.error)break;
   events.push(...(page.data??[]) as InvoiceEvent[]);
   if((page.data?.length??0)<500)break;
  }
  for(const doc of snapshot.data.documents){
   if(classifySnapshotInvoice(doc,snapshot.data.sourceDigest,events,today)!=='historical')continue;
   rows.push({
    key:'snapshot:'+doc.id,
    kind:'snapshot',
    id:doc.id,
    invoiceNumber:doc.invoiceNumber||'дугааргүй',
    name:doc.name||'Нийлүүлэгч',
    period:doc.workPeriod||'хугацаагүй',
    status:invoiceState(doc,snapshot.data.sourceDigest,events).status,
    amountLabel:doc.amountCents==null?'Дүн бүртгэлгүй':`A$${(doc.amountCents/100).toFixed(2)}`
   });
  }
 }
 return {ok:true,rows};
}

const settleInput=z.object({
 keys:z.array(z.string().min(3).max(220)).min(1).max(250),
 confirm:z.literal(true)
});

export async function settleHistoricalInvoices(value:unknown){
 const session=await admin();
 if(!session)return {ok:false,message:'Finance admin access required.'};
 const parsed=settleInput.safeParse(value);
 if(!parsed.success)return {ok:false,message:'Жагсаалтыг шалгаад баталгаажуулна уу.'};
 const listed=await listHistoricalSettlements();
 if(!listed.ok)return listed;
 const allowed=new Map(listed.rows.map(row=>[row.key,row]));
 const chosen=parsed.data.keys.map(key=>allowed.get(key)).filter((row):row is HistoricalSettlementRow=>!!row);
 if(chosen.length!==parsed.data.keys.length)return {ok:false,message:'Жагсаалт өөрчлөгдсөн. Дахин уншаад батална уу.'};
 const db=await createServerSupabaseClient();
 const today=getPerthIsoDate();
 const saved=await db.from('office_invoice_snapshots').select('payload').order('exported_at',{ascending:false}).limit(1).maybeSingle();
 const snapshot=invoiceSnapshotSchema.safeParse(saved.data?.payload);
 let settled=0;
 for(const row of chosen){
  if(row.kind==='worker'){
   const current=await db.from('worker_invoices').select('id,paid_at,status,payment_status').eq('id',row.id).maybeSingle();
   if(current.error||!current.data)return {ok:false,message:'Инвойс олдсонгүй. Дахин уншина уу.',settled};
   if(current.data.paid_at||String(current.data.status??current.data.payment_status)==='paid'){settled++;continue;}
   const patch:Record<string,string>={paid_at:new Date().toISOString()};
   if('status' in current.data)patch.status='paid';
   if('payment_status' in current.data)patch.payment_status='paid';
   const updated=await db.from('worker_invoices').update(patch).eq('id',row.id);
   if(updated.error){
    const fallback=await db.from('worker_invoices').update({paid_at:patch.paid_at,status:'paid'}).eq('id',row.id);
    if(fallback.error)return {ok:false,message:'Тэмдэглэл хадгалагдсангүй. Дахин оролдоно уу.',settled};
   }
   await writeAuditLog({action:'worker_invoice.historical_settlement',actorId:session.userId,entityId:row.id,entityTable:'worker_invoices',metadata:{note:HISTORICAL_SETTLEMENT_NOTE}});
   settled++;
   continue;
  }
  if(!snapshot.success)return {ok:false,message:'Инвойсын бүртгэл уншигдсангүй.',settled};
  const doc=snapshot.data.documents.find(item=>item.id===row.id);
  if(!doc||doc.amountCents==null||doc.amountCents<=0)return {ok:false,message:'Дүн тодорхойгүй инвойсыг энэ товчоор тэмдэглэхгүй.',settled};
  const events=await db.from('office_invoice_events').select('id,document_id,kind,source_digest,amount_cents,payment_date,reason,target_id,created_at').eq('document_id',doc.id);
  const state=invoiceState(doc,snapshot.data.sourceDigest,(events.data??[]) as InvoiceEvent[]);
  const remaining=Math.max(0,doc.amountCents-state.paid);
  if(remaining<=0){settled++;continue;}
  const result=await markOfficeInvoicePaid({
   id:crypto.randomUUID(),
   reviewId:crypto.randomUUID(),
   documentId:doc.id,
   digest:snapshot.data.sourceDigest,
   amount:remaining,
   day:today,
   expectedPaid:state.paid,
   reference:'',
   reviewNote:HISTORICAL_SETTLEMENT_NOTE
  });
  if(!result.ok)return {ok:false,message:result.message,settled};
  settled++;
 }
 revalidatePath('/office/hq');
 return {ok:true,message:`${settled} түүхэн бүртгэлийг төлөгдсөн гэж тэмдэглэлээ. Банкны шилжүүлэг хийгээгүй.`,settled};
}
