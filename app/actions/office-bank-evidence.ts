'use server';
import {getSessionProfile} from '@/lib/auth/session';
import {createServerSupabaseClient} from '@/lib/supabase/server';
import {cachedSnapshot,rememberSnapshot} from '@/lib/office/snapshot-cache';
import {validAbn} from '@/lib/office/foundation';
import {invoiceSnapshotSchema} from '@/lib/office/invoice-snapshot';
import {compareBankEvidence,normalizedBank} from '@/lib/office/bank-evidence';

export async function getInvoiceBankEvidence(documentId:string,digest:string){
 const session=await getSessionProfile();
 if(!session||session.profile.role!=='admin'||!session.profile.is_active)throw new Error('Finance admin access required.');
 if(typeof documentId!=='string'||!documentId||documentId.length>2000||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))throw new Error('Invalid source.');
 const db=await createServerSupabaseClient();
 let snapshot=cachedSnapshot(session.userId,digest);
 if(!snapshot){
  const r=await db.from('office_invoice_snapshots').select('payload').eq('source_digest',digest).maybeSingle();
  const p=invoiceSnapshotSchema.safeParse(r.data?.payload);
  if(r.error||!p.success)throw new Error('Invoice register unavailable.');
  snapshot=p.data;rememberSnapshot(session.userId,digest,snapshot);
 }
 const d=snapshot.documents.find(x=>x.id===documentId&&x.recordType==='invoice');
 if(!d)throw new Error('Invoice not found.');
 const printed=d.bankOnInvoice,abn=d.abn.replace(/\s/g,''),name=(x:string)=>x.trim().replace(/\s+/g,' ').toLowerCase();
 if(!validAbn(abn))return compareBankEvidence(undefined,printed);
 // Bind any saved account to the same unique contractor by ABN AND legal name.
 const r=await db.from('workers').select('id,full_name,abn,bsb,account_number').in('abn',[abn,d.abn,abn.replace(/^(\d{2})(\d{3})(\d{3})(\d{3})$/,'$1 $2 $3 $4')]).limit(12);
 if(r.error)throw new Error('Registered payee unavailable.');
 if(r.data?.length!==1||name(r.data[0].full_name)!==name(d.name))return compareBankEvidence(undefined,printed);
 const worker=r.data[0];
 const account=await db.from('worker_payment_details').select('account_name,bsb,account_number').eq('worker_id',worker.id).limit(2);
 if(account.error)throw new Error('Registered payee unavailable.');
 const primary=account.data?.length===1?normalizedBank(account.data[0].bsb,account.data[0].account_number,account.data[0].account_name):undefined;
 const older=normalizedBank(worker.bsb,worker.account_number,worker.full_name);
 if((account.data?.length??0)>1||primary&&older&&compareBankEvidence(primary,older).status==='different')
  return {status:'different' as const,registered:undefined,printed};
 return compareBankEvidence(primary??older,printed);
}
