import {describe,it,expect} from 'vitest';
import {
 billingTonnes,ceoReviewTotal,emptyHqSummary,formatPerth,isExpiringSoon,isOpenClientDraft,
 isOpenClientInvoice,isUnpaidWorkerInvoice,isUnreviewedInvoiceMail,snapshotNeedsPaymentReview
} from './hq-types';
import {readFileSync} from 'node:fs';
import {BILLING_HOURS_PER_TONNE} from './tonnage';

describe('HQ live summary helpers',()=>{
 it('converts hours to billing tonnes with 10h = 1t',()=>{
  expect(BILLING_HOURS_PER_TONNE).toBe(10);
  expect(billingTonnes(10)).toBe(1);
  expect(billingTonnes(25)).toBe(2.5);
  expect(billingTonnes(0)).toBe(0);
 });

 it('does not treat paid or cancelled invoices as unpaid',()=>{
  expect(isUnpaidWorkerInvoice({status:'submitted',payment_status:'submitted',paid_at:null})).toBe(true);
  expect(isUnpaidWorkerInvoice({status:'paid',payment_status:'paid',paid_at:'2026-12-01'})).toBe(false);
  expect(isUnpaidWorkerInvoice({status:'submitted',payment_status:'cancelled',paid_at:null})).toBe(false);
  expect(isOpenClientInvoice({payment_status:'sent',paid_at:null})).toBe(true);
  expect(isOpenClientInvoice({payment_status:'paid',paid_at:null})).toBe(false);
  expect(isOpenClientDraft('approved')).toBe(true);
  expect(isOpenClientDraft('cancelled')).toBe(false);
 });

 it('keeps unknown snapshot payment as review, not a paid claim',()=>{
  expect(snapshotNeedsPaymentReview('Unknown')).toBe(true);
  expect(snapshotNeedsPaymentReview('Part-paid')).toBe(true);
  expect(snapshotNeedsPaymentReview('Paid')).toBe(false);
  expect(snapshotNeedsPaymentReview('Archived')).toBe(false);
 });

 it('flags unreviewed invoice mail and expiring dates',()=>{
  expect(isUnreviewedInvoiceMail('preview')).toBe(true);
  expect(isUnreviewedInvoiceMail('unknown')).toBe(true);
  expect(isUnreviewedInvoiceMail('sent')).toBe(false);
  expect(isExpiringSoon('2026-12-20','2026-12-27')).toBe(true);
  expect(isExpiringSoon('2027-03-01','2026-12-27')).toBe(false);
 });

 it('aggregates CEO review items without inventing demo counts',()=>{
  expect(ceoReviewTotal({
   unapprovedWork:2,unpaidWorkerInvoices:1,snapshotPaymentReview:3,openClientInvoices:0,
   openClientDrafts:1,unreviewedInvoiceMail:1,pendingInductions:2,expiringDocuments:1,
   openSalesItems:4,auditExceptions:2
  })).toBe(17);
  const empty=emptyHqSummary('2026-12-27','2026-12-27T00:00:00.000Z');
  expect(empty.source).toBe('live');
  expect(empty.rooms.ceo.count).toBe(0);
  expect(empty.rooms.ops.records).toEqual([]);
 });

 it('formats timestamps in Australia/Perth',()=>{
  expect(formatPerth('2026-12-21T04:00:00.000Z')).toContain('AWST');
  expect(formatPerth(null)).toBe('Цаг бүртгэгдээгүй');
 });

 it('reads production-safe worker, invoice, document, certificate, and induction columns first',()=>{
  const source=readFileSync(new URL('./hq-summary.ts',import.meta.url),'utf8');
  expect(source).toContain("workers:['id,full_name,is_active,account_enabled,created_at'");
  expect(source).toContain("worker_invoices:['id,worker_id,invoice_number,status,period_start,period_end,paid_at,submitted_at,updated_at,created_at'");
  expect(source).toContain("certificates:['id,worker_id,certificate_type,title,status,expires_on'");
  expect(source).toContain("worker_documents:['id,worker_id,document_type,title,status,expires_on,created_at'");
  expect(source).toContain("project_participations:['id,job_id,worker_id,induction_status,inducted_at,notes,updated_at'");
  expect(source).not.toMatch(/from\('workers'\)\.select\('id,full_name,is_active,account_enabled,updated_at/);
  expect(source).not.toMatch(/from\('worker_invoices'\)\.select\('id,worker_id,invoice_number,status,payment_status/);
 });
});
