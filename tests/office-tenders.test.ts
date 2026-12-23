import {describe, expect, it} from 'vitest';
import {ausTenderCandidate, ausTenderOpportunity, e1Opportunity, parseAusTenderDetail, parseClosingDate, parseE1Project, parseRssItems, parseSitemap, parseTendersWaList, parseTendersWaRegion, waRelevance} from '@/lib/office/tenders/parse';
import {mergeOpportunities, runTenderScan, seedOpportunities} from '@/lib/office/tenders/scan';

// Synthetic fixtures that mirror the public page layouts. No real contact details.
const waList = `<table>
<tr><td class="nowrap top firstTableColumn" style="display: none;">Example Roads Agency</td>
<td class="nowrap top" style="display: none;">Land and Buildings and Structures and Thoroughfares</td>
<td class="left top"><b>EX001</b><br><span class="tenderState"><b>Current</b></span><br>Tender</td>
<td class="top"><a href="/watenders/tender/display/tender-details.action?id=111&amp;action=display-tender-details" > Example Bridge Replacement &amp; Civil Works </a>
<span class="SUMMARY_SMALL"><br>Issued by Example Roads Agency<br>UNSPSC: Road bridge (80%)</span></td>
<td class="nowrap top"><span class="SMALL_GRAY"> closing</span><br><span class="SUMMARY_CLOSINGDATE"> 5 Feb, 2027 2:30 PM </span></td></tr>
<tr><td class="nowrap top firstTableColumn" style="display: none;">Example IT Agency</td>
<td class="nowrap top" style="display: none;">Information Technology Broadcasting and Telecommunications</td>
<td class="left top"><b>EX002</b><br>Tender</td>
<td class="top"><a href="/watenders/tender/display/tender-details.action?id=222&amp;action=display-tender-details" > Software Licences </a>
<span class="SUMMARY_SMALL"><br>Issued by Example IT Agency<br>UNSPSC: Software</span></td>
<td class="nowrap top"><span class="SUMMARY_CLOSINGDATE"> 9 Feb, 2027 2:30 PM </span></td></tr>
</table>`;

const e1Page = (status: string, location: string, trades: string[]) => `<html><head><title>Example School Hall - E1 (EstimateOne)</title></head><body>
<p>Project:</p><p>${status}</p><p>Quote Job</p><h2>About this project</h2><p>Example School Hall is a project based in ${location}.</p>
<h3>Trades needing quotes</h3><ul>${trades.map(t => `<li>${t}</li>`).join('')}</ul><h3>Documents</h3>
<h3>Project Details</h3><p>Closing Date</p><p>18/01/2027</p><p>Budget</p><p>$3m - $4m</p><p>Location</p><p>${location}</p><p>Category</p><p>Education</p></body></html>`;

