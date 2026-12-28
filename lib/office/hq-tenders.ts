import type {HqOwnerDecision,HqPublishedWork,HqWorkStatus} from './hq-board';

const RANKED_TITLE=/^#(\d+)\s*[·.•\-–—]\s*(.+)$/;
const DETAIL_LABEL=/^(Товч|Яагаад[^:]*|Яаж оролцох|Дутуу|Анхаар|Таны шийдэх|Холбоос):\s*(.*)$/;
const URL_RE=/https?:\/\/[^\s]+/g;

export type HqTenderDetailLine={
 label:string|null;
 text:string;
 urls:string[];
};

export type HqRankedTender={
 rank:number;
 title:string;
 item:HqPublishedWork;
 lines:HqTenderDetailLine[];
 decision:HqOwnerDecision|null;
};

export function parseRankedTenderTitle(title:string){
 const match=title.trim().match(RANKED_TITLE);
 if(!match)return null;
 return {rank:Number(match[1]),title:match[2].trim()};
}

export function isRankedSalesTender(item:Pick<HqPublishedWork,'department'|'title'>){
 return item.department==='sales'&&parseRankedTenderTitle(item.title)!==null;
}

export function workStatusLabel(status:HqWorkStatus){
 if(status==='waiting')return 'Хүлээгдэж буй';
 if(status==='done')return 'Болсон';
 if(status==='blocked')return 'Гацсан';
 return 'Нээлттэй';
}

export function parseTenderDetail(detail:string):HqTenderDetailLine[]{
 return detail.split(/\r?\n/).map(line=>{
  const match=line.match(DETAIL_LABEL);
  const text=match?match[2]:line;
  const urls=match?.[1]==='Холбоос'||!match?Array.from(text.matchAll(URL_RE),item=>item[0]):[];
  return {label:match?`${match[1]}:`:null,text,urls:match?.[1]==='Холбоос'?urls:[]};
 });
}

export function decisionForTender(item:HqPublishedWork,decisions:HqOwnerDecision[]){
 const pending=decisions.filter(decision=>decision.status==='pending');
 return pending.find(decision=>decision.target===item.sourceRef||decision.target===item.id)??null;
}

export function rankedSalesTenders(work:HqPublishedWork[],decisions:HqOwnerDecision[]=[]):HqRankedTender[]{
 return work
  .filter(isRankedSalesTender)
  .map(item=>{
   const parsed=parseRankedTenderTitle(item.title)!;
   return {rank:parsed.rank,title:parsed.title,item,lines:parseTenderDetail(item.detail),decision:decisionForTender(item,decisions)};
  })
  .sort((a,b)=>a.rank-b.rank||b.item.at.localeCompare(a.item.at));
}

export function latestRankedTenderAt(items:HqRankedTender[]){
 return items.reduce<string|null>((latest,item)=>{
  const stamp=item.item.updatedAt||item.item.at;
  if(!latest||stamp>latest)return stamp;
  return latest;
 },null);
}

export function unrankedSalesRecords<T extends {id:string;title:string}>(records:T[],work:HqPublishedWork[]){
 const rankedIds=new Set(work.filter(isRankedSalesTender).map(item=>item.id));
 return records.filter(record=>!rankedIds.has(record.id)&&!parseRankedTenderTitle(record.title));
}
