// Fetches public tender listings and merges them with the researched seed. Server-only.
import seedJson from "./seed.json";
import type { Opportunity, SourceStatus, TenderSnapshot } from "./types";
import {
  parseClosingDate, ausTenderCandidate, ausTenderOpportunity, e1Opportunity, parseAusTenderDetail, parseE1Project, parseRssItems,
  parseSitemap, parseTendersWaList, parseTendersWaRegion, waOpportunity, waRelevance
} from "./parse";

export const SEED_RESEARCHED_AT = seedJson.researchedAt;
export const SEED_SUMMARY = seedJson.summary;
export const SOURCE_NOTES = seedJson.sources;
export const CHECKED_NO_MATCH = seedJson.checkedNoMatch;

export function seedOpportunities(): Opportunity[] {
  return (seedJson.opportunities as Opportunity[]).map(o => ({ ...o, closingDate: o.kind === "pipeline" ? null : parseClosingDate(o.closing), origin: "research" as const, state: "listed" as const }));
}

export function seedSnapshot(): TenderSnapshot {
  return { version: 1, scannedAt: null, opportunities: seedOpportunities(), sources: [] };
}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const WA_BASE = "https://www.tenders.wa.gov.au";

type Fetcher = (url: string, init?: { cookie?: string }) => Promise<{ status: number; text: string; cookies: string[] }>;

const defaultFetcher: Fetcher = async (url, init) => {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8", ...(init?.cookie ? { Cookie: init.cookie } : {}) },
    redirect: "follow",
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  });
  const cookies = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  return { status: res.status, text: await res.text(), cookies };
};

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  }));
  return out;
}

const cookieHeader = (setCookies: string[]) => setCookies.map(c => c.split(";")[0]).filter(Boolean).join("; ");

async function scanTendersWa(fetcher: Fetcher, now: Date) {
  const found: Opportunity[] = [];
  const home = await fetcher(`${WA_BASE}/watenders/index.do`);
  if (home.status !== 200) throw new Error(`Tenders WA home returned HTTP ${home.status}`);
  const cookie = cookieHeader(home.cookies);
  const lists: { action: string; eta: boolean }[] = [
    { action: "advanced-tender-search-open-tender", eta: false },
    { action: "advanced-tender-search-advanced-tender-notice", eta: true }
  ];
  let rowsSeen = 0;
  const listedIds = new Set<string>();
  for (const list of lists) {
    const href = home.text.match(new RegExp(`href="([^"]*action=${list.action}&[^"]*)"`, "i"))?.[1]?.replace(/&amp;/g, "&");
    if (!href) throw new Error(`Tenders WA ${list.eta ? "Early Tender Advice" : "open tender"} link not found`);
    const page = await fetcher(new URL(href, WA_BASE).toString(), { cookie });
    if (page.status !== 200) throw new Error(`Tenders WA list returned HTTP ${page.status}`);
    const rows = parseTendersWaList(page.text);
    if (!rows.length) throw new Error("Tenders WA list could not be read (layout changed?)");
    rowsSeen += rows.length;
    for (const row of rows) listedIds.add(`wa-${row.id}`);
    const relevant = rows.map(r => ({ r, fit: waRelevance(r) })).filter((x): x is { r: typeof x.r; fit: NonNullable<typeof x.fit> } => x.fit !== null);
    const seenIds = new Set(found.map(f => f.id));
    const withRegion = await mapLimit(relevant.filter(x => !seenIds.has(`wa-${x.r.id}`)), 6, async ({ r, fit }) => {
      let region = "";
      try {
        const d = await fetcher(`${WA_BASE}/watenders/tender/display/tender-details.action?id=${r.id}&action=display-tender-details`, { cookie });
        if (d.status === 200) region = parseTendersWaRegion(d.text);
      } catch { /* region stays blank; listing itself is still valid */ }
      return waOpportunity(r, fit, list.eta, region);
    });
    found.push(...withRegion);
  }
  void now;
  return { found, listedIds, detail: `Read ${rowsSeen} public Tenders WA listings (open tenders and Early Tender Advice); ${found.length} construction-related.` };
}