describe('tender parsers', () => {
  it('parses closing dates in the published formats', () => {
    expect(parseClosingDate('5 Feb, 2027 2:30 PM')).toBe('2027-02-05');
    expect(parseClosingDate('22 Jan 2027 (quotes)')).toBe('2027-01-22');
    expect(parseClosingDate('Quotes are closing 22nd of January, 2027.')).toBe('2027-01-22');
    expect(parseClosingDate('18/01/2027')).toBe('2027-01-18');
    expect(parseClosingDate('25-Jan-2027 12:00 pm')).toBe('2027-01-25');
    expect(parseClosingDate('Q2 2027')).toBeNull();
  });

  it('parses Tenders WA list rows and keeps only construction work', () => {
    const rows = parseTendersWaList(waList);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({id: '111', ref: 'EX001', title: 'Example Bridge Replacement & Civil Works', organisation: 'Example Roads Agency'});
    expect(waRelevance(rows[0])).toBe('strong');
    expect(waRelevance(rows[1])).toBeNull();
  });

  it('reads the region from a Tenders WA detail page', () => {
    expect(parseTendersWaRegion('<p>Region/s:</p><p>Perth Metropolitan</p><p>Contacts</p>')).toBe('Perth Metropolitan');
  });

  it('parses AusTender RSS and details', () => {
    const items = parseRssItems('<rss><channel><item><title>EX-1: Example Building Refurbishment, WA</title><link>https://www.tenders.gov.au/Atm/Show/abc</link><description>&lt;p&gt;Works&lt;/p&gt;</description></item></channel></rss>');
    expect(items[0].link).toBe('https://www.tenders.gov.au/Atm/Show/abc');
    expect(ausTenderCandidate(items[0])).toBe(true);
    const d = parseAusTenderDetail('<span>ATM ID</span><span>:</span><span>EX-1</span><span>Agency</span><span>:</span><span>Example Agency</span><span>Close Date &amp; Time</span><span>:</span><span>25-Jan-2027 12:00 pm</span><span>Location</span><span>:</span><span>WA</span><span>ATM Type</span><span>:</span><span>Request for Tender</span>');
    expect(d).toMatchObject({ref: 'EX-1', agency: 'Example Agency', location: 'WA'});
    expect(ausTenderOpportunity(items[0], d)?.closingDate).toBe('2027-01-25');
    expect(ausTenderOpportunity(items[0], {...d, location: 'NSW'})).toBeNull();
  });

  it('parses EstimateOne project pages and keeps live WA reinforcement projects only', () => {
    const p = parseE1Project(e1Page('Live', 'Exampleville WA', ['Concrete', 'Reinforcement', 'Formwork']))!;
    expect(p).toMatchObject({title: 'Example School Hall', status: 'Live', location: 'Exampleville WA', closing: '18/01/2027'});
    const opp = e1Opportunity('https://estimateone.com/project/example-school-hall/', p)!;
    expect(opp).toMatchObject({kind: 'subcontract', closingDate: '2027-01-18', fit: 'strong'});
    expect(e1Opportunity('https://estimateone.com/project/x/', parseE1Project(e1Page('Closed', 'Exampleville WA', ['Reinforcement']))!)).toBeNull();
    expect(e1Opportunity('https://estimateone.com/project/x/', parseE1Project(e1Page('Live', 'Sydney NSW', ['Reinforcement']))!)).toBeNull();
    expect(e1Opportunity('https://estimateone.com/project/x/', parseE1Project(e1Page('Live', 'Exampleville WA', ['Painting']))!)).toBeNull();
    const generic = Array.from({length: 105}, (_, i) => i === 0 ? 'Reinforcement' : `Trade ${i}`);
    expect(e1Opportunity('https://estimateone.com/project/x/', parseE1Project(e1Page('Live', 'Exampleville WA', generic))!)).toBeNull();
  });

  it('parses EstimateOne sitemaps', () => {
    expect(parseSitemap('<urlset><url><loc>https://estimateone.com/project/a/</loc><lastmod>2026-12-20T00:00:00+00:00</lastmod></url></urlset>')).toEqual([{loc: 'https://estimateone.com/project/a/', lastmod: '2026-12-20T00:00:00+00:00'}]);
  });
});

describe('tender seed and merge', () => {
  it('seeds only the researched public listings', () => {
    const seed = seedOpportunities();
    expect(seed).toHaveLength(26);
    expect(seed.filter(o => o.kind === 'subcontract')).toHaveLength(8);
    for (const o of seed) {
      expect(o.title && o.source && o.organisation && o.location && o.whyFits).toBeTruthy();
      expect(o.url).toMatch(/^https:\/\//);
    }
  });

  it('adds scanned listings, keeps researched wording and marks missing ones', () => {
    const base = seedOpportunities();
    const merged = mergeOpportunities(base, [
      {...base.find(o => o.id === 'wa-71227')!, title: 'Changed title', origin: 'scan'},
      {id: 'wa-99999', kind: 'head_tender', title: 'New Example Build', source: 'Tenders WA', organisation: 'Example', location: 'WA', closing: '1 Mar 2027', whyFits: 'x', url: 'https://www.tenders.wa.gov.au/x', origin: 'scan'}
    ], {okSources: new Set(['Tenders WA']), e1Read: null, stamp: '2026-12-24T00:00:00Z', today: '2026-12-24'});
    expect(merged.find(o => o.id === 'wa-71227')?.title).toContain('Congdon Street Bridge');
    expect(merged.find(o => o.id === 'wa-99999')).toMatchObject({origin: 'scan', state: 'listed'});
    expect(merged.find(o => o.id === 'wa-71838')?.state).toBe('not_seen');
    expect(merged.find(o => o.id === 'e1-harborne-street-apartment')?.state).toBe('listed');
  });

  it('keeps previous listings when a source fails', async () => {
    const failing = async () => ({status: 503, text: '', cookies: []});
    const snap = await runTenderScan({fetcher: failing, now: new Date('2026-12-24T00:00:00Z')});
    expect(snap.opportunities).toHaveLength(26);
    expect(snap.sources.filter(s => ['Tenders WA', 'AusTender', 'EstimateOne (E1)'].includes(s.source)).every(s => !s.ok)).toBe(true);
  });
});
