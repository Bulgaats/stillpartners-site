import {describe,expect,it} from 'vitest';
import {classifySnapshotInvoice,classifyWorkerInvoice,financeCurrentWindow,isHistoricalPeriod} from './hq-finance';
import type {InvoiceSnapshot} from './invoice-snapshot';

const today='2026-12-29';

describe('Finance unpaid vs historical settlement',()=>{
 it('keeps the current and previous pay windows out of the historical bucket',()=>{
  const window=financeCurrentWindow(today);
  expect(window.from<'2026-12-01').toBe(true);
  expect(isHistoricalPeriod('2026-06-13',today)).toBe(true);
  expect(isHistoricalPeriod('2026-12-18',today)).toBe(false);
  expect(isHistoricalPeriod(window.from,today)).toBe(false);
 });

 it('does not treat a current unpaid invoice as historical',()=>{
  expect(classifyWorkerInvoice({status:'submitted',period_end:'2026-12-18',paid_at:null},today,false)).toBe('unpaid');
  expect(classifyWorkerInvoice({status:'submitted',period_end:'2026-12-18',paid_at:null},today,true)).toBe('one-off');
  expect(classifyWorkerInvoice({status:'submitted',period_end:'2026-05-28',paid_at:null},today,false)).toBe('historical');
  expect(classifyWorkerInvoice({status:'paid',period_end:'2026-05-28',paid_at:'2026-06-01'},today,false)).toBe('settled');
 });

 it('keeps current unknown snapshot rows in review and older unknown rows historical',()=>{
  const doc={id:'a',recordType:'invoice',duplicateOf:'',workPeriod:'2026-12-14 to 2026-12-18',amountCents:100,paidCents:0,payments:[],approved:false} as unknown as InvoiceSnapshot['documents'][number];
  expect(classifySnapshotInvoice(doc,'digest',[],today)).toBe('review');
  expect(classifySnapshotInvoice({...doc,workPeriod:'2026-05-20 to 2026-05-26'},'digest',[],today)).toBe('historical');
  expect(classifySnapshotInvoice({...doc,paidCents:100,amountCents:100},'digest',[],today)).toBe('settled');
 });
});
