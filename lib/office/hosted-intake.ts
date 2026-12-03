import 'server-only';
import {createHash} from 'node:crypto';
import {labeledInvoiceXlsx} from './invoice-xlsx';
import {labeledInvoiceCsv} from './invoice-csv';
import {invoiceAttachmentFormat} from './hosted-attachment-format';
import {hostedInvoiceOcr} from './hosted-ocr';
import {getResolvedPDFJS} from 'unpdf';
import {gmailGet,gmailToken,flattenParts,type GmailPart} from './cloud/gmail';
import {alreadySaved,gmailInvoiceQuery,parseHostedInvoiceText,parsePrintedBankDetails,reviewAgainstRegister,type ParsedClaim} from './hosted-intake-rules';
import {payrollWorkBucket,type WorkBucket} from './payrun';
import type {InvoiceSnapshot} from './invoice-snapshot';

const account='work@stillpartners.net';
const buyerAbn='62687072420';
const maxBytes=5*1024*1024;
async function textFromPdf(bytes:Buffer){
 const {getDocument}=await getResolvedPDFJS();
 const task=getDocument({data:Uint8Array.from(bytes),useWasm:false,stopAtErrors:true});
 try{
  const pdf=await task.promise;
  if(pdf.numPages>8)return '';
  const lines:string[]=[];
  for(let i=1;i<=pdf.numPages;i++){
   const page=await pdf.getPage(i),content=await page.getTextContent();
   const rows:{y:number;items:{x:number;end:number;text:string}[]}[]=[];
   for(const item of content.items){
    if(!('str' in item)||!item.str.trim())continue;
    const x=item.transform[4],y=item.transform[5];
    let row=rows.find(r=>Math.abs(r.y-y)<2);
    if(!row){row={y,items:[]};rows.push(row);}
    row.items.push({x,end:x+item.width,text:item.str.trim()});
   }
   for(const row of rows.sort((a,b)=>b.y-a.y)){
    let line='',end=-Infinity;
    for(const item of row.items.sort((a,b)=>a.x-b.x)){
     if(line)line+=item.x-end>18?'    ':' ';
     line+=item.text;end=item.end;
    }
    lines.push(line);
    if(lines.length>800)return '';
   }
  }
  return lines.join('\n');
 }finally{await task.destroy();}
}
export type Candidate={key:string;filename:string;source:string;reason:string;claim:ParsedClaim|null;inCycle:boolean;bucket?:WorkBucket;isNew?:boolean;received?:string;hash?:string};
type Listing={messages?:{id:string}[];nextPageToken?:string};
export async function inspectHostedIntake(owner:string,from:string,to:string,today:string,snapshot:InvoiceSnapshot|null,allowOcr=false){
 const token=await gmailToken(owner);
 const profile=await gmailGet(token,'profile');
 if(String(profile.emailAddress??'').toLowerCase()!==account)throw new Error('Wrong mailbox');
 const docs=snapshot?.documents??[],ids:string[]=[];let curs:string|undefined;
 for(let n=0;n<3;n++){
  const page:Listing=await gmailGet(token,'messages',{q:gmailInvoiceQuery(from),maxResults:'20',...(curs?{pageToken:curs}:{})});
  ids.push(...(page.messages??[]).map(m=>m.id).filter(id=>/^[a-f0-9]{12,64}$/i.test(id)));
  curs=page.nextPageToken;
  if(!curs)break;
 }
 let ocrLeft=allowOcr?2:0;
 async function read(id:string):Promise<Candidate[]>{
  const source='https://mail.google.com/mail/u/work@stillpartners.net/#all/'+id;
  const mail=await gmailGet(token,'messages/'+id,{format:'full'});
  const parts=flattenParts(mail.payload as GmailPart).filter(p=>!!p.body&&(p.filename||p.mimeType?.startsWith('image/')));
  if(!parts.length){
   if(docs.some(d=>d.source.endsWith('/'+id)))return [];
   return [{key:id,source,filename:'Имэйлийн текст',claim:null,reason:'Инвойсын хавсралт алга. Имэйлийг нээж шалгана уу.',inCycle:false}];
  }
  const output:Candidate[]=[];
  for(const part of parts.slice(0,12)){
   const filename=(part.filename??'').slice(0,180),key=id+':'+(part.partId??'');
   if((!filename||parts.filter(p=>p.filename===filename).length===1)&&alreadySaved(docs,id,filename,parts.length))continue;
   const dateVal=Number(mail.internalDate);
   const received=Number.isFinite(dateVal)&&dateVal>0&&dateVal<8.64e15?new Date(dateVal).toISOString():'';
   const base={key,source,filename:filename||'Имэйлд хавсаргасан зураг',claim:null,inCycle:false,received};
   if((part.body?.size??0)>maxBytes){
    output.push({...base,reason:'Эх баримтын төрөл эсвэл хэмжээ автомат уншилтад тохирохгүй.'});continue;
   }
   try{
    const encoded=part.body?.data??(part.body?.attachmentId?(await gmailGet(token,'messages/'+id+'/attachments/'+encodeURIComponent(part.body.attachmentId))).data:null);
    if(typeof encoded!=='string'||encoded.length>maxBytes*1.4)throw new Error('Unavailable PDF');
    const bytes=Buffer.from(encoded,'base64url');
    if(bytes.length>maxBytes)throw new Error('Oversize PDF');
    const hash=createHash('sha256').update(bytes).digest('hex');
    if(docs.some(d=>d.sourceHash===hash))continue;
    const format=invoiceAttachmentFormat(bytes,filename);
    const pdf=format==='pdf',picture=['png','jpeg','webp','tiff'].includes(format);
    let text=pdf?await textFromPdf(bytes):format==='csv'?labeledInvoiceCsv(bytes.toString('utf8'),filename):format==='xlsx'?labeledInvoiceXlsx(bytes):'';
    let claim=parseHostedInvoiceText(text,buyerAbn);
    if(!claim&&(picture||pdf)&&ocrLeft>0){ocrLeft--;const read=await hostedInvoiceOcr(bytes,pdf);if(read)text=read;claim=parseHostedInvoiceText(text,buyerAbn);}
    if(!claim){output.push({...base,reason:picture&&!text?'Зургийн инвойс. Автоматаар дахин уншуулах бол «Шинэ имэйл татах» дээр дарна уу.':'Эх баримтын огноо, нийлүүлэгч, эсвэл дүнг найдвартай ялгаагүй.'});continue;}
    const decision=reviewAgainstRegister(docs,claim,hash);
    if(decision==='duplicate')continue;
    const bucket=payrollWorkBucket(claim,from,to,today);
    const reason=decision==='revision'?'Ижил төстэй бүртгэл байна. Давхар тооцоогүй.':bucket==='crosses'?'Хоёр мөчлөг дамнасан.':bucket==='cycle'?'Энэ мөчлөгийн шинэ баримт.':bucket==='later'?'Мөчлөгөөс хойш хийсэн ажил.':bucket==='earlier'?'Өмнөх мөчлөгийн ажил.':'Ажилласан огноог шалгана уу.';
    output.push({...base,claim,hash,inCycle:bucket==='cycle',bucket:decision==='revision'?'review':bucket,isNew:decision==='new'&&(bucket==='cycle'||bucket==='later'||bucket==='earlier'),reason});
   }catch{output.push({...base,reason:'Хавсралтыг уншиж чадсангүй. Эх хувийг нээж шалгана уу.'});}
  }
  if(parts.length>12)output.push({key:id+':more',source,filename:'Нэмэлт хавсралтууд',claim:null,inCycle:false,reason:'Үлдсэн хавсралтуудыг эх имэйлээс үзнэ үү.'});
  return output;
 }
 const unique=[...new Set(ids)],rows:Candidate[]=[];let failures=0;
 for(let i=0;i<unique.length;i+=6){
  const batch=await Promise.allSettled(unique.slice(i,i+6).map(read));
  for(const [idx,result] of batch.entries()){
   if(result.status==='fulfilled')rows.push(...result.value);
   else{failures++;const id=unique[i+idx];rows.push({key:id,source:'https://mail.google.com/mail/u/work@stillpartners.net/#all/'+id,filename:'Уншиж чадаагүй имэйл',claim:null,inCycle:false,reason:'Эх имэйлийг нээж шалгана уу.'});}
  }
 }
 const hashes=new Set<string>();
 const distinct=rows.filter(r=>{if(!r.hash)return true;if(hashes.has(r.hash))return false;hashes.add(r.hash);return true;});
 return {rows:distinct,failures,partial:!!curs,checkedAt:new Date().toISOString()};
}

