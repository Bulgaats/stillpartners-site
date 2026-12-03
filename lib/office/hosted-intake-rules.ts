import {validDate} from './foundation';
import {invoicePeriod} from './reconciliation';
import type {InvoiceSnapshot} from './invoice-snapshot';

export type BankOnInvoice={bsb:string;account:string;payee?:string};
export type ParsedClaim={issuer:string;abn:string;number:string;from:string;to:string;cents:number;bank?:BankOnInvoice};
const validAbn=(s:string)=>/^\d{11}$/.test(s)&&[10,1,3,5,7,9,11,13,15,17,19].reduce((total,w,i)=>total+(Number(s[i])-(i===0?1:0))*w,0)%89===0;
const dates='(\\d{2})[/-](\\d{2})[/-](\\d{4})';
function parseStructuredInvoice(text:string,buyerAbn:string):ParsedClaim|null{
 const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(!lines.some(x=>/^(?:tax )?invoice$/i.test(x)))return null;
 const buyerLine=lines.findIndex(x=>/\bBill\s+To\b/i.test(x)&&/^From\s{2,}/i.test(x));
 const ids=lines.slice(buyerLine+1,buyerLine+6).join('\n').match(/\bABN\s*:\s*[\d ]{11,18}/gi);
 if(buyerLine<0||ids?.length!==2)return null;
 const [abn,buyer]=ids.map(x=>x.replace(/\D/g,''));
 if(!validAbn(abn)||buyer!==buyerAbn||abn===buyer)return null;
 const issuer=lines[buyerLine+1]?.split(/\s{2,}/)[0]??'';
 if(!issuer||issuer.length>120||!/\p{L}/u.test(issuer))return null;
 const n=lines.findIndex(x=>/^Invoice Number\b/i.test(x));
 const number=n<0?'':lines[n+1]?.split(/\s{2,}/)[0]??'';
 if(!/^[\w][\w./-]{0,79}$/.test(number))return null;
 const p=lines.findIndex(x=>/^Period Date\b/i.test(x));
 const date=p<0?null:lines[p+1]?.match(new RegExp('^'+dates+'\\s*(?:to|–|—|-)\\s*'+dates,'i'));
 if(!date)return null;
 const from=date[3]+'-'+date[2]+'-'+date[1],to=date[6]+'-'+date[5]+'-'+date[4];
 if(!validDate(from)||!validDate(to)||from>to)return null;
 const totals=lines.map(x=>x.match(/^(?:Total(?:\s*\(AUD\))?|Amount Due)\s+\$\s*([\d,]+)\.(\d{2})$/i)).filter(x=>x!==null);
 const centsList=[...new Set(totals.map(m=>Number(m[1].replace(/,/g,''))*100+Number(m[2])))];
 if(centsList.length!==1||!Number.isSafeInteger(centsList[0])||centsList[0]<=0||centsList[0]>100_000_000)return null;
 return {issuer,abn,number,from,to,cents:centsList[0]};
}
const unique=(xs:string[])=>[...new Set(xs.filter(Boolean))];
export function parsePrintedBankDetails(text:string):BankOnInvoice|undefined{
 const bsb=unique([...text.matchAll(/(?:^|[\r\n])\s*BSB\s*[:#]?\s*(\d{3})[- ]?(\d{3})\s*$/gim)].map(m=>m[1]+m[2]));
 const account=unique([...text.matchAll(/(?:^|[\r\n])\s*(?:Bank )?(?:Account (?:Number|No\.?)|Account #|A\/C)\s*[:#]?\s*([\d -]{6,18})\s*$/gim)]
  .map(m=>m[1].replace(/\D/g,'')).filter(x=>/^\d{6,10}$/.test(x)));
 if(bsb.length!==1||account.length!==1)return undefined;
 const names=unique([...text.matchAll(/^\s*(?:Account Name|Payee)\s*:\s*([^\r\n]{2,100})$/gim)].map(m=>m[1].trim()));
 return {bsb:bsb[0],account:account[0],...(names.length===1?{payee:names[0]}:{})};
}
function parseLabeledInvoice(text:string,buyerAbn:string):ParsedClaim|null{
 if(!/^\s*(?:TAX )?INVOICE\s*$/im.test(text))return null;
 // Require explicit supplier and work-period labels; never use issued or due dates.
 const issuer=unique([...text.matchAll(/^\s*(?:Supplier|Contractor|From)\s*:\s*([^\r\n]{2,120})$/gim)].map(m=>m[1].trim()));
 const ids=unique([...text.matchAll(/\bABN\s*[:#]?\s*(\d(?:[ .-]?\d){10})\b/gi)].map(m=>m[1].replace(/\D/g,'')));
 const abn=ids.filter(x=>x!==buyerAbn);
 if(issuer.length!==1||!ids.includes(buyerAbn)||abn.length!==1||!validAbn(abn[0]))return null;
 const num=unique([...text.matchAll(/^\s*Invoice (?:Number|No\.?|#)\s*[:#]?\s*([\w][\w./-]{0,79})\s*$/gim)].map(m=>m[1]));
 const periods=unique([...text.matchAll(/^\s*(?:Work Period|Period Date|Service Period|Work Date)\s*:\s*([^\r\n]+)$/gim)].map(m=>m[1].trim()));
 const singleAu=periods[0]?.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
 const p=periods.length===1?invoicePeriod(singleAu?singleAu[3]+'-'+singleAu[2].padStart(2,'0')+'-'+singleAu[1].padStart(2,'0'):periods[0]):null;
 const amounts=unique([...text.matchAll(/^\s*(?:Total(?:\s*\(AUD\))?|Invoice Total|Amount Due)\s*:?\s*(?:AUD\s*)?\$\s*((?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2})\s*$/gim)].map(m=>m[1].replace(/,/g,'')));
 const cents=Math.round(Number(amounts[0])*100);
 if(num.length!==1||!p||amounts.length!==1||!Number.isSafeInteger(cents)||cents<=0||cents>100_000_000)return null;
 return {issuer:issuer[0],abn:abn[0],number:num[0],...p,cents};
}
export function parseHostedInvoiceText(text:string,buyerAbn:string):ParsedClaim|null{
 const result=parseStructuredInvoice(text,buyerAbn)??parseLabeledInvoice(text,buyerAbn);
 const bank=result?parsePrintedBankDetails(text):undefined;
 return result&&bank?{...result,bank}:result;
}
type Saved=InvoiceSnapshot['documents'][number];
const norm=(s:string)=>s.normalize('NFKC').trim().toLowerCase();
const sourceId=(s:string)=>s.match(/(?:#(?:all|inbox)\/|[?&]th=)([a-f0-9]{12,64})(?:$|[?&/])/i)?.[1]?.toLowerCase()??'';
export function alreadySaved(docs:Saved[],id:string,filename:string,partCount:number){
 const exact=docs.filter(d=>sourceId(d.source)===id.toLowerCase());
 return exact.some(d=>filename&&norm(d.filename)===norm(filename))||
  (partCount===1&&exact.length===1&&!filename);
}
export function reviewAgainstRegister(docs:Saved[],claim:ParsedClaim,hash:string){
 if(hash&&docs.some(d=>d.sourceHash===hash))return 'duplicate' as const;
 return docs.some(d=>!d.duplicateOf&&d.recordType==='invoice'&&d.abn.replace(/\D/g,'')===claim.abn&&(()=>{
  const p=invoicePeriod(d.workPeriod);
  return (norm(d.invoiceNumber)===norm(claim.number)&&(!p||(p.from<=claim.to&&p.to>=claim.from)))||
   (!!p&&p.from===claim.from&&p.to===claim.to&&d.amountCents===claim.cents);
 })())?'revision' as const:'new' as const;
}
export function gmailInvoiceQuery(from:string){
 if(!validDate(from))throw new Error('Invalid work range');
 // Perth midnight, not Gmail’s default Pacific calendar. Later receipts are included.
 return 'after:'+Math.floor(Date.parse(from+'T00:00:00+08:00')/1000)+' -in:spam -in:trash {invoice invoyce innvoice filename:invoice filename:winv filename:sinv filename:pdf filename:jpg filename:jpeg filename:png filename:webp filename:tiff filename:csv filename:xlsx "tax invoice"}';
}
