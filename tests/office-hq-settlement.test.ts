import {beforeEach,describe,expect,it,vi} from 'vitest';

const f=vi.hoisted(()=>({
 session:vi.fn(),
 from:vi.fn(),
 audit:vi.fn(),
 mark:vi.fn(),
 revalidate:vi.fn()
}));

vi.mock('../lib/auth/session',()=>({getSessionProfile:f.session}));
vi.mock('../lib/supabase/server',()=>({createServerSupabaseClient:async()=>({from:f.from})}));
vi.mock('../lib/audit',()=>({writeAuditLog:f.audit}));
vi.mock('../app/actions/invoice-events',()=>({markOfficeInvoicePaid:f.mark}));
vi.mock('../lib/operations/dates',async importOriginal=>({...await importOriginal<typeof import('../lib/operations/dates')>(),getPerthIsoDate:()=> '2026-12-29'}));
vi.mock('next/cache',()=>({revalidatePath:f.revalidate}));

import {listHistoricalSettlements,settleHistoricalInvoices} from '../app/actions/hq-settlement';

function query(result:{data:unknown;error:null}){
 const q:Record<string,unknown>={};
 const self=()=>q;
 q.select=self;q.eq=self;q.order=self;q.limit=self;q.maybeSingle=async()=>result;q.update=()=>({eq:async()=>({error:null})});
 q.range=async()=>({data:[],error:null});
 q.then=(resolve:(value:typeof result)=>unknown)=>Promise.resolve(result).then(resolve);
 return q;
}

beforeEach(()=>{
 vi.clearAllMocks();
 f.session.mockResolvedValue({userId:'owner',profile:{role:'admin',is_active:true}});
 f.from.mockImplementation((table:string)=>{
  if(table==='workers')return query({data:[{id:'w1',full_name:'Example Worker'}],error:null});
  if(table==='office_contractor_settings')return query({data:[],error:null});
  if(table==='worker_invoices')return query({data:[
   {id:'old',worker_id:'w1',invoice_number:'WINV-OLD',status:'submitted',period_start:'2026-05-20',period_end:'2026-05-26',paid_at:null,total:100},
   {id:'now',worker_id:'w1',invoice_number:'WINV-NOW',status:'submitted',period_start:'2026-12-14',period_end:'2026-12-18',paid_at:null,total:2700}
  ],error:null});
  if(table==='office_invoice_snapshots')return query({data:null,error:null});
  return query({data:[],error:null});
 });
});

describe('Historical settlement',()=>{
 it('lists only historical unmarked invoices and refuses a non-admin',async()=>{
  const listed=await listHistoricalSettlements();
  expect(listed.ok).toBe(true);
  if(listed.ok)expect(listed.rows.map(row=>row.invoiceNumber)).toEqual(['WINV-OLD']);
  f.session.mockResolvedValue({userId:'ops',profile:{role:'operations_admin',is_active:true}});
  expect(await listHistoricalSettlements()).toMatchObject({ok:false});
  expect(await settleHistoricalInvoices({keys:['worker:old'],confirm:true})).toMatchObject({ok:false});
 });

 it('does not settle until the owner confirms, and does not touch a current unpaid invoice',async()=>{
  expect(await settleHistoricalInvoices({keys:['worker:old'],confirm:false})).toMatchObject({ok:false});
  expect(await settleHistoricalInvoices({keys:['worker:now'],confirm:true})).toMatchObject({ok:false});
  const done=await settleHistoricalInvoices({keys:['worker:old'],confirm:true});
  expect(done.ok).toBe(true);
  expect(f.audit).toHaveBeenCalledWith(expect.objectContaining({action:'worker_invoice.historical_settlement',entityId:'old'}));
  expect(f.mark).not.toHaveBeenCalled();
 });
});