async function scanAusTender(fetcher: Fetcher) {
  const rss = await fetcher("https://www.tenders.gov.au/public_data/rss/rss.xml");
  if (rss.status !== 200) throw new Error(`AusTender RSS returned HTTP ${rss.status}`);
  const items = parseRssItems(rss.text);
  if (!items.length) throw new Error("AusTender RSS had no items");
  const listedIds = new Set(items.map(i => `at-${i.link.replace(/\/$/, "").split("/").pop()}`));
  const candidates = items.filter(ausTenderCandidate).slice(0, 25);
  const found: Opportunity[] = [];
  await mapLimit(candidates, 4, async item => {
    let detail = null;
    try {
      const d = await fetcher(item.link);
      if (d.status === 200) detail = parseAusTenderDetail(d.text);
    } catch { /* keep RSS-only data */ }
    const opp = ausTenderOpportunity(item, detail);
    if (opp) found.push(opp);
  });
  return { found, listedIds, detail: `Read ${items.length} current AusTender notices; ${candidates.length} WA construction candidates, ${found.length} kept.` };
}

const E1_LOOKBACK_DAYS = 14;
const E1_MAX_PAGES = 450;

async function scanEstimateOne(fetcher: Fetcher, now: Date, knownUrls: string[]) {
  const entries = [];
  for (const n of ["", "2", "3", "4", "5"]) {
    const sm = await fetcher(`https://estimateone.com/rb_project-sitemap${n}.xml`);
    if (sm.status !== 200) break;
    entries.push(...parseSitemap(sm.text));
  }
  if (!entries.length) throw new Error("EstimateOne project sitemaps could not be read");
  const since = new Date(now.getTime() - E1_LOOKBACK_DAYS * 86400000).toISOString().slice(0, 10);
  const recent = entries.filter(e => e.lastmod >= since).sort((a, b) => b.lastmod.localeCompare(a.lastmod)).slice(0, E1_MAX_PAGES);
  const urls = [...new Set([...knownUrls, ...recent.map(e => e.loc)])];
  const found: Opportunity[] = [];
  let read = 0, failed = 0;
  await mapLimit(urls, 12, async url => {
    try {
      const page = await fetcher(url);
      if (page.status !== 200) { failed++; return; }
      const p = parseE1Project(page.text);
      if (!p) { failed++; return; }
      read++;
      const opp = e1Opportunity(url, p);
      if (opp) found.push(opp);
    } catch { failed++; }
  });
  if (!read) throw new Error("No EstimateOne project pages could be read");
  return { found, readUrls: new Set(urls), detail: `Checked ${read} public EstimateOne project pages (known projects plus sitemap updates from the last ${E1_LOOKBACK_DAYS} days)${failed ? `, ${failed} unreadable` : ""}; ${found.length} live WA projects list reinforcement.` };
}

export type ScanOptions = { fetcher?: Fetcher; now?: Date; previous?: TenderSnapshot | null };

