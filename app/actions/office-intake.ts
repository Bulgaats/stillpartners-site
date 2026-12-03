'use server';
import {randomBytes} from 'node:crypto';
import {revalidatePath} from 'next/cache';
import {getSessionProfile} from '@/lib/auth/session';
import {createServiceRoleSupabaseClient} from '@/lib/supabase/server';
import {getPerthIsoDate} from '@/lib/operations/dates';
import {validDate} from '@/lib/office/foundation';
import {payrunPeriod} from '@/lib/office/payrun';
import {inspectHostedIntake} from '@/lib/office/hosted-intake';
import {hostedClaimDocuments} from '@/lib/office/hosted-claim-document';
import {loadOfficeFinance} from './office-finance';

export async function pullWorkInvoices(payday:string){
 const session=await getSessionProfile();
 if(!session||session.profile.role!=='admin'||!session.profile.is_active)return {ok:false,message:'Finance admin access required.'};
 if(typeof payday!=='string'||!validDate(payday))return {ok:false,message:'Эхлээд цалин тавих өдрөө сонгоно уу.'};
 try{
  const period=payrunPeriod(payday)!;
  const {snapshot}=await loadOfficeFinance(period.from,period.to,false);
  const result=await inspectHostedIntake(session.userId,period.from,period.to,getPerthIsoDate(),snapshot,true);
  const docs=hostedClaimDocuments(result.rows,snapshot);
  let count=0;
  if(docs.length){
   const db=createServiceRoleSupabaseClient();
   if(!db)return {ok:false,message:'Шинэ баримт хадгалах холболт бэлэн биш.'};
   const {data,error}=await db.rpc('office_append_work_claims',{p_expected:snapshot?.sourceDigest??null,p_next:randomBytes(32).toString('hex'),p_owner:session.userId,p_claims:docs});
   if(error)return {ok:false,message:'Шинэ импортыг баталгаажуулсангүй. Дахин татна уу.'};
   count=Number(data);
  }
  revalidatePath('/office/payrun');
  return {ok:true,message:(count?count+' шинэ инвойс бүртгэлд орлоо.':'Шинээр бүртгэх инвойс энэ шалгалтаар илрээгүй.')+(result.partial||result.failures?' Имэйл шалгалт бүрэн дуусаагүй.':'')};
 }catch{return {ok:false,message:'Ажлын Gmail-ийг татаж чадсангүй. Өмнөх бүртгэл хэвээр.'};}
}
