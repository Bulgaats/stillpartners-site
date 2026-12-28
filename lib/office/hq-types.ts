import {BILLING_HOURS_PER_TONNE} from './tonnage';
import {workspaceHref} from './hq-workspace';

export const HQ_TIMEZONE='Australia/Perth';
export const HQ_EXPIRY_DAYS=30;

export type HqRoomId='owner'|'ceo'|'hr'|'ops'|'finance'|'sales'|'archive'|'audit';

export type HqMetric={label:string;value:string;hint?:string};

export type HqRecord={
 id:string;
 title:string;
 detail:string;
 at:string|null;
 href?:string;
};

export type HqLink={href:string;label:string};

export type HqRoom={
 id:HqRoomId;
 label:string;
 short:string;
 count:number;
 warn:boolean;
 summary:string;
 metrics:HqMetric[];
 records:HqRecord[];
 links:HqLink[];
 notes:string[];
};

export type HqHandoff={from:HqRoomId;to:HqRoomId;label:string};

export type HqSummary={
 generatedAt:string;
 today:string;
 source:'live';
 rooms:Record<HqRoomId,HqRoom>;
 handoffs:HqHandoff[];
 unavailable:string[];
};

export const HQ_ROOM_ORDER:HqRoomId[]=['owner','ceo','hr','ops','finance','sales','archive','audit'];

export const HQ_HANDOFFS:HqHandoff[]=[
 {from:'ops',to:'finance',label:'Цаг → нэхэмжлэх'},
 {from:'hr',to:'ops',label:'Индукц → талбай'},
 {from:'sales',to:'ops',label:'Ажил → баг'},
 {from:'ops',to:'archive',label:'Ажил → архив'},
 {from:'finance',to:'archive',label:'Баримт → архив'},
 {from:'hr',to:'archive',label:'Бичиг → архив'},
 {from:'audit',to:'ceo',label:'Аудит → CEO'}
];

export function billingTonnes(hours:number){
 if(!Number.isFinite(hours)||hours<=0)return 0;
 return hours/BILLING_HOURS_PER_TONNE;
}

export function formatHqNumber(value:number,digits=0){
 if(!Number.isFinite(value))return '0';
 return new Intl.NumberFormat('en-AU',{maximumFractionDigits:digits,minimumFractionDigits:digits}).format(value);
}

export function formatPerth(value:string|null|undefined){
 if(!value)return 'Цаг бүртгэгдээгүй';
 const date=new Date(value);
 if(Number.isNaN(date.getTime())){
  if(/^\d{4}-\d{2}-\d{2}$/.test(value))return `${value.split('-').reverse().join('.')} AWST`;
  return 'Цаг бүртгэгдээгүй';
 }
 return `${new Intl.DateTimeFormat('en-AU',{timeZone:HQ_TIMEZONE,day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(date)} AWST`;
}

