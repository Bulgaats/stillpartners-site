import {describe,expect,it} from 'vitest';
import {classifySnapshotInvoice,classifyWorkerInvoice} from './hq-finance';
import {isBaselineArchivedInvoice,isBaselineException,isPostCutoffMail} from './invoice-baseline';
import type {InvoiceSnapshot} from './invoice-snapshot';

describe('29 Dec 2026 invoice baseline',()=>{
 it('archives pre-cutoff invoices and keeps the documented unpaid exception',()=>{
  expect(isBaselineException('WINV-20261213-00021')).toBe(true);
  expect(isBaselineArchivedInvoice('WINV-20260527-0008','2026-05-26')).toBe(true);
  expect(isBaselineArchivedInvoice('WINV-20261213-00021','2026-12-18')).toBe(false);
  expect(isBaselineArchivedInvoice('WINV-NEW','2026-12-29')).toBe(false);
  expect(isPostCutoffMail('2026-12-28T10:00:00.000Z')).toBe(false);
  expect(isPostCutoffMail('2026-12-29T01:00:00.000Z')).toBe(true);
 });

 it('counts only post-cutoff unpaid invoices, plus the exception',()=>{
  expect(classifyWorkerInvoice({invoice_number:'WINV-20260527-0008',status:'submitted',period_end:'2026-05-26',paid_at:null},'2026-12-29',false)).toBe('archived');
  expect(classifyWorkerInvoice({invoice_number:'WINV-20261213-00021',status:'submitted',period_end:'2026-12-18',paid_at:null},'2026-12-29',false)).toBe('unpaid');
  expect(classifyWorkerInvoice({invoice_number:'WINV-NEW',status:'submitted',period_end:'2026-12-30',paid_at:null},'2026-12-30',true)).toBe('one-off');
  expect(classifyWorkerInvoice({invoice_number:'WINV-PAID',status:'paid',period_end:'2026-12-30',paid_at:'2026-12-30'},'2026-12-30',false)).toBe('settled');
 });

 it('does not send pre-cutoff unknown snapshot rows to review',()=>{
  const doc={id:'a',invoiceNumber:'OLD-1',recordType:'invoice',duplicateOf:'',received:'2026-06-01',issueDate:'2026-06-01',workPeriod:'2026-05-20 to 2026-05-26',amountCents:100,paidCents:0,payments:[],approved:false} as unknown as InvoiceSnapshot['documents'][number];
  expect(classifySnapshotInvoice(doc,'digest',[],'2026-12-29')).toBe('archived');
  expect(classifySnapshotInvoice({...doc,invoiceNumber:'WINV-20261213-00021',received:'2026-12-18',workPeriod:'2026-12-14 to 2026-12-18'},'digest',[],'2026-12-29')).toBe('review');
  expect(classifySnapshotInvoice({...doc,invoiceNumber:'NEW-1',received:'2026-12-30',workPeriod:'2026-12-28 to 2026-12-30'},'digest',[],'2026-12-30')).toBe('review');
 });
});
