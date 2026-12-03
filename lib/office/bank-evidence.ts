import type {BankOnInvoice} from './hosted-intake-rules';
export type BankEvidence={status:'match'|'different'|'registered-only'|'invoice-only'|'missing'; registered?:BankOnInvoice; printed?:BankOnInvoice};
export function normalizedBank(bsb:unknown,account:unknown,payee?:unknown):BankOnInvoice|undefined{
 if(typeof bsb!=='string'||typeof account!=='string')return;
 const b=bsb.trim().replace(/[ -]/g,''),a=account.trim().replace(/[ -]/g,'');
 if(!/^\d{6}$/.test(b)||!/^\d{6,10}$/.test(a))return;
 return {bsb:b,account:a,...(typeof payee==='string'&&payee.trim()?{payee:payee.trim().slice(0,100)}:{})};
}
export function compareBankEvidence(registered?:BankOnInvoice,printed?:BankOnInvoice):BankEvidence{
 return {registered,printed,status:registered&&printed?(registered.bsb===printed.bsb&&registered.account===printed.account?'match':'different'):registered?'registered-only':printed?'invoice-only':'missing'};
}