export async function readInvoiceBankFromGmail(owner:string,doc:InvoiceSnapshot['documents'][number]){
 if(!doc.source||!doc.filename)return;
 const link=new URL(doc.source);
 if(link.protocol!=='https:'||link.hostname!=='mail.google.com')return;
 const id=link.hash.match(/^#(?:all|inbox)\/([a-f0-9]{12,64})$/i)?.[1]??link.searchParams.get('th');
 if(!id||!/^[a-f0-9]{12,64}$/i.test(id))return;
 const token=await gmailToken(owner);
 const profile=await gmailGet(token,'profile');
 if(String(profile.emailAddress??'').toLowerCase()!==account)return;
 const mail=await gmailGet(token,'messages/'+id,{format:'full'});
 const candidates=flattenParts(mail.payload as GmailPart).filter(p=>p.filename?.normalize('NFKC').trim()===doc.filename.normalize('NFKC').trim());
 if(candidates.length!==1)return;
 const p=candidates[0];if(!p.body||(p.body.size??0)>maxBytes)return;
 const raw=p.body.data??(p.body.attachmentId?(await gmailGet(token,'messages/'+id+'/attachments/'+encodeURIComponent(p.body.attachmentId))).data:null);
 if(typeof raw!=='string'||raw.length>maxBytes*1.4)return;
 const bytes=Buffer.from(raw,'base64url');
 if(!bytes.length||bytes.length>maxBytes)return;
 if(doc.sourceHash&&createHash('sha256').update(bytes).digest('hex')!==doc.sourceHash)return;
 const format=invoiceAttachmentFormat(bytes,doc.filename);
 // Only read printed bank evidence from the exact original. Do not turn OCR
 // digits into verified banking details unless they match the registered payee.
 const pdf=format==='pdf';
 let body=pdf?await textFromPdf(bytes):format==='csv'?labeledInvoiceCsv(bytes.toString('utf8'),doc.filename):format==='xlsx'?labeledInvoiceXlsx(bytes):'';
 let bank=parsePrintedBankDetails(body);
 if(!bank&&(pdf||['png','jpeg','webp','tiff'].includes(format))){
  body=await hostedInvoiceOcr(bytes,pdf);
  bank=parsePrintedBankDetails(body);
 }
 return bank;
}
