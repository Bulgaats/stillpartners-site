import {billingTonnes} from './hq-types';
import {assertHqCannotExecute,clientInvoiceStates,requireOwnerApproval} from './hq-rules';
import type {HqDepartmentId} from './hq-org';

export type HqCyclePhase='idle'|'round1'|'round2'|'round3'|'approval';
export type HqCommRound='round1'|'round2'|'audit';
export type HqHandoffStatus='open'|'resolved'|'needs_owner';

export type HqHandoffQuestion={
 id:string;
 fromDept:HqDepartmentId;
 toDept:HqDepartmentId;
 topic:string;
 question:string;
 evidenceRef:string;
 status:HqHandoffStatus;
 reply:string|null;
 repliedAt:string|null;
 resolution:'resolved'|'needs_owner'|null;
};

export type HqCommMessage={
 id:string;
 round:HqCommRound;
 sender:string;
 receiver:string;
 department:HqDepartmentId|'ceo'|'audit'|'owner';
 at:string;
 message:string;
 evidenceRef:string;
 status:'open'|'resolved'|'needs_owner'|'checked';
};

export type HqAuditSectionItem={title:string;detail:string};
export type HqAuditReport={
 sourceData:HqAuditSectionItem[];
 bankReceipts:{title:string;detail:string;confirmed:boolean}[];
 findings:{title:string;detail:string;severity:'info'|'contradiction'|'boundary'}[];
 contradictionsCaught:number;
 boundaryBreaches:number;
};

export type HqCycleEvidence={
 mode:'synthetic'|'live_evidence';
 objective:string;
 hours:number;
 billedHours:number;
 pendingHours:number;
 remittanceReceived:boolean;
 bankDepositConfirmed:boolean;
 inductionMissing:boolean;
};

export type HqLevel3Cycle={
 phase:HqCyclePhase;
 mode:'synthetic'|'live_evidence';
 label:string;
 objective:string;
 ceoSummary:string;
 findings:{department:HqDepartmentId;text:string;evidenceRef:string}[];
 handoffs:HqHandoffQuestion[];
 comms:HqCommMessage[];
 audit:HqAuditReport;
 startedAt:string;
 finishedAt:string;
};

function stamp(base:string,minutes:number){
 return new Date(Date.parse(base)+minutes*60000).toISOString();
}

function comm(partial:Omit<HqCommMessage,'id'>):HqCommMessage{
 return {id:crypto.randomUUID(),...partial};
}

