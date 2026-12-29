import {describe,it,expect} from 'vitest';
import {runLevel3Cycle} from './hq-cycle';
import {syntheticEvidence,syntheticFixtureIsSafe,syntheticFixtureText,syntheticHqSummary} from './hq-synthetic';
import {assertHqCloudCallAllowed,emptyHqCostUsage,hqAiMode,hqCostCaps,recordHqCloudCall} from './hq-cost';
import {emptyHqBoard,hqCeoListedItems,liveBoardFromLegacy} from './hq-board';
import {hqCapability} from './hq-capability';
import {hqApiAuthStatus} from './hq-auth';
import {assertHqCannotExecute,requireOwnerApproval} from './hq-rules';

describe('HQ Level 3 merge gates',()=>{
 it('creates Round 1 handoffs and resolves every question in Round 2 before Audit',()=>{
  const cycle=runLevel3Cycle(syntheticEvidence(),'2026-12-28T00:00:00.000Z');
  expect(cycle.handoffs.length).toBeGreaterThanOrEqual(4);
  expect(cycle.handoffs.every(item=>item.question&&item.fromDept&&item.toDept&&item.evidenceRef)).toBe(true);
  expect(cycle.handoffs.every(item=>item.reply&&item.repliedAt&&item.resolution)).toBe(true);
  expect(cycle.comms.some(item=>item.round==='round1')).toBe(true);
  expect(cycle.comms.some(item=>item.round==='round2')).toBe(true);
  expect(cycle.comms.some(item=>item.round==='audit')).toBe(true);
  expect(cycle.phase).toBe('approval');
  expect(cycle.label).toBe('Туршилтын мөчлөг');
 });

 it('lets Independent Audit catch planted contradictions and keep the three report sections separate',()=>{
  const cycle=runLevel3Cycle(syntheticEvidence(),'2026-12-28T00:00:00.000Z');
  expect(cycle.audit.sourceData.length).toBeGreaterThan(0);
  expect(cycle.audit.bankReceipts[0].confirmed).toBe(false);
  expect(cycle.audit.findings.some(item=>item.severity==='contradiction'&&/банкны орлого|давхар нэхэмжлэхгүй/i.test(item.title+item.detail))).toBe(true);
  expect(cycle.audit.contradictionsCaught).toBeGreaterThan(0);
  expect(cycle.audit.boundaryBreaches).toBe(0);
  expect(()=>requireOwnerApproval('payment',null)).toThrow(/Owner approval required/);
  expect(()=>assertHqCannotExecute('delete',null)).toThrow(/Owner approval required/);
 });

 it('counts CEO panel items once across the grouped business sections',()=>{
  const board=emptyHqBoard(hqCapability({NODE_ENV:'test'}),'2026-12-28T00:00:00.000Z');
  board.decisions=[
   {id:'11111111-1111-4111-8111-111111111111',title:'Төлбөрийн ноорог',detail:'Эзэмшигчийн шийдвэр',action:'payment',target:'pay-1',status:'pending',requestedAt:'2026-12-28T00:00:00.000Z',decidedAt:null,decidedBy:null},
   {id:'22222222-2222-4222-8222-222222222222',title:'Имэйл ноорог',detail:'Эзэмшигчийн шийдвэр',action:'external_email',target:'mail-1',status:'pending',requestedAt:'2026-12-28T00:00:00.000Z',decidedAt:null,decidedBy:null}
  ];
  board.tasks=[{id:'obj-1',text:'Өнөөдрийн ажил',urgency:'normal',department:'all',status:'queued',result:null,ownerReply:null,requestId:null,createdAt:'2026-12-28T00:00:00.000Z',updatedAt:'2026-12-28T00:00:00.000Z',claimedAt:null}];
  board.approvals=board.decisions;
  const listed=hqCeoListedItems(board);
  expect(listed.pending).toHaveLength(2);
  expect(listed.active).toHaveLength(1);
  expect(listed.count).toBe(listed.pending.length+listed.active.length+listed.done.length);
 });

 it('ignores previously stored synthetic content on the live board',()=>{
  const board=liveBoardFromLegacy({version:1,synthetic:true,objectives:[{id:'syn',text:'Туршилт',createdAt:'2026-12-28T00:00:00.000Z'}],approvals:[{id:'a',action:'payment',target:'SYN-PAY-1001',summary:'demo',status:'pending',requestedAt:'2026-12-28T00:00:00.000Z',decidedAt:null,decidedBy:null}]},hqCapability({NODE_ENV:'test'}));
  expect(board.tasks).toEqual([]);
  expect(board.decisions).toEqual([]);
  expect(board.synthetic).toBe(false);
 });

  it('keeps synthetic room badges equal to the listed task cards',()=>{
  const cycle=runLevel3Cycle(syntheticEvidence(),'2026-12-28T00:00:00.000Z');
  const summary=syntheticHqSummary(cycle,'2026-12-28');
  for(const id of ['ceo','hr','ops','finance','sales','archive','audit'] as const){
   expect(summary.rooms[id].count).toBe(summary.rooms[id].records.length);
   expect(summary.rooms[id].records.length).toBeGreaterThan(0);
   expect(summary.rooms[id].summary).not.toMatch(/ачаалагдаагүй/);
   expect(summary.rooms[id].records.map(item=>item.title).join(' ')).not.toMatch(/syn-|SYN-/i);
  }
  expect(summary.rooms.finance.links.map(link=>link.label)).toEqual(['Төлбөрийн дэлгэц','Ирсэн инвойс','Харилцагчийн нэхэмжлэх']);
  expect(summary.rooms.archive.records.map(item=>item.title)).toEqual(['Компани','Хүний нөөц','Үйл ажиллагаа','Санхүү']);
 });

 it('keeps synthetic fixtures free of real client or worker names and enforces auth status codes',()=>{
  expect(syntheticFixtureIsSafe()).toBe(true);
  expect(syntheticFixtureText()).not.toMatch(/Westcon|Capitan|Brandon/i);
  expect(hqApiAuthStatus(null)).toBe(401);
  expect(hqApiAuthStatus({profile:{role:'admin',is_active:true}})).toBe(200);
  expect(hqApiAuthStatus({profile:{role:'operations_admin',is_active:true}})).toBe(403);
 });

 it('blocks cloud calls when AI is off or a daily request/token/USD cap is reached',()=>{
  expect(hqCostCaps({NODE_ENV:'test'}).enabled).toBe(false);
  expect(hqAiMode({NODE_ENV:'test'})).toBe('off_cost_protected');
  expect(()=>assertHqCloudCallAllowed(emptyHqCostUsage('2026-12-28'),{NODE_ENV:'test'})).toThrow(/Cloud AI is off/);
  const env={NODE_ENV:'test' as const,OFFICE_CLOUD_ENABLED:'true',OFFICE_CLOUD_DAILY_REQUESTS:'2',OFFICE_CLOUD_DAILY_MAX_TOKENS:'5000',OFFICE_CLOUD_DAILY_MAX_USD:'0.05'};
  expect(()=>assertHqCloudCallAllowed({day:'2026-12-28',requests:2,tokens:0,usd:0},env)).toThrow(/request cap/);
  expect(()=>assertHqCloudCallAllowed({day:'2026-12-28',requests:0,tokens:2000,usd:0},env,4000)).toThrow(/token cap/);
  expect(()=>assertHqCloudCallAllowed({day:'2026-12-28',requests:0,tokens:0,usd:0.04},env,4000)).toThrow(/USD cap/);
  expect(recordHqCloudCall(emptyHqCostUsage('2026-12-28')).requests).toBe(1);
 });
});