export function daysUntil(isoDate:string,today:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)||!/^\d{4}-\d{2}-\d{2}$/.test(today))return null;
 return Math.round((Date.parse(isoDate+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);
}

export function isExpiringSoon(isoDate:string|null|undefined,today:string,windowDays=HQ_EXPIRY_DAYS){
 if(!isoDate)return false;
 const days=daysUntil(isoDate,today);
 return days!==null&&days<=windowDays;
}

export function isUnpaidWorkerInvoice(row:{status?:string|null;payment_status?:string|null;paid_at?:string|null}){
 const status=String(row.status??'').toLowerCase();
 const payment=String(row.payment_status??'').toLowerCase();
 if(row.paid_at)return false;
 if(status==='paid'||status==='cancelled'||payment==='paid'||payment==='cancelled')return false;
 return true;
}

export function isOpenClientInvoice(row:{payment_status?:string|null;paid_at?:string|null}){
 const payment=String(row.payment_status??'').toLowerCase();
 if(row.paid_at)return false;
 return payment!=='paid'&&payment!=='cancelled'&&payment!=='draft';
}

export function clientInvoiceMoneyLabel(row:{payment_status?:string|null;paid_at?:string|null}){
 const payment=String(row.payment_status??'').toLowerCase();
 const sent=payment==='sent'||payment==='paid'||Boolean(row.paid_at);
 const bank=payment==='paid'||Boolean(row.paid_at);
 return `Илгээсэн: ${sent?'тийм':'үгүй'} · Шилжүүлэг: тодорхойгүй · Банк: ${bank?'бүртгэгдсэн':'бүртгэгдээгүй'}`;
}

export function isOpenClientDraft(status:string|null|undefined){
 return status==='draft'||status==='approved';
}

export function isUnreviewedInvoiceMail(status:string|null|undefined){
 return ['preview','queued','sending','blocked','failed','unknown'].includes(String(status??''));
}

export function isOpenCompanyWork(status:string|null|undefined){
 return !['completed','cancelled','confirmed','superseded'].includes(String(status??''));
}

export function snapshotNeedsPaymentReview(status:string){
 return status!=='Paid'&&status!=='Archived';
}

export function ceoReviewTotal(counts:{
 unapprovedWork:number;
 unpaidWorkerInvoices:number;
 snapshotPaymentReview:number;
 openClientInvoices:number;
 openClientDrafts:number;
 unreviewedInvoiceMail:number;
 pendingInductions:number;
 expiringDocuments:number;
 openSalesItems:number;
 auditExceptions:number;
}){
 return counts.unapprovedWork
  +counts.unpaidWorkerInvoices
  +counts.snapshotPaymentReview
  +counts.openClientInvoices
  +counts.openClientDrafts
  +counts.unreviewedInvoiceMail
  +counts.pendingInductions
  +counts.expiringDocuments
  +counts.openSalesItems
  +counts.auditExceptions;
}

export function emptyHqSummary(today:string,generatedAt=new Date().toISOString()):HqSummary{
 const blank=(id:HqRoomId,label:string,short:string,links:HqLink[]):HqRoom=>({
  id,label,short,count:0,warn:false,summary:'Энэ өрөөнд харуулах нээлттэй бүртгэл алга.',metrics:[],records:[],links,notes:['Энэ өрөө зөвхөн уншина. Оффис болон банкны бүртгэл өөрчлөгдөхгүй.']
 });
 return {
  generatedAt,today,source:'live',unavailable:['HQ summary'],
  handoffs:HQ_HANDOFFS,
  rooms:{
   owner:blank('owner','Эзэмшигч','Эзэмшигч',[{href:workspaceHref({room:'ops',view:'daily'}),label:'Үйл ажиллагаа'}]),
   ceo:blank('ceo','CEO · Захирал','CEO',[{href:workspaceHref({room:'ops',view:'daily'}),label:'Үйл ажиллагаа'},{href:workspaceHref({room:'finance',view:'payrun'}),label:'Санхүү'},{href:workspaceHref({room:'sales',view:'tenders'}),label:'Борлуулалт'}]),
   hr:blank('hr','Хүний нөөц','Хүний нөөц',[{href:workspaceHref({room:'hr',view:'roster'}),label:'Компанийн бүртгэл'},{href:workspaceHref({room:'hr',view:'connections'}),label:'Холболт'}]),
   ops:blank('ops','Үйл ажиллагаа','Үйл ажиллагаа',[{href:workspaceHref({room:'ops',view:'daily'}),label:'Үйл ажиллагаа нээх'},{href:workspaceHref({room:'ops',view:'history'}),label:'Өдрийн бүртгэл'}]),
   finance:blank('finance','Санхүү','Санхүү',[{href:workspaceHref({room:'finance',view:'payrun'}),label:'Төлбөрийн дэлгэц'},{href:workspaceHref({room:'finance',view:'incoming'}),label:'Ирсэн инвойс'},{href:workspaceHref({room:'finance',view:'clients'}),label:'Харилцагчийн нэхэмжлэх'}]),
   sales:blank('sales','Борлуулалт','Борлуулалт',[{href:workspaceHref({room:'sales',view:'tenders'}),label:'Тендер нээх'},{href:workspaceHref({room:'sales',view:'inbox'}),label:'Ажлын хайрцаг'}]),
   archive:blank('archive','Дундын Архив','Архив',[{href:workspaceHref({room:'archive',view:'documents'}),label:'Баримт нээх'},{href:workspaceHref({room:'archive',view:'mail'}),label:'Имэйлийн эх сурвалж'}]),
   audit:blank('audit','Аудит','Аудит',[{href:workspaceHref({room:'audit',view:'findings'}),label:'Дүгнэлт нээх'},{href:workspaceHref({room:'audit',view:'reconcile'}),label:'Төлбөр тулгах'}])
  }
 };
}
