import {invoicePeriod} from './reconciliation';
import type {InvoiceSnapshot} from './invoice-snapshot';

/** Owner decision, 29 Dec 2026 AWST. Records dated before this day are paid history. */
export const INVOICE_BASELINE_CUTOFF='2026-12-29';

/**
 * Invoices dated before the cutoff that remain genuinely unpaid.
 * Match on invoice number only. Add a row here; do not special-case names in counters.
 */
export const INVOICE_BASELINE_EXCEPTIONS=[
 {invoiceNumber:'WINV-20261213-00021',reason:'Owner confirmed this received invoice is still unpaid.'}
] as const;

export function invoiceDay(value:string|null|undefined){
 if(!value)return null;
 const day=value.slice(0,10);
 return /^\d{4}-\d{2}-\d{2}$/.test(day)?day:null;
}

export function isBaselineException(invoiceNumber:string|null|undefined){
 const key=String(invoiceNumber??'').trim().toUpperCase();
 return INVOICE_BASELINE_EXCEPTIONS.some(item=>item.invoiceNumber.toUpperCase()===key);
}

export function isBeforeBaseline(day:string|null|undefined){
 const value=invoiceDay(day);
 return !!value&&value<INVOICE_BASELINE_CUTOFF;
}

export function workerInvoiceBaselineDay(row:{period_end?:unknown;submitted_at?:unknown;created_at?:unknown;updated_at?:unknown}){
 return invoiceDay(row.period_end?String(row.period_end):null)
  ??invoiceDay(row.submitted_at?String(row.submitted_at):null)
  ??invoiceDay(row.created_at?String(row.created_at):null)
  ??invoiceDay(row.updated_at?String(row.updated_at):null);
}

export function snapshotBaselineDay(doc:Pick<InvoiceSnapshot['documents'][number],'received'|'issueDate'|'workPeriod'>){
 return invoiceDay(doc.received)||invoiceDay(doc.issueDate)||invoicePeriod(doc.workPeriod)?.to||null;
}

export function isBaselineArchivedInvoice(invoiceNumber:string|null|undefined,day:string|null|undefined){
 if(isBaselineException(invoiceNumber))return false;
 if(!day)return true;
 return isBeforeBaseline(day);
}

export function isBaselineArchivedWorkerInvoice(row:{invoice_number?:unknown;period_end?:unknown;submitted_at?:unknown;created_at?:unknown;updated_at?:unknown}){
 return isBaselineArchivedInvoice(row.invoice_number?String(row.invoice_number):'',workerInvoiceBaselineDay(row));
}

export function isBaselineArchivedSnapshot(doc:Pick<InvoiceSnapshot['documents'][number],'invoiceNumber'|'received'|'issueDate'|'workPeriod'>){
 return isBaselineArchivedInvoice(doc.invoiceNumber,snapshotBaselineDay(doc));
}

export function isPostCutoffMail(createdAt:string|null|undefined){
 const day=invoiceDay(createdAt);
 return !!day&&day>=INVOICE_BASELINE_CUTOFF;
}