export async function runTenderScan({ fetcher = defaultFetcher, now = new Date(), previous = null }: ScanOptions = {}): Promise<TenderSnapshot> {
  const stamp = now.toISOString();
  const base = previous?.opportunities?.length ? previous.opportunities : seedOpportunities();
  const sources: SourceStatus[] = [];
  const scanned: Opportunity[] = [];
  const okSources = new Set<string>();
  let e1Read: Set<string> | null = null;
  const listedIds = new Set<string>();

  const wa = await scanTendersWa(fetcher, now).then(r => ({ ok: true as const, r })).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (wa.ok) { scanned.push(...wa.r.found); wa.r.listedIds.forEach(id => listedIds.add(id)); okSources.add("Tenders WA"); sources.push({ source: "Tenders WA", ok: true, checkedAt: stamp, detail: wa.r.detail }); }
  else sources.push({ source: "Tenders WA", ok: false, checkedAt: stamp, detail: `Not refreshed: ${wa.error}. Previous listings kept.` });

  const at = await scanAusTender(fetcher).then(r => ({ ok: true as const, r })).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (at.ok) { scanned.push(...at.r.found); at.r.listedIds.forEach(id => listedIds.add(id)); okSources.add("AusTender"); sources.push({ source: "AusTender", ok: true, checkedAt: stamp, detail: at.r.detail }); }
  else sources.push({ source: "AusTender", ok: false, checkedAt: stamp, detail: `Not refreshed: ${at.error}. Previous listings kept. (AusTender is offline 24 Dec 2026 – 3 Jan 2027.)` });

  const knownE1 = base.filter(o => o.source.startsWith("EstimateOne")).map(o => o.url);
  const e1 = await scanEstimateOne(fetcher, now, knownE1).then(r => ({ ok: true as const, r })).catch((e: Error) => ({ ok: false as const, error: e.message }));
  if (e1.ok) { scanned.push(...e1.r.found); e1Read = e1.r.readUrls; okSources.add("EstimateOne (E1)"); sources.push({ source: "EstimateOne (E1)", ok: true, checkedAt: stamp, detail: e1.r.detail }); }
  else sources.push({ source: "EstimateOne (E1)", ok: false, checkedAt: stamp, detail: `Not refreshed: ${e1.error}. Previous listings kept.` });

  sources.push({ source: "TenderLink council lists", ok: false, checkedAt: stamp, detail: "Not scanned automatically (bot protection). Researched council listings are kept." });
  sources.push({ source: "Airtasker", ok: false, checkedAt: stamp, detail: "Not scanned: blocked for automated reads and mostly small household jobs." });
  sources.push({ source: "Facebook", ok: false, checkedAt: stamp, detail: "Not scanned: not readable without login. No login is used." });

  return { version: 1, scannedAt: stamp, opportunities: mergeOpportunities(base, scanned, { okSources, e1Read, listedIds, stamp, today: perthDate(now) }), sources };
}

export function perthDate(d: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Perth", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function mergeOpportunities(base: Opportunity[], scanned: Opportunity[], ctx: { okSources: Set<string>; e1Read: Set<string> | null; listedIds?: Set<string>; stamp: string; today: string }): Opportunity[] {
  const byId = new Map<string, Opportunity>();
  for (const o of base) byId.set(o.id, { ...o });
  const seen = new Set<string>();
  for (const s of scanned) {
    seen.add(s.id);
    const prev = byId.get(s.id);
    if (prev) {
      // Keep researched wording (organisation, why it fits, partners) and refresh dates/state.
      byId.set(s.id, { ...s, ...prev, closing: prev.origin === "research" ? prev.closing : s.closing, closingDate: s.closingDate ?? prev.closingDate ?? null, location: prev.location && prev.origin === "research" ? prev.location : s.location, lastSeen: ctx.stamp, state: "listed" });
    } else {
      byId.set(s.id, { ...s, firstSeen: ctx.stamp, lastSeen: ctx.stamp, state: "listed" });
    }
  }
  for (const [id, o] of byId) {
    if (seen.has(id)) continue;
    const sourceChecked = o.source.startsWith("EstimateOne") ? ctx.e1Read?.has(o.url) ?? false : ctx.okSources.has(o.source);
    if (o.closingDate && o.closingDate < ctx.today && o.kind !== "pipeline") { byId.set(id, { ...o, state: "closed" }); continue; }
    if (ctx.listedIds?.has(id)) { byId.set(id, { ...o, state: "listed", lastSeen: ctx.stamp }); continue; }
    if (sourceChecked && o.state !== "closed") byId.set(id, { ...o, state: "not_seen" });
  }
  return [...byId.values()];
}
