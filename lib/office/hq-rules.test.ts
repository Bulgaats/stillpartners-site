import {describe,it,expect} from 'vitest';
import {BILLING_HOURS_PER_TONNE} from './tonnage';
import {billingTonnes} from './hq-types';
import {HQ_AGENTS,HQ_ARCHIVE_FOLDERS,HQ_DEPARTMENTS,agentsFor} from './hq-org';
import {
 HQ_PRIMARY_EMAIL,assertHqCannotExecute,bankChangeFreezesPayment,clientInvoiceStates,
 hoursArchiveMayDelete,inductionBlocksSite,invoiceMayArchive,occasionalPay,officialPayee,
 regularPayrun,requireOwnerApproval
} from './hq-rules';
import {decideApproval,emptyHqBoard,requestApproval} from './hq-board';

const capability={cloudAi:false,macAssistant:false,hostedMail:false,status:'needs_configuration' as const,missing:['OFFICE_CLOUD_ENABLED'],note:'AI not configured',aiMode:'off_cost_protected' as const,caps:{enabled:false,dailyRequests:8,dailyMaxTokens:20000,dailyMaxUsd:1},usage:{day:'2026-12-27',requests:0,tokens:0,usd:0}};

describe('HQ office rules and approval gates',()=>{
 it('keeps archive as a filing cabinet and departments as agent teams',()=>{
  expect(HQ_DEPARTMENTS).toEqual(['hr','ops','finance','sales','audit']);
  expect(HQ_ARCHIVE_FOLDERS).toEqual(['Company','HR','Operations','Finance']);
  expect(agentsFor('hr').map(a=>a.role)).toEqual(['lead','collector','preparer','verifier']);
  expect(agentsFor('archive').every(a=>a.role==='filer')).toBe(true);
  expect(HQ_AGENTS.some(a=>a.role==='ceo')).toBe(true);
 });

 it('encodes pay, billing and invoice-state rules without treating them as AI output',()=>{
  expect(BILLING_HOURS_PER_TONNE).toBe(10);
  expect(billingTonnes(20)).toBe(2);
  expect(regularPayrun('2026-12-27').cycleDays).toBe(14);
  expect(regularPayrun('2026-12-27').lagDays).toBe(21);
  expect(occasionalPay('2026-12-27')).toMatchObject({sameDay:true,separateFromRegular:true,billClientOfSite:true});
  expect(clientInvoiceStates({sentAt:'2026-12-01',remittanceAt:null,bankDepositAt:null})).toEqual({sent:true,remittanceReceived:false,bankDeposit:false});
  expect(invoiceMayArchive(true,false)).toBe(true);
  expect(invoiceMayArchive(false,false)).toBe(false);
  expect(hoursArchiveMayDelete()).toBe(false);
  expect(inductionBlocksSite()).toBe(false);
  expect(bankChangeFreezesPayment()).toBe(false);
  expect(officialPayee('Worker A','Payee B')).toEqual({workerName:'Worker A',officialPayee:'Payee B',differentPayee:true});
  expect(HQ_PRIMARY_EMAIL).toBe('work@stillpartners.net');
 });

 it('blocks payments, messages and deletion until the owner approves, and still refuses HQ execution',()=>{
  expect(()=>requireOwnerApproval('payment',null)).toThrow(/Owner approval required/);
  let board=emptyHqBoard(capability);
  board=requestApproval(board,'external_email','mail-1','Send client invoice');
  const pending=board.approvals[0];
  expect(()=>assertHqCannotExecute('external_email',pending)).toThrow(/Owner approval required/);
  board=decideApproval(board,pending.id,'approved','owner-1');
  expect(()=>assertHqCannotExecute('external_email',board.approvals[0])).toThrow(/HQ does not pay, send or delete/);
 });
});
