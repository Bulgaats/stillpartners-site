// Parsers for publicly readable tender listings. Pure functions, no network.
import type { Fit, Opportunity, OpportunityKind } from "./types";

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, "0");

export function decodeEntities(value: string) {
  return value
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&ndash;/g, "–")
    .replace(/&mdash;/g, "—")
    .replace(/&[rl]squo;/g, "'")
    .replace(/&hellip;/g, "…")
    .replace(/&amp;/g, "&");
}

const clean = (html: string) => decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

export function textLines(html: string) {
  const stripped = html.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "");
  return decodeEntities(stripped.replace(/<[^>]+>/g, "\n")).split("\n").map(l => l.trim()).filter(Boolean);
}

/** Finds the first day/month/year in text such as "5 Feb, 2027 2:30 PM", "22nd of January, 2027", "15/01/2027", "25-Jan-2027". */
export function parseClosingDate(text: string | undefined | null): string | null {
  if (!text) return null;
  let m = text.match(/(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?\s+([A-Za-z]{3,9}),?\s+(\d{4})/);
  if (m) {
    const mon = MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (mon) return `${m[3]}-${pad(mon)}-${pad(Number(m[1]))}`;
  }
  m = text.match(/\b(\d{1,2})-([A-Za-z]{3})-(\d{4})\b/);
  if (m) {
    const mon = MONTHS[m[2].toLowerCase()];
    if (mon) return `${m[3]}-${pad(mon)}-${pad(Number(m[1]))}`;
  }
  m = text.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (m) return `${m[3]}-${pad(Number(m[2]))}-${pad(Number(m[1]))}`;
  return null;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function formatIsoDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTH_NAMES[m - 1]} ${y}`;
}

export type WaRow = {
  id: string;
  ref: string;
  title: string;
  organisation: string;
  category: string;
  summary: string;
  dateText: string;
  noticeType: string;
};

/** Parses a Tenders WA list page (open tenders or Early Tender Advice). */
export function parseTendersWaList(html: string): WaRow[] {
  const rows: WaRow[] = [];
  for (const row of html.match(/<tr[\s>][\s\S]*?<\/tr>/gi) ?? []) {
    const link = row.match(/tender-details\.action\?id=(\d+)[^"]*"[^>]*>\s*([\s\S]*?)\s*<\/a>/i);
    if (!link) continue;
    const hidden = [...row.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/gi)].filter(td => /display:\s*none/i.test(td[1])).map(td => clean(td[2]));
    const ref = row.match(/<b>([\s\S]*?)<\/b>/i);
    const summary = row.match(/SUMMARY_SMALL">([\s\S]*?)<\/span>\s*<\/td>/i) ?? row.match(/SUMMARY_SMALL">([\s\S]*?)<\/span>/i);
    const date = row.match(/SUMMARY_CLOSINGDATE">\s*([\s\S]*?)\s*<\/span>/i);
    const issued = summary ? clean(summary[1]).match(/Issued by\s+(.*?)(?:\s+UNSPSC:|$)/i) : null;
    rows.push({
      id: link[1],
      ref: ref ? clean(ref[1]) : "",
      title: clean(link[2]),
      organisation: hidden[0] || (issued ? issued[1].trim() : ""),
      category: hidden[1] || "",
      summary: summary ? clean(summary[1]) : "",
      dateText: date ? clean(date[1]) : "",
      noticeType: /Early Tender Advice/i.test(row) ? "Early Tender Advice" : "Tender"
    });
  }
  return rows;
}

/** Region from a Tenders WA detail page, e.g. "Perth Metropolitan". */
export function parseTendersWaRegion(html: string): string {
  const lines = textLines(html);
  const i = lines.findIndex(l => /^Region\/s:?$/i.test(l));
  if (i < 0) return "";
  const parts: string[] = [];
  for (let k = i + 1; k < lines.length && !/^(Contacts|Description|Responses)$/i.test(lines[k]); k++) parts.push(lines[k]);
  return parts.join(", ");
}

export type RssItem = { title: string; link: string; description: string };

export function parseRssItems(xml: string): RssItem[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map(m => {
    const body = m[1];
    const pick = (tag: string) => {
      const t = body.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "i"));
      return t ? decodeEntities(t[1].replace(/^<!\[CDATA\[/, "").replace(/\]\]>$/, "")).trim() : "";
    };
    return { title: pick("title"), link: pick("link") || pick("guid"), description: clean(pick("description")) };
  }).filter(i => i.link);
}

export type AusTenderDetail = { ref: string; agency: string; category: string; close: string; location: string; type: string; description: string };

export function parseAusTenderDetail(html: string): AusTenderDetail {
  const lines = textLines(html);
  const field = (label: string) => {
    const i = lines.findIndex(l => l === label || l === label + ":");
    if (i < 0) return "";
    let k = i + 1;
    if (lines[k] === ":") k++;
    return lines[k] ?? "";
  };
  return { ref: field("ATM ID"), agency: field("Agency"), category: field("Category"), close: field("Close Date & Time"), location: field("Location"), type: field("ATM Type"), description: field("Description") };
}

export type SitemapEntry = { loc: string; lastmod: string };

export function parseSitemap(xml: string): SitemapEntry[] {
  return [...xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)].map(m => ({
    loc: decodeEntities(m[1].match(/<loc>([^<]*)<\/loc>/i)?.[1]?.trim() ?? ""),
    lastmod: m[1].match(/<lastmod>([^<]*)<\/lastmod>/i)?.[1]?.trim() ?? ""
  })).filter(e => e.loc.includes("/project/"));
}

export type E1Project = { title: string; status: string; about: string; trades: string[]; closing: string; budget: string; location: string; category: string };

export function parseE1Project(html: string): E1Project | null {
  const lines = textLines(html);
  const a = lines.indexOf("About this project");
  if (a < 0) return null;
  const titleTag = html.match(/<title>([\s\S]*?)<\/title>/i);
  const title = titleTag ? clean(titleTag[1]).replace(/\s+-\s+E1 \(EstimateOne\)\s*$/i, "") : "";
  // Status sits just before "About this project", after the "Project:" label and badges.
  const before = lines.slice(Math.max(0, a - 4), a);
  const status = before.includes("Live") ? "Live" : before.find(l => /^(Closed|Awarded)$/i.test(l)) ?? "";
  let trades: string[] = [];
  const t = lines.indexOf("Trades needing quotes");
  if (t >= 0) {
    const end = lines.indexOf("Documents", t);
    trades = lines.slice(t + 1, end > t ? end : lines.length);
  }
  const det: Record<string, string> = {};
  const k = lines.indexOf("Project Details");
  if (k >= 0) {
    const seg = lines.slice(k, k + 12);
    for (const key of ["Closing Date", "Budget", "Location", "Category"]) {
      const j = seg.indexOf(key);
      if (j >= 0) det[key] = seg[j + 1] ?? "";
    }
  }
  return { title, status, about: lines.slice(a + 1, a + 5).join(" "), trades, closing: det["Closing Date"] ?? "", budget: det["Budget"] ?? "", location: det["Location"] ?? "", category: det["Category"] ?? "" };
}

// ---- relevance to reinforcement / steel-fixing ----

const STRONG = /reinforce|steel[ -]?fix|rebar|\bbridge|car park|multi-storey|hospital|surgicentre|wharf|jetty/i;
const NOT_REINFORCEMENT = /electrical|switchboard|generator|high voltage|air[- ]condition|\bAHUs?\b|mechanical|ceiling|pruning|\btrees?\b|feral|pest|bore|irrigation|pump|fire protection|fire services|vertical transport|\blifts?\b|balustrade|security|cleaning|painting|toilet block|court upgrade|drainage|maintenance and parts|decommission|demolition|playground|pavement|resurfacing|modular|inspection|diving|testing|underwater|software|architect|consultant|lease|catering|supply of/i;
const BUILD = /construct|building|school|housing|house|civil|concrete|slab|pavilion|facility|shed|refurbish|redevelop|upgrade|extension|addition|culvert|structural|pool|stadium|changeroom|ablution|amenities|centre|center|precinct|road/i;
const CONSTRUCTION_CATEGORY = /Building and Facility Construction|Land and Buildings and Structures/i;

export function waRelevance(row: WaRow): Fit | null {
  if (/demonstration agency/i.test(row.organisation)) return null;
  const text = `${row.title} ${row.summary}`;
  const construction = CONSTRUCTION_CATEGORY.test(row.category) || (/civil engineering|bridge|concrete/i.test(row.summary) && /Engineering/i.test(row.category));
  if (!construction) return null;
  if (NOT_REINFORCEMENT.test(row.title)) return null;
  if (/maintenance|repair/i.test(row.title) && !/construction|construct/i.test(row.title)) return null;
  if (STRONG.test(text) || /concrete/i.test(row.summary)) return "strong";
  if (/maintenance and repair|maintenance services/i.test(row.summary)) return "weak";
  return "possible";
}

export function waOpportunity(row: WaRow, fit: Fit, eta: boolean, region: string): Opportunity {
  const iso = parseClosingDate(row.dateText);
  const dateLabel = row.dateText.replace(/(\d) ([A-Z][a-z]{2}), (\d{4})/, "$1 $2 $3");
  const kind: OpportunityKind = eta ? "pipeline" : "head_tender";
  const unspsc = row.summary.match(/UNSPSC:\s*(.*)$/i)?.[1]?.replace(/\s*Briefing.*$/i, "").trim();
  const why = eta
    ? `Early Tender Advice: upcoming government project${unspsc ? ` (${unspsc})` : ""}. Watch for the tender, then quote the builders who bid.`
    : `Government head-contractor tender${unspsc ? ` (${unspsc})` : ""}. Still Partners can quote the builders bidding on it for the reinforcement package.`;
  return {
    id: `wa-${row.id}`,
    kind,
    title: row.title,
    source: "Tenders WA",
    organisation: row.organisation || "Not stated",
    location: region || "Western Australia",
    closing: eta ? `Estimated advertising ${dateLabel}` : `${dateLabel} AWST`.trim(),
    closingDate: iso,
    whyFits: why,
    url: `https://www.tenders.wa.gov.au/watenders/tender/display/tender-details.action?id=${row.id}&action=display-tender-details`,
    ref: row.ref || undefined,
    fit,
    origin: "scan"
  };
}

