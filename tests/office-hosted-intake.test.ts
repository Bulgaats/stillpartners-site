import {describe,it,expect} from 'vitest';
import {payrunPeriod} from '../lib/office/payrun';
import {alreadySaved,gmailInvoiceQuery,parseHostedInvoiceText,reviewAgainstRegister} from '../lib/office/hosted-intake-rules';
import type {InvoiceSnapshot} from '../lib/office/invoice-snapshot';

const body=`INVOICE
From    Bill To
Example Test Supplier    Example Pty Ltd
ABN: 51 824 753 556    ABN: 53 004 085 616
Invoice Number    Issue Date
EXAMPLE-1    30/11/2026
Period Date    Due Date
16/11/2026 to 29/11/2026    14/12/2026
Reinforcement subcontract services
Total    $1,234.50
`;
const claim={issuer:'Example Test Supplier',abn:'51824753556',number:'EXAMPLE-1',from:'2026-11-16',to:'2026-11-29',cents:123450};
const buyer='53004085616';
type Doc=InvoiceSnapshot['documents'][number];
const doc=(patch:Partial<Doc>)=>({source:'https://mail.google.com/mail/u/example/#all/abcdef1234567890',filename:'synthetic.pdf',abn:claim.abn,invoiceNumber:claim.number,workPeriod:'16/11/2026 to 29/11/2026',recordType:'invoice',duplicateOf:'',sourceHash:'abc',amountCents:claim.cents,...patch} as Doc);
describe('Mac-independent work mailbox invoice inspection',()=>{
 it('uses Perth work dates, not the invoice date, received date or printed due date',()=>{
  expect(payrunPeriod('2026-12-04')).toEqual({from:claim.from,to:claim.to});
  expect(gmailInvoiceQuery(claim.from)).toContain('after:'+Date.parse('2026-11-15T16:00:00Z')/1000);
  expect(parseHostedInvoiceText(body,buyer)).toEqual(claim);
 });
 it('rejects the wrong buyer, invalid date, unreadable and contradictory total',()=>{
  expect(parseHostedInvoiceText(body,claim.abn)).toBe(null);
  expect(parseHostedInvoiceText(body.replace('29/11/2026','31/11/2026'),buyer)).toBe(null);
  expect(parseHostedInvoiceText(body+'\nAmount Due $100.00',buyer)).toBe(null);
  expect(parseHostedInvoiceText('Invoice attached',buyer)).toBe(null);
 });
 it('does not hide a different attachment in the same message',()=>{
  expect(alreadySaved([doc({})],'abcdef1234567890','synthetic.pdf',2)).toBe(true);
  expect(alreadySaved([doc({})],'abcdef1234567890','different.pdf',2)).toBe(false);
 });
 it('deduplicates exact bytes and holds revisions, not unrelated reused invoice numbers',()=>{
  expect(reviewAgainstRegister([doc({})],claim,'abc')).toBe('duplicate');
  expect(reviewAgainstRegister([doc({paidCents:123450})],claim,'other')).toBe('revision');
  expect(reviewAgainstRegister([doc({workPeriod:'02/11/2026 to 08/11/2026'})],claim,'other')).toBe('new');
 });
});
