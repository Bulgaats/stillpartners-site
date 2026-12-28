import {emptyHqBoard,type HqBoard,type HqOwnerDecision,type HqPublishedWork} from './hq-board';
import {hqCapability} from './hq-capability';
import {emptyHqSummary,type HqSummary} from './hq-types';
import {workspaceHref} from './hq-workspace';

const AT='2026-12-28T04:10:00.000Z';

function tender(rank:number,title:string,sourceRef:string,detail:string,status:HqPublishedWork['status']='open'):HqPublishedWork{
 return {id:`00000000-0000-4000-8000-${String(rank).padStart(12,'0')}`,department:'sales',title:`#${rank} · ${title}`,detail,status,sourceRef,at:AT,updatedAt:AT};
}

export function hqTenderHarnessSummary():HqSummary{
 const summary=emptyHqSummary('2026-12-28',AT);
 summary.unavailable=[];
 summary.rooms.sales.summary='Борлуулалтын өрөө.';
 summary.rooms.sales.links=[{href:workspaceHref({room:'sales',view:'tenders'}),label:'Тендер нээх'},{href:workspaceHref({room:'sales',view:'inbox'}),label:'Ажлын хайрцаг'}];
 summary.rooms.sales.records=[{id:'plain-sales',title:'Шинэ ажил шалгах',detail:'Энгийн борлуулалтын ажил',at:AT}];
 return summary;
}

export function hqTenderHarnessBoard():HqBoard{
 const board=emptyHqBoard(hqCapability({NODE_ENV:'test'}),AT);
 const work=[
  tender(1,'Ellenbrook North Pavilion','sales-ellenbrook-builder-quotes','Товч: Хойд павильоны ган арматур.\nЯагаад 1-рт: Ойрхон, барилгачид үнэ авч байна.\nЯаж оролцох: Барилгачдад угсралтын үнэ өгнө.\nДутуу: Барилгачны нэр.\nАнхаар: Толгой тендерт шууд орохгүй.\nТаны шийдэх: Үнийн ноорог бэлдэх эсэх.\nХолбоос: https://example.test/ellenbrook'),
  tender(2,'Perth Airport stage','sales-perth-airport-9b-10','Товч: Нисэх буудлын үе шат.\nЯагаад 2-рт: Хэмжээ том, хугацаа ойр.\nЯаж оролцох: Үнэ авч буй барилгачидтай холбогдоно.\nХолбоос: https://example.test/airport','waiting'),
  tender(3,'GMAS stage 10','sales-gmas-stage10','Товч: GMAS 10-р үе.\nЯаж оролцох: Ган арматурын угсралтын үнэ.\nДутуу: Зураг.'),
  {id:'plain-sales',department:'sales' as const,title:'Шинэ ажил шалгах',detail:'Энгийн борлуулалтын ажил',status:'open' as const,sourceRef:'sales-plain',at:AT,updatedAt:AT}
 ];
 const decision:HqOwnerDecision={id:'11111111-1111-4111-8111-111111111111',title:'Ellenbrook үнийн ноорог',detail:'Илгээхгүй',action:'review',target:'sales-ellenbrook-builder-quotes',status:'pending',requestedAt:AT,decidedAt:null,decidedBy:null};
 board.work=work;
 board.decisions=[decision];
 board.approvals=board.decisions;
 return board;
}