const AT_CONSTRUCTION = /construct|building|refurbish|redevelop|civil|bridge|wharf|infrastructure|works|facility|upgrade|hangar|pavement|concrete/i;

export function ausTenderCandidate(item: RssItem) {
  const text = `${item.title} ${item.description}`;
  const wa = /\bWA\b|Western Australia|Perth|HMAS Stirling|Henderson|Exmouth|Pilbara|Learmonth|Pearce|Garden Island/i.test(text);
  return wa && AT_CONSTRUCTION.test(text);
}

export function ausTenderOpportunity(item: RssItem, detail: AusTenderDetail | null): Opportunity | null {
  const notice = /notice/i.test(item.title) || /notice/i.test(detail?.type ?? "");
  if (detail?.location && !/\bWA\b|Western Australia/i.test(detail.location)) return null;
  const text = `${item.title} ${detail?.description ?? item.description}`;
  if (detail?.category && !/construct|building|civil|bridge/i.test(detail.category) && !AT_CONSTRUCTION.test(item.title)) return null;
  const ref = detail?.ref || item.title.split(":")[0]?.trim();
  const title = item.title.includes(":") ? item.title.slice(item.title.indexOf(":") + 1).trim() : item.title;
  const iso = parseClosingDate(detail?.close);
  const fit: Fit = STRONG.test(text) ? "strong" : BUILD.test(text) ? "possible" : "weak";
  return {
    id: `at-${item.link.replace(/\/$/, "").split("/").pop()}`,
    kind: notice ? "pipeline" : "head_tender",
    title: notice ? `${title} (notice)` : title,
    source: "AusTender",
    organisation: detail?.agency || "Not stated",
    location: detail?.location ? `${detail.location}` : "WA",
    closing: detail?.close ? `${detail.close} (ACT time)` : "See listing",
    closingDate: iso,
    whyFits: notice
      ? `Federal notice about a WA project${detail?.description ? `: ${detail.description.slice(0, 220)}` : "."} Possible future subcontract partners.`
      : `Federal head-contractor tender for WA works${detail?.description ? `: ${detail.description.slice(0, 220)}` : "."} Quote the bidding contractors for reinforcement.`,
    url: item.link,
    ref: ref || undefined,
    fit,
    origin: "scan"
  };
}

