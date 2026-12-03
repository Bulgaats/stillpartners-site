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

it('parses explicitly labeled scan text and extracts only unambiguous printed bank fields',()=>{
 const scan=['TAX INVOICE','Supplier: Example Test Supplier','ABN: 51 824 753 556','Bill To ABN: 53 004 085 616',
 'Invoice Number: EXAMPLE-1','Work Period: 16/11/2026 to 29/11/2026','Amount Due: $1,234.50',
 'BSB: 123-456','Account Number: 001234567','Account Name: Example Test Supplier'].join('\n');
 expect(parseHostedInvoiceText(scan,buyer)).toEqual({...claim,bank:{bsb:'123456',account:'001234567',payee:'Example Test Supplier'}});
 expect(parseHostedInvoiceText(scan+'\nBSB: 987-654',buyer)).toEqual(claim);
 expect(parseHostedInvoiceText(scan.replace('Work Period:', 'Due Date:'),buyer)).toBeNull();
});

import {labeledInvoiceCsv} from '../lib/office/invoice-csv';
it('reads explicit spreadsheet CSV labels without interpreting formulas',()=>{
 const csv=['Tax Invoice','supplier,Example Test Supplier','abn,51 824 753 556','Bill To ABN,53 004 085 616',
  'Invoice Number,EXAMPLE-1','Work Period,16/11/2026 to 29/11/2026','Amount Due,"$1,234.50"'].join('\n');
 expect(parseHostedInvoiceText(labeledInvoiceCsv(csv,'new.csv'),buyer)).toEqual(claim);
 expect(parseHostedInvoiceText(labeledInvoiceCsv(csv.replace('"$1,234.50"','=PAYMENT()'),'new.csv'),buyer)).toBeNull();
});

import {compareBankEvidence,normalizedBank} from '../lib/office/bank-evidence';
it('compares exact bank digits with leading zeros and never upgrades one source to matched',()=>{
 const registered=normalizedBank('123-456','001234567','Test Payee');
 expect(compareBankEvidence(registered).status).toBe('registered-only');
 expect(compareBankEvidence(registered,normalizedBank('123456','001234567')).status).toBe('match');
 expect(compareBankEvidence(registered,normalizedBank('123456','01234567')).status).toBe('different');
 expect(normalizedBank(123456,'001234567')).toBeUndefined();
});

import {zipSync,strToU8} from 'fflate';
import {labeledInvoiceXlsx} from '../lib/office/invoice-xlsx';
it('reads a plain XLSX invoice without evaluating formulas or treating workbook XML as executable',()=>{
 const rows=[['Tax Invoice',''],['Supplier','Example Test Supplier'],['ABN','51 824 753 556'],['Bill To ABN','53 004 085 616'],
 ['Invoice Number','EXAMPLE-1'],['Work Period','16/11/2026 to 29/11/2026'],['Amount Due','1234.50']];
 const body='<worksheet><sheetData>'+rows.map((r,i)=>'<row>'+r.map((v,j)=>'<c r="'+['A','B'][j]+(i+1)+'" t="inlineStr"><is><t>'+v+'</t></is></c>').join('')+'</row>').join('')+'</sheetData></worksheet>';
 const file=(s:string)=>zipSync({'xl/worksheets/sheet1.xml':strToU8(s)});
 expect(parseHostedInvoiceText(labeledInvoiceXlsx(file(body)),buyer)).toEqual(claim);
 expect(labeledInvoiceXlsx(file('<!DOCTYPE aaa [<!ENTITY sample "broken">]>'+body))).toBe('');
 expect(parseHostedInvoiceText(labeledInvoiceXlsx(file(body.replace('<is><t>1234.50</t></is>','<f>SUM(C:C)</f><v>1234.50</v>'))),buyer)).toBeNull();
});
