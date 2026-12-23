"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KIND_LABELS, type Opportunity, type OpportunityKind, type TenderSnapshot } from "@/lib/office/tenders/types";

type Loaded = { snapshot: TenderSnapshot; storage: string; saved?: boolean; note?: string };
type SourceNote = { source: string; feasible: string; notes: string };
type NoMatch = { source: string; result: string };

const AUTO_REFRESH_MS = 12 * 60 * 60 * 1000;
const KINDS: OpportunityKind[] = ["subcontract", "head_tender", "pipeline"];

function perthTime(iso: string | null) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Perth", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) + " AWST";
}

const FIT_RANK: Record<string, number> = { strong: 0, possible: 1 };
function fitRank(o: Opportunity) {
  return o.fit ? FIT_RANK[o.fit] ?? 2 : 0;
}

function sortKey(o: Opportunity) {
  return o.closingDate ?? "9999-12-31";
}

const STATE_LABEL: Record<string, string> = { not_seen: "Not seen in latest scan", closed: "Closed" };

export function TenderScanner({ initial, storage, storageNote, researchedAt, summary, sourceNotes, checkedNoMatch }: { initial: TenderSnapshot; storage: string; storageNote?: string; researchedAt: string; summary: string; sourceNotes: SourceNote[]; checkedNoMatch: NoMatch[] }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(storageNote ?? "");
  const [kind, setKind] = useState<"all" | OpportunityKind>("all");
  const [showClosed, setShowClosed] = useState(false);
  const [showWeak, setShowWeak] = useState(false);
  const [query, setQuery] = useState("");
  const started = useRef(false);

  const refresh = useCallback(async (auto: boolean) => {
    setBusy(true);
    setMessage(auto ? "Checking public tender sources automatically…" : "Checking public tender sources…");
    try {
      const res = await fetch("/api/office/tenders", { method: "POST", cache: "no-store" });
      if (!res.ok) throw new Error(res.status === 401 ? "Please sign in to the office again." : "The scan could not run.");
      const data = (await res.json()) as Loaded;
      setSnapshot(data.snapshot);
      const failed = data.snapshot.sources.filter(s => !s.ok && ["Tenders WA", "AusTender", "EstimateOne (E1)"].includes(s.source)).map(s => s.source);
      setMessage([`Scan finished ${perthTime(data.snapshot.scannedAt)}.`, failed.length ? `Could not refresh: ${failed.join(", ")}.` : "", data.note ?? ""].filter(Boolean).join(" "));
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "The scan could not run.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const last = snapshot.scannedAt ? new Date(snapshot.scannedAt).getTime() : 0;
    if (Date.now() - last > AUTO_REFRESH_MS) void refresh(true);
  }, [refresh, snapshot.scannedAt]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return snapshot.opportunities
      .filter(o => showClosed || o.state !== "closed")
      .filter(o => showWeak || o.fit !== "weak" || o.origin !== "scan")
      .filter(o => kind === "all" || o.kind === kind)
      .filter(o => !q || [o.title, o.organisation, o.location, o.source, o.whyFits].some(v => v?.toLowerCase().includes(q)))
      .sort((a, b) => fitRank(a) - fitRank(b) || sortKey(a).localeCompare(sortKey(b)) || a.title.localeCompare(b.title));
  }, [snapshot, kind, showClosed, showWeak, query]);

  const counts = useMemo(() => Object.fromEntries(KINDS.map(k => [k, snapshot.opportunities.filter(o => o.kind === k && o.state !== "closed" && !(o.fit === "weak" && o.origin === "scan")).length])) as Record<OpportunityKind, number>, [snapshot]);
  const newCount = snapshot.opportunities.filter(o => o.origin === "scan").length;

  return <>
    <section className="ember-panel tender-toolbar" aria-label="Scan status">
      <p style={{ margin: 0 }}><strong>{snapshot.scannedAt ? `Last automatic scan: ${perthTime(snapshot.scannedAt)}` : `Researched listings from ${researchedAt}`}</strong></p>
      <p className="muted" style={{ margin: "6px 0 0" }}>{snapshot.opportunities.filter(o => o.state !== "closed" && !(o.fit === "weak" && o.origin === "scan")).length} open opportunities · {counts.subcontract} builder quote requests · {counts.head_tender} head-contractor tenders · {counts.pipeline} upcoming / partner leads{newCount ? ` · ${newCount} found by scans` : ""}</p>
      <p className="ember-footnote">Sources are re-checked automatically when this page is opened and the last scan is more than 12 hours old. Only public listings are read; nothing is submitted and no one is contacted.</p>
      {storage === "unavailable" && !storageNote ? <p className="ember-footnote">Saved scans are unavailable here, so results show until the page is reloaded.</p> : null}
      <div className="ember-chips" style={{ marginBottom: 0 }}>
        <button type="button" className="ember-primary" style={{ width: "auto", marginTop: 0 }} disabled={busy} onClick={() => void refresh(false)}>{busy ? "Scanning…" : "Scan now"}</button>
      </div>
      {message ? <p role="status" className="ember-notice">{message}</p> : null}
    </section>

    <div className="ember-chips" aria-label="Opportunity type">
      <button type="button" aria-pressed={kind === "all"} onClick={() => setKind("all")}>All</button>
      {KINDS.map(k => <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND_LABELS[k]} ({counts[k]})</button>)}
    </div>
    <div className="tender-filters">
      <label>Search <input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Project, organisation, suburb" /></label>
      <label className="tender-check"><input type="checkbox" checked={showClosed} onChange={e => setShowClosed(e.target.checked)} /> Show closed</label>
      <label className="tender-check"><input type="checkbox" checked={showWeak} onChange={e => setShowWeak(e.target.checked)} /> Show weak-fit scan results ({snapshot.opportunities.filter(o => o.fit === "weak" && o.origin === "scan" && (showClosed || o.state !== "closed")).length})</label>
    </div>

    {KINDS.filter(k => kind === "all" || kind === k).map(k => {
      const list = visible.filter(o => o.kind === k);
      if (!list.length) return null;
      return <section key={k} aria-label={KIND_LABELS[k]}>
        <div className="ember-section-heading"><h2>{KIND_LABELS[k]}</h2><span className="muted">{list.length}</span></div>
        {k === "head_tender" ? <p className="muted">These government tenders are for head contractors. The partner route is to quote the builders bidding on them.</p> : null}
        <div className="tender-list">{list.map(o => <article className="ember-panel tender-card" key={o.id}>
          <div className="tender-card-top">
            <span className="tender-source">{o.source}</span>
            {o.fit ? <span className={`tender-fit tender-fit-${o.fit}`}>{o.fit === "strong" ? "Strong fit" : o.fit === "possible" ? "Possible fit" : "Weak fit"}</span> : null}
            {o.origin === "scan" ? <span className="tender-fit">Found by scan</span> : null}
            {o.state && STATE_LABEL[o.state] ? <span className="tender-fit">{STATE_LABEL[o.state]}</span> : null}
          </div>
          <h3>{o.title}</h3>
          <dl className="tender-meta">
            <div><dt>Organisation</dt><dd>{o.organisation}</dd></div>
            <div><dt>Location</dt><dd>{o.location}</dd></div>
            <div><dt>{o.kind === "pipeline" ? "Timing" : "Closes"}</dt><dd>{o.closing || "See listing"}</dd></div>
            {o.budget ? <div><dt>Budget</dt><dd>{o.budget}</dd></div> : null}
            {o.ref ? <div><dt>Reference</dt><dd>{o.ref}</dd></div> : null}
          </dl>
          <p className="tender-why"><strong>Why it fits:</strong> {o.whyFits}</p>
          {o.partners?.length ? <p className="tender-why"><strong>Named companies:</strong> {o.partners.join(", ")}</p> : null}
          <a className="ember-link" href={o.url} target="_blank" rel="noopener noreferrer">Open original listing ↗</a>
        </article>)}</div>
      </section>;
    })}
    {!visible.length ? <p className="ember-empty">No opportunities match this filter.</p> : null}

    <details className="ember-panel" style={{ marginTop: 24 }}>
      <summary>Sources and scan details</summary>
      <p className="muted">{summary}</p>
      {snapshot.sources.length ? <><h3>Last scan</h3><ul>{snapshot.sources.map(s => <li key={s.source}><strong>{s.source}:</strong> {s.detail}</li>)}</ul></> : null}
      <h3>What can be checked automatically</h3>
      <ul>{sourceNotes.map(s => <li key={s.source}><strong>{s.source}</strong> ({s.feasible}): {s.notes}</li>)}</ul>
      <h3>Checked during research, nothing usable recorded</h3>
      <ul>{checkedNoMatch.map(s => <li key={s.source}><strong>{s.source}:</strong> {s.result}</li>)}</ul>
    </details>

    <style>{`
      .tender-filters{display:flex;gap:12px;align-items:end;flex-wrap:wrap;margin:0 0 18px}
      .tender-filters label{display:grid;gap:6px;font-size:12px;color:var(--muted);flex:1;min-width:220px}
      .tender-filters .tender-check{display:flex;align-items:center;gap:8px;flex:none;min-width:0;min-height:44px}
      .tender-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px;margin:12px 0 26px}
      .tender-card{margin:0;display:flex;flex-direction:column;gap:8px}
      .tender-card h3{font-size:16px;margin:0;line-height:1.35}
      .tender-card-top{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
      .tender-source{font-size:11px;font-weight:700;letter-spacing:.5px;color:var(--accent);text-transform:uppercase}
      .tender-fit{font-size:11px;border:1px solid var(--line);border-radius:999px;padding:2px 8px;color:var(--muted)}
      .tender-fit-strong{border-color:#567565;color:#b5dfcd}
      .tender-meta{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;margin:4px 0}
      .tender-meta dt{font-size:11px;color:var(--muted)}
      .tender-meta dd{margin:0;font-size:13px}
      .tender-why{margin:0;font-size:13px;line-height:1.5}
      .tender-card .ember-link{margin-top:auto}
      @media(max-width:550px){.tender-list{grid-template-columns:1fr}.tender-meta{grid-template-columns:1fr}}
    `}</style>
  </>;
}