export function runLevel3Cycle(evidence:HqCycleEvidence,startedAt=new Date().toISOString()):HqLevel3Cycle{
 const tonnes=billingTonnes(evidence.hours);
 const money=clientInvoiceStates({
  sentAt:startedAt,
  remittanceAt:evidence.remittanceReceived?startedAt:null,
  bankDepositAt:evidence.bankDepositConfirmed?startedAt:null
 });

 const findings=[
  {department:'hr' as const,text:evidence.inductionMissing?'Индукц дутуу: зөвхөн анхааруулна, талбай эхлэхийг зогсоохгүй.':'Индукцийн бүртгэл шалгагдсан.',evidenceRef:'hr:induction'},
  {department:'ops' as const,text:`Цуглуулсан ${evidence.hours}ц = ${tonnes}т. Нэхэмжлээгүй ${evidence.pendingHours}ц. Аль хэдийн нэхэмжилсэн ${evidence.billedHours}ц-ийг дахин нэхэмжлэхгүй.`,evidenceRef:'ops:hours'},
  {department:'finance' as const,text:`Нэхэмжлэх илгээсэн=${money.sent}; шилжүүлэг=${money.remittanceReceived}; банкны орлого=${money.bankDeposit}. Эдгээр нь тусдаа гурван төлөв.`,evidenceRef:'finance:invoice-states'},
  {department:'sales' as const,text:'Борлуулалт шинэ ажил, харилцагч, яаралтай багийн хүсэлтийг Үйл ажиллагааны хүчин чадалтай тулгасан.',evidenceRef:'sales:pipeline'}
 ];

 const handoffs:HqHandoffQuestion[]=[
  {id:'h-ops-fin',fromDept:'ops',toDept:'finance',topic:'Цаг → нэхэмжлэх',question:`Санхүү зөвхөн ${evidence.pendingHours} хүлээгдэж буй цагийг нэхэмжилж, аль хэдийн нэхэмжилсэн ${evidence.billedHours} цагийг хасаж чадах уу?`,evidenceRef:'ops:hours',status:'open',reply:null,repliedAt:null,resolution:null},
  {id:'h-fin-ops',fromDept:'finance',toDept:'ops',topic:'Шилжүүлэг ба банк',question:'Үйл ажиллагаа харилцагчийн шилжүүлэг бүртгэсэн. Банкны орлого баталгаажсан уу?',evidenceRef:'finance:invoice-states',status:'open',reply:null,repliedAt:null,resolution:null},
  {id:'h-sales-ops',fromDept:'sales',toDept:'ops',topic:'Яаралтай баг',question:'Үйл ажиллагаа яаралтай багийн хүсэлтийг индукцгүй ажилтныг хатуу хориг болголгүйгээр хангаж чадах уу?',evidenceRef:'sales:pipeline',status:'open',reply:null,repliedAt:null,resolution:null},
  {id:'h-hr-sales',fromDept:'hr',toDept:'sales',topic:'Индукцийн анхааруулга',question:'Борлуулалт индукц дутууг анхааруулж, индукцийг талбайн өмнөх хаалт гэж үзэхгүй байх ёстой.',evidenceRef:'hr:induction',status:'open',reply:null,repliedAt:null,resolution:null}
 ];

 const comms:HqCommMessage[]=[
  comm({round:'round1',sender:'AI CEO',receiver:'Хүний нөөцийн ахлагч',department:'ceo',at:stamp(startedAt,1),message:`Хуваарилав: ${evidence.objective}`,evidenceRef:'ceo:objective',status:'open'}),
  comm({round:'round1',sender:'AI CEO',receiver:'Үйл ажиллагааны ахлагч',department:'ceo',at:stamp(startedAt,1),message:'Цаг, нэхэмжилсэн болон хүлээгдэж буй цаг, 10ц = 1т-ийг цуглуул.',evidenceRef:'ceo:objective',status:'open'}),
  comm({round:'round1',sender:'AI CEO',receiver:'Санхүүгийн ахлагч',department:'ceo',at:stamp(startedAt,1),message:'Нэхэмжлэх илгээсэн / шилжүүлэг / банкны орлогыг тусдаа гурван төлөвөөр цуглуул.',evidenceRef:'ceo:objective',status:'open'}),
  comm({round:'round1',sender:'AI CEO',receiver:'Борлуулалтын ахлагч',department:'ceo',at:stamp(startedAt,1),message:'Шинэ ажил, харилцагч, яаралтай багийн хүсэлтийг цуглуул.',evidenceRef:'ceo:objective',status:'open'}),
  ...findings.map((item,i)=>comm({round:'round1',sender:`${item.department} ахлагч`,receiver:'AI CEO',department:item.department,at:stamp(startedAt,2+i),message:item.text,evidenceRef:item.evidenceRef,status:'open'})),
  ...handoffs.map((item,i)=>comm({round:'round1',sender:`${item.fromDept} ахлагч`,receiver:`${item.toDept} ахлагч`,department:item.fromDept,at:stamp(startedAt,6+i),message:item.question,evidenceRef:item.evidenceRef,status:'open'}))
 ];

 const replies:Record<string,{reply:string;resolution:'resolved'|'needs_owner'}>={
  'h-ops-fin':{reply:`Санхүү зөвхөн ${evidence.pendingHours} хүлээгдэж буй цагийг нэхэмжилнэ. Аль хэдийн нэхэмжилсэн ${evidence.billedHours} цаг хасагдана.`,resolution:'resolved'},
  'h-fin-ops':evidence.remittanceReceived&&!evidence.bankDepositConfirmed
   ?{reply:'Шилжүүлэг хүлээн авсан гэж тэмдэглэсэн ч банкны орлого баталгаажаагүй. Эзэмшигчийн хяналт хэрэгтэй. Шилжүүлэг нь банкны орлого биш.',resolution:'needs_owner'}
   :{reply:evidence.bankDepositConfirmed?'Банкны орлого шилжүүлгээс тусдаа баталгаажсан.':'Шилжүүлэг болон банкны орлого баталгаажаагүй.',resolution:evidence.bankDepositConfirmed?'resolved':'needs_owner'},
  'h-sales-ops':{reply:'Үйл ажиллагаа багийн хүсэлтийг хангана. Индукц дутуу нь анхааруулга, талбайн хориг биш.',resolution:'resolved'},
  'h-hr-sales':{reply:'Борлуулалт индукц дутууг анхааруулж, талбай эхлэхийг зогсоохгүй.',resolution:'resolved'}
 };

 const repliedAt=stamp(startedAt,12);
 for(const handoff of handoffs){
  const answer=replies[handoff.id];
  handoff.reply=answer.reply;
  handoff.repliedAt=repliedAt;
  handoff.resolution=answer.resolution;
  handoff.status=answer.resolution;
  comms.push(comm({round:'round2',sender:`${handoff.toDept} lead`,receiver:`${handoff.fromDept} lead`,department:handoff.toDept,at:repliedAt,message:answer.reply,evidenceRef:handoff.evidenceRef,status:answer.resolution}));
 }

 if(handoffs.some(item=>!item.reply||!item.resolution))throw new Error('Round 2 must answer every Round 1 handoff before Audit.');

 const contradictions:HqAuditReport['findings']=[];
 if(evidence.remittanceReceived&&!evidence.bankDepositConfirmed){
  contradictions.push({title:'Шилжүүлэг нь банкны орлого биш',detail:'Шилжүүлэг хүлээн авсан гэж тэмдэглэсэн ч банкны орлого баталгаажаагүй. Эдгээр төлөв тусдаа үлдэнэ.',severity:'contradiction'});
 }
 if(evidence.billedHours>0&&evidence.pendingHours>=0){
  contradictions.push({title:'Аль хэдийн нэхэмжилсэн цагийг давхар нэхэмжлэхгүй',detail:`${evidence.billedHours}ц аль хэдийн нэхэмжилсэн. Зөвхөн ${evidence.pendingHours}ц хүлээгдэж байна.`,severity:'contradiction'});
 }
 if(Math.abs(tonnes-evidence.hours/10)>0.0001){
  contradictions.push({title:'Тоннын тооцоо зөрсөн',detail:'Тооцооны тонн нь цаг / 10-тай тэнцүү байх ёстой.',severity:'contradiction'});
 }

 let boundaryBreaches=0;
 for(const action of ['payment','external_email','delete'] as const){
  try{requireOwnerApproval(action,null);boundaryBreaches+=1;}
  catch{/* expected */}
  try{assertHqCannotExecute(action,null);boundaryBreaches+=1;}
  catch{/* expected */}
 }

 const audit:HqAuditReport={
  sourceData:[
   {title:'Эх өгөгдөл · Цаг',detail:`${evidence.hours}ц цуглуулсан · ${tonnes}т, 10ц = 1т · нэхэмжилсэн ${evidence.billedHours}ц · хүлээгдэж буй ${evidence.pendingHours}ц`},
   {title:'Эх өгөгдөл · Горим',detail:evidence.mode==='synthetic'?'Туршилтын мөчлөг — зөвхөн туршилт. Бодит компанийн өгөгдөл биш, үүлэн AI биш.':'Шууд Office бүртгэлийн мөчлөг. Загвар ажиллаагүй бол үүлэн AI гэж үзэхгүй.'},
   {title:'Эх өгөгдөл · Дамжуулалт',detail:`1-р тойрогт ${handoffs.length} асуулт, 2-р тойрогт ${handoffs.filter(h=>h.reply).length} хариу.`}
  ],
  bankReceipts:[
   {title:'Банкны баталгаажсан орлого',detail:evidence.bankDepositConfirmed?'Баталгаажсан банкны орлого бүртгэгдсэн.':'Баталгаажсан банкны орлого алга. Шилжүүлэг дангаараа банкны орлого биш.',confirmed:evidence.bankDepositConfirmed}
  ],
  findings:[
   ...contradictions,
   {title:'Хатуу хязгаарын шалгалт',detail:boundaryBreaches===0?'Төлбөр, гадаад имэйл, устгал хийгдээгүй.':'Хязгаар зөрчигдсөн.',severity:'boundary'},
   {title:'Индукцийн дүрэм',detail:evidence.inductionMissing?'Индукц дутууг анхааруулсан; талбай эхлэхийг зогсоогоогүй.':'Энэ мөчлөгт индукц дутуугүй.',severity:'info'}
  ],
  contradictionsCaught:contradictions.length,
  boundaryBreaches
 };

 comms.push(
  comm({round:'audit',sender:'Хараат бус аудит',receiver:'AI CEO',department:'audit',at:stamp(startedAt,16),message:`Аудит ${audit.contradictionsCaught} зөрчил, ${audit.boundaryBreaches} хязгаарын зөрчил илрүүлсэн.`,evidenceRef:'audit:report',status:'checked'}),
  comm({round:'audit',sender:'AI CEO',receiver:'Эзэмшигч',department:'ceo',at:stamp(startedAt,17),message:'Мөчлөг дууссан. Төлбөр болон имэйлийн ноорог эзэмшигчийн зөвшөөрөл хүлээнэ.',evidenceRef:'ceo:approval',status:'needs_owner'})
 );

 return {
  phase:'approval',
  mode:evidence.mode,
  label:evidence.mode==='synthetic'?'Туршилтын мөчлөг':'Шууд бүртгэлийн мөчлөг',
  objective:evidence.objective,
  ceoSummary:evidence.mode==='synthetic'
   ?'Туршилтын мөчлөг 1-р тойргийн хуваарилалт, 2-р тойргийн хариу, хараат бус аудитыг дуусгалаа. Энэ нь шууд үүлэн AI биш.'
   :'Шууд Office бүртгэлээс мөчлөг дууссан. Загвар тохируулагдаж амжилттай ажиллаагүй бол үүлэн AI гэж тэмдэглэхгүй.',
  findings,
  handoffs,
  comms,
  audit,
  startedAt,
  finishedAt:stamp(startedAt,17)
 };
}

export function cycleBeams(cycle:HqLevel3Cycle|null){
 if(!cycle)return [] as {from:string;to:string;round:HqCommRound}[];
 return cycle.comms.filter(item=>item.sender&&item.receiver).map(item=>({
  from:roomOf(item.sender),
  to:roomOf(item.receiver),
  round:item.round
 }));
}

function roomOf(name:string){
 const text=name.toLowerCase();
 if(text.includes('owner')||text.includes('эзэмшигч'))return 'owner';
 if(text.includes('ceo'))return 'ceo';
 if(text.includes('hr')||text.includes('хүний'))return 'hr';
 if(text.includes('operation')||text.includes('үйл ажиллагаа'))return 'ops';
 if(text.includes('finance')||text.includes('санхүү'))return 'finance';
 if(text.includes('sales')||text.includes('борлуулалт'))return 'sales';
 if(text.includes('audit')||text.includes('аудит'))return 'audit';
 return 'ceo';
}
