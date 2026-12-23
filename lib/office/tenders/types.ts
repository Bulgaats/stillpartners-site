// Internal tender & opportunity scanner types (office only).
export type OpportunityKind = "subcontract" | "head_tender" | "pipeline";
export type Fit = "strong" | "possible" | "weak";
export type ListingState = "listed" | "not_seen" | "closed";

export type Opportunity = {
  id: string;
  kind: OpportunityKind;
  title: string;
  source: string;
  organisation: string;
  location: string;
  /** Closing date as published (or estimated advertising date for pipeline items). */
  closing: string;
  /** ISO date (YYYY-MM-DD, Perth) parsed from the closing text, when a date is present. */
  closingDate?: string | null;
  whyFits: string;
  url: string;
  ref?: string;
  budget?: string;
  fit?: Fit;
  /** Builders / contractors publicly named for this project, if any. */
  partners?: string[];
  firstSeen?: string;
  lastSeen?: string;
  state?: ListingState;
  origin?: "research" | "scan";
};

export type SourceStatus = {
  source: string;
  ok: boolean;
  checkedAt: string;
  detail: string;
};

export type TenderSnapshot = {
  version: 1;
  scannedAt: string | null;
  opportunities: Opportunity[];
  sources: SourceStatus[];
};

export const KIND_LABELS: Record<OpportunityKind, string> = {
  subcontract: "Builder quote requests (reinforcement trade)",
  head_tender: "Head-contractor tenders (quote the bidding builders)",
  pipeline: "Upcoming projects & partner leads"
};
