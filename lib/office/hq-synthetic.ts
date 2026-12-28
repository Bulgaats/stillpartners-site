import type {HqCycleEvidence,HqLevel3Cycle} from './hq-cycle';
import {emptyHqSummary,type HqRecord,type HqSummary} from './hq-types';

export const SYNTHETIC_BADGE='SYNTHETIC DATA — TEST ONLY';

export const SYNTHETIC_FIXTURE={
 builders:['Northline Formwork Pty Ltd','Cedar Span Civil'],
 workers:['Alex Rivera','Sam Cole','Priya Shah'],
 clients:['Harbour Deck Client','Westfield Demo Client'],
 invoices:['SYN-INV-1001','SYN-INV-1002'],
 amountsAud:[120,85.5],
 site:'Harbour Deck 4'
};

const FORBIDDEN=['Westcon','Capitan','Brandon','stillpartners.net','Still Partners'];

export function syntheticEvidence(objective='Туршилтын мөнгөний алдагдлыг олж, албад хоорондын дамжуулалтыг хаах'):HqCycleEvidence{
 return {
  mode:'synthetic',
  objective,
  hours:20,
  billedHours:10,
  pendingHours:10,
  remittanceReceived:true,
  bankDepositConfirmed:false,
  inductionMissing:true
 };
}

export function syntheticFixtureText(){
 return JSON.stringify(SYNTHETIC_FIXTURE);
}

export function syntheticFixtureIsSafe(){
 const text=syntheticFixtureText().toLowerCase();
 return FORBIDDEN.every(name=>!text.includes(name.toLowerCase()));
}

function task(id:string,title:string,detail:string,at:string):HqRecord{
 return {id,title,detail,at};
}

export function syntheticHqSummary(cycle:HqLevel3Cycle|null,today='2026-12-28'):HqSummary{
 const summary=emptyHqSummary(today,cycle?.finishedAt??`${today}T00:00:00.000Z`);
 summary.unavailable=[];
 const at=cycle?.finishedAt??`${today}T00:00:00.000Z`;
 const fill=(id:keyof HqSummary['rooms'],records:HqRecord[],text:string)=>{
  summary.rooms[id].records=records;
  summary.rooms[id].count=records.length;
  summary.rooms[id].warn=records.length>0;
  summary.rooms[id].summary=text;
 };
 fill('ceo',[
  task('syn-ceo-1','Төлбөрийн ноорог зөвшөөрөл хүлээж байна','Туршилтын төлбөрийн ноорог. Эзэмшигчийн зөвшөөрөлгүй гүйцэтгэхгүй.',at),
  task('syn-ceo-2','Клиент имэйл ноорог зөвшөөрөл хүлээж байна','Туршилтын имэйл ноорог. Илгээхгүй.',at),
  task('syn-ceo-3',cycle?.objective??'Туршилтын зорилго','CEO хүлээж авлаа',at)
 ],cycle?.ceoSummary??'Туршилтын CEO тойм. Бодит бүртгэл биш.');
 fill('hr',[
  task('syn-hr-1','Индукц дутуу · Alex Rivera','Harbour Deck 4 · анхааруулга, талбайг зогсоохгүй',at),
  task('syn-hr-2','Гэрчилгээ дуусах · Sam Cole','Туршилтын гэрчилгээ · 30 хоногт дуусна',at)
 ],'Туршилтын гэрээт, индукц, дуусах баримт.');
 fill('ops',[
  task('syn-ops-1','Alex Rivera · 10.00 цаг','Harbour Deck 4 · хүлээгдэж буй · 1.00 t',at),
  task('syn-ops-2','Sam Cole · 10.00 цаг','Harbour Deck 4 · батлагдсан · 1.00 t',at)
 ],'Туршилтын цаг. 10 цаг = 1 t.');
 fill('finance',[
  task('syn-fin-1','Harbour Deck Client · илгээсэн нэхэмжлэх','Илгээсэн. Шилжүүлэг тэмдэглэсэн. Банкны орлого баталгаажаагүй.',at),
  task('syn-fin-2','Westfield Demo Client · гэрээт инвойс','Гэрээт инвойс хүлээгдэж байна. Төлбөр хийхгүй.',at),
  task('syn-fin-3','Ирсэн инвойс шалгалт','Нийлүүлэгч, давхардал, батлагдсан цагийг тулгана.',at)
 ],'Туршилтын нэхэмжлэх, шилжүүлэг, банкны орлого.');
 fill('sales',[
  task('syn-sales-1','Яаралтай багийн хүсэлт','Harbour Deck 4 · Үйл ажиллагааны хүчин чадалтай тулгасан',at),
  task('syn-sales-2','Шинэ ажил / тендер','Туршилтын тендер · илгээхгүй',at)
 ],'Туршилтын тендер, лийд, яаралтай багийн хүсэлт.');
 fill('archive',[
  task('syn-arc-1','Компани','Туршилтын компанийн хавтас',at),
  task('syn-arc-2','Хүний нөөц','Туршилтын хүний нөөцийн хавтас',at),
  task('syn-arc-3','Үйл ажиллагаа','Туршилтын үйл ажиллагааны хавтас',at),
  task('syn-arc-4','Санхүү','Туршилтын санхүүгийн хавтас',at)
 ],'Архив бол шүүгээ: Компани, Хүний нөөц, Үйл ажиллагаа, Санхүү.');
 fill('audit',(cycle?.audit.findings??[]).map((item,i)=>task(`syn-aud-${i}`,item.title,item.detail,at)),'Туршилтын хараат бус аудитын дүгнэлт.');
 return summary;
}
