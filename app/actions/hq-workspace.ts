'use server';

import {getSessionProfile} from '@/lib/auth/session';
import {canAccessOperations} from '@/lib/auth/roles';
import {officeData} from '@/lib/office/data';
import {validDate} from '@/lib/office/foundation';
import {loadOfficeFinance} from '@/app/actions/office-finance';
import {getOperationsWorkspaceData} from '@/lib/operations/data';
import {addIsoDays,getPerthIsoDate} from '@/lib/operations/dates';
import {payrunPeriod,upcomingPayday} from '@/lib/office/payrun';
import {createServiceRoleSupabaseClient} from '@/lib/supabase/server';
import {cloudConfig,gmailConfig} from '@/lib/office/cloud/config';
import {inspectHostedIntake} from '@/lib/office/hosted-intake';
import type {OfficeData} from '@/lib/office/foundation';
import type {CompanyManagementData} from '@/components/office/company-management';
import type {InvoiceEvent} from '@/lib/office/invoice-events';
import type {InvoiceSnapshot} from '@/lib/office/invoice-snapshot';
import type {MacSync} from '@/lib/office/mac-sync';
import type {Candidate} from '@/lib/office/hosted-intake';

export type HqWorkspaceBundle={
 today:string;
 from:string;
 to:string;
 finance:boolean;
 data:OfficeData;
 management:CompanyManagementData;
 snapshot:InvoiceSnapshot|null;
 invoiceEvents:InvoiceEvent[];
 macSync:MacSync;
 financeError:string;
 mail:{connected:boolean;account:string|null;connectedAt:string|null;gmailReady:boolean;aiEnabled:boolean}|null;
};

function rangeFor(today:string,query:{from?:string;to?:string;payday?:string}){
 const cycle=query.payday&&validDate(query.payday)?payrunPeriod(query.payday):null;
 let from=query.from&&validDate(query.from)?query.from:cycle?.from??addIsoDays(today,-120);
 let to=query.to&&validDate(query.to)?query.to:cycle?.to??today;
 if(from>to){const swap=from;from=to;to=swap;}
 const wideFrom=addIsoDays(today,-120);
 if(from>wideFrom)from=wideFrom;
 if(to<today)to=today;
 return {from,to};
}

export async function loadHqWorkspaceBundle(query:{from?:string;to?:string;payday?:string}={}):Promise<HqWorkspaceBundle>{
 const session=await getSessionProfile();
 if(!session||!canAccessOperations(session.profile.role)||!session.profile.is_active)throw new Error('Office access required.');
 const today=getPerthIsoDate();
 const {from,to}=rangeFor(today,query);
 const finance=session.profile.role==='admin';
 const [data,existing]=await Promise.all([
  officeData(finance,from,to),
  getOperationsWorkspaceData({session,rangeStart:from,rangeEnd:to,includeLegacyWork:false,includeClientInvoices:finance})
 ]);
 data.viewerId=session.userId;
 let snapshot:InvoiceSnapshot|null=null;
 let invoiceEvents:InvoiceEvent[]=[];
 let macSync:MacSync={devices:[],receipts:[]};
 let financeError='';
 let clientInvoices=existing.clientInvoices;
 if(finance){
  try{
   const loaded=await loadOfficeFinance(from,to,true);
   snapshot=loaded.snapshot;
   invoiceEvents=loaded.invoiceEvents;
   macSync=loaded.macSync;
   clientInvoices=loaded.clientInvoices;
  }catch(error){
   financeError=error instanceof Error?error.message:'Санхүүгийн бүртгэл ачаалагдсангүй.';
  }
 }
 let mail:HqWorkspaceBundle['mail']=null;
 if(finance){
  const db=createServiceRoleSupabaseClient();
  const box=db?await db.from('office_cloud_mailboxes').select('account,connected_at').eq('owner_id',session.userId).maybeSingle():{data:null};
  const gmail=gmailConfig();
  mail={
   connected:!!box.data&&gmail.ready,
   account:box.data?.account?String(box.data.account):null,
   connectedAt:box.data?.connected_at?String(box.data.connected_at):null,
   gmailReady:gmail.ready,
   aiEnabled:cloudConfig().enabled
  };
 }
 return {
  today,from,to,finance,data,
  management:{clients:existing.clients,projects:existing.projects,clientInvoices,isFinanceAdmin:existing.isFinanceAdmin},
  snapshot,invoiceEvents,macSync,financeError,mail
 };
}

export async function loadHqLiveInvoices(payday:string):Promise<{ok:true;rows:Candidate[];checkedAt:string;partial:boolean;failures:number}|{ok:false}>{
 const session=await getSessionProfile();
 if(!session||session.profile.role!=='admin'||!session.profile.is_active)return {ok:false};
 const today=getPerthIsoDate();
 const selected=validDate(payday)?payday:upcomingPayday(today);
 const range=payrunPeriod(selected);
 if(!range)return {ok:false};
 try{
  const finance=await loadOfficeFinance(range.from,range.to,false);
  const result=await inspectHostedIntake(session.userId,range.from,range.to,today,finance.snapshot);
  return {ok:true,rows:result.rows,checkedAt:result.checkedAt,partial:result.partial,failures:result.failures};
 }catch{
  return {ok:false};
 }
}
