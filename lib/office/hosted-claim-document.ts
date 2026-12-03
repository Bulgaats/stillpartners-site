import {reviewAgainstRegister} from './hosted-intake-rules';
import type {Candidate} from './hosted-intake';
import type {InvoiceSnapshot} from './invoice-snapshot';

export function hostedClaimDocuments(candidates:Candidate[],snapshot:InvoiceSnapshot|null):InvoiceSnapshot['documents']{
 const docs=snapshot?.documents??[];
 const additions:InvoiceSnapshot['documents']=[];
 for(const row of candidates){
  const {claim,hash}=row;
  if(!row.isNew||!claim||!hash||reviewAgainstRegister([...docs,...additions],claim,hash)!=='new')continue;
  const known=[...new Set([...docs,...additions].filter(d=>d.abn.replace(/\s/g,'')===claim.abn&&d.supplierId).map(d=>d.supplierId))];
  if(known.length>1)continue;
  additions.push({id:'GMAIL-'+hash,sourceHash:hash,supplierId:known[0]??'ABN-'+claim.abn,name:claim.issuer,...(claim.bank?{bankOnInvoice:claim.bank}:{}),
   abn:claim.abn,email:'',phone:'',invoiceNumber:claim.number,issueDate:'',workPeriod:claim.from+' – '+claim.to,
   received:row.received??'',amountCents:claim.cents,gst:'',currency:'AUD',tonnage:'',
   recordType:'invoice',approved:false,duplicateOf:'',flags:['Document received from work Gmail. Check original details before transfer.'],
   source:row.source,filename:row.filename,paidCents:0,paymentStatus:'Unknown',payments:[]});
  if(additions.length===60)break;
 }
 return additions;
}
