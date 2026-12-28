import {describe,expect,it} from 'vitest';
import {legacyOfficeTarget,legacyRedirectHref,parseHqSearch,targetFromHref,workspaceHref} from './hq-workspace';

describe('HQ workspace routing',()=>{
 it('opens legacy office pages inside the matching department workspace',()=>{
  expect(legacyOfficeTarget('/operations',new URLSearchParams())).toEqual({room:'ops',view:'daily'});
  expect(legacyOfficeTarget('/operations',new URLSearchParams('from=2026-12-01&to=2026-12-14'))).toEqual({room:'ops',view:'history',from:'2026-12-01',to:'2026-12-14'});
  expect(legacyOfficeTarget('/office',new URLSearchParams())).toEqual({room:'ops',view:'daily'});
  expect(legacyOfficeTarget('/office',new URLSearchParams('view=invoices'))).toEqual({room:'finance',view:'clients'});
  expect(legacyOfficeTarget('/office',new URLSearchParams('view=plans&date=2026-12-29'))).toEqual({room:'ops',view:'sites',date:'2026-12-29'});
  expect(legacyOfficeTarget('/office',new URLSearchParams('view=history&from=2026-12-01&to=2026-12-14'))).toEqual({room:'ops',view:'history',from:'2026-12-01',to:'2026-12-14'});
  expect(legacyOfficeTarget('/office/payrun',new URLSearchParams('payday=2026-12-25'))).toEqual({room:'finance',view:'payrun',payday:'2026-12-25'});
  expect(legacyOfficeTarget('/office/mail',new URLSearchParams())).toEqual({room:'archive',view:'mail'});
  expect(legacyOfficeTarget('/office/mail',new URLSearchParams('view=invoices'))).toEqual({room:'finance',view:'incoming'});
  expect(legacyOfficeTarget('/office/connections',new URLSearchParams('connected=1'))).toEqual({room:'hr',view:'connections',notice:'connected'});
 });

 it('lands deep links directly in the requested 2/3 workspace',()=>{
  const location=parseHqSearch(new URLSearchParams('room=finance&view=payrun&payday=2026-12-25'));
  expect(location).toEqual({room:'finance',workspace:{room:'finance',view:'payrun',payday:'2026-12-25'}});
  expect(parseHqSearch(new URLSearchParams('room=ops'))).toEqual({room:'ops',workspace:null});
  expect(parseHqSearch(new URLSearchParams('room=owner'))).toBeNull();
  expect(workspaceHref({room:'sales',view:'tenders'})).toBe('/office/hq?room=sales&view=tenders');
  expect(legacyRedirectHref('/office/payrun',{payday:'2026-12-25'})).toBe('/office/hq?room=finance&view=payrun&payday=2026-12-25');
 });

 it('keeps public tender listings outside the office workspace',()=>{
  expect(targetFromHref('https://www.estimateone.com/tender')).toBeNull();
  expect(targetFromHref('/office/hq?room=ops&view=daily')).toEqual({room:'ops',view:'daily'});
  expect(targetFromHref('/api/office/gmail/attachment?id=1')).toBeNull();
 });
});
