import type {HqCycleEvidence} from './hq-cycle';

export const SYNTHETIC_BADGE='SYNTHETIC DATA — TEST ONLY';

export const SYNTHETIC_FIXTURE={
 builders:['Northline Formwork Pty Ltd','Cedar Span Civil'],
 workers:['Alex Rivera','Sam Cole','Priya Shah'],
 clients:['Harbour Deck Client','Westfield Demo Client'],
 invoices:['SYN-INV-1001','SYN-INV-1002'],
 amountsAud:[120,85.5],
 site:'Harbour Deck 4'
};

const FORBIDDEN=['Westcon','Capitan','Brandon','stillpartners.net','Still Partners'];

export function syntheticEvidence(objective='Туршилтын мөнгөний алдагдлыг олж, албад хоорондын дамжуулалтыг хаах'):HqCycleEvidence{
 return {
  mode:'synthetic',
  objective,
  hours:20,
  billedHours:10,
  pendingHours:10,
  remittanceReceived:true,
  bankDepositConfirmed:false,
  inductionMissing:true
 };
}

export function syntheticFixtureText(){
 return JSON.stringify(SYNTHETIC_FIXTURE);
}

export function syntheticFixtureIsSafe(){
 const text=syntheticFixtureText().toLowerCase();
 return FORBIDDEN.every(name=>!text.includes(name.toLowerCase()));
}
