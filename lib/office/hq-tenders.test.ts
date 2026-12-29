import {describe,expect,it} from 'vitest';
import {decisionForTender,latestRankedTenderAt,parseRankedTenderTitle,parseTenderDetail,rankedSalesTenders,unrankedSalesRecords} from './hq-tenders';
import type {HqOwnerDecision,HqPublishedWork} from './hq-board';

function work(partial:Partial<HqPublishedWork>&Pick<HqPublishedWork,'id'|'title'>):HqPublishedWork{
 return {department:'sales',detail:'',status:'open',sourceRef:partial.id,at:'2026-12-28T01:00:00.000Z',updatedAt:'2026-12-28T01:00:00.000Z',...partial};
}

describe('HQ ranked sales tenders',()=>{
 it('parses ranked titles and sorts by rank ascending',()=>{
  expect(parseRankedTenderTitle('#1 · Ellenbrook North Pavilion')).toEqual({rank:1,title:'Ellenbrook North Pavilion'});
  expect(parseRankedTenderTitle('#8 · Ирээдүйн боломж')).toEqual({rank:8,title:'Ирээдүйн боломж'});
  expect(parseRankedTenderTitle('Шинэ ажил')).toBeNull();
  const ranked=rankedSalesTenders([
   work({id:'b',title:'#8 · Ирээдүйн боломж',at:'2026-12-28T03:00:00.000Z',updatedAt:'2026-12-28T03:00:00.000Z'}),
   work({id:'a',title:'#1 · Ellenbrook North Pavilion',at:'2026-12-28T02:00:00.000Z',updatedAt:'2026-12-28T02:00:00.000Z'}),
   work({id:'c',title:'Энгийн борлуулалт'}),
   work({id:'d',department:'finance',title:'#2 · Санхүү'})
  ]);
  expect(ranked.map(item=>item.rank)).toEqual([1,8]);
  expect(ranked[0].title).toBe('Ellenbrook North Pavilion');
  expect(latestRankedTenderAt(ranked)).toBe('2026-12-28T03:00:00.000Z');
 });

 it('keeps detail labels, line breaks, and clickable source links',()=>{
  const lines=parseTenderDetail('Товч: Павильон\nЯагаад 1-рт: Ойрхон\nЯаж оролцох: Үнэ өгнө\nХолбоос: https://example.test/tender');
  expect(lines.map(line=>line.label)).toEqual(['Товч:','Яагаад 1-рт:','Яаж оролцох:','Холбоос:']);
  expect(lines[3].urls).toEqual(['https://example.test/tender']);
 });

 it('matches a pending decision by work source key and hides ranked items from the normal sales list',()=>{
  const item=work({id:'work-1',title:'#1 · Ellenbrook North Pavilion',sourceRef:'sales-ellenbrook-builder-quotes'});
  const decision:HqOwnerDecision={id:'dec-1',title:'Ellenbrook үнэ',detail:'Илгээхгүй',action:'review',target:'sales-ellenbrook-builder-quotes',status:'pending',requestedAt:'2026-12-28T01:00:00.000Z',decidedAt:null,decidedBy:null};
  expect(decisionForTender(item,[decision])?.id).toBe('dec-1');
  expect(unrankedSalesRecords([{id:'work-1',title:item.title},{id:'plain',title:'Шинэ ажил'}],[item]).map(row=>row.id)).toEqual(['plain']);
 });
});