export function e1Opportunity(url: string, p: E1Project): Opportunity | null {
  const wa = /\bWA\b|Western Australia/i.test(p.location);
  if (!wa || p.status !== "Live") return null;
  const reo = p.trades.filter(t => /reinforce/i.test(t));
  if (!reo.length) return null;
  if (p.trades.length >= 70) return null; // broad default trade lists are not reinforcement-specific
  if (/gofundme|appeal|donation|christmas greetings/i.test(p.title)) return null;
  const iso = parseClosingDate(p.closing);
  const slug = url.replace(/\/$/, "").split("/").pop() ?? url;
  return {
    id: `e1-${slug}`,
    kind: "subcontract",
    title: p.title || slug,
    source: "EstimateOne (E1)",
    organisation: "Builder(s) not shown publicly (behind E1 account)",
    location: p.location,
    closing: iso ? `${formatIsoDate(iso)} (quotes)` : "See listing",
    closingDate: iso,
    whyFits: `Trade list includes ${reo.join(" and ")}${p.trades.includes("Concrete") ? ", Concrete" : ""}${p.category ? `. ${p.category} project` : ""}.`,
    url,
    budget: p.budget || undefined,
    fit: reo.includes("Reinforcement") ? "strong" : "possible",
    origin: "scan"
  };
}
