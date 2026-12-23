// Stores the latest tender scan in the existing private "invoices" storage bucket (service role only),
// so no new database table or migration is needed. Falls back to the researched seed when nothing is stored.
import { createServiceRoleSupabaseClient } from "@/lib/supabase/server";
import { seedSnapshot } from "./scan";
import type { TenderSnapshot } from "./types";

const BUCKET = "invoices";
const PATH = "office-internal/tenders/latest.json";

export type LoadedSnapshot = { snapshot: TenderSnapshot; storage: "stored" | "seed" | "unavailable"; note?: string };

function serviceClient() {
  try { return createServiceRoleSupabaseClient(); } catch { return null; }
}

export async function loadTenderSnapshot(): Promise<LoadedSnapshot> {
  const db = serviceClient();
  if (!db) return { snapshot: seedSnapshot(), storage: "unavailable", note: "Saved scans need server storage, which is not configured here. Showing the researched listings." };
  const { data, error } = await db.storage.from(BUCKET).download(PATH);
  if (error || !data) return { snapshot: seedSnapshot(), storage: "seed" };
  try {
    const parsed = JSON.parse(await data.text()) as TenderSnapshot;
    if (parsed?.version === 1 && Array.isArray(parsed.opportunities)) return { snapshot: parsed, storage: "stored" };
  } catch { /* fall through to seed */ }
  return { snapshot: seedSnapshot(), storage: "seed" };
}

export async function saveTenderSnapshot(snapshot: TenderSnapshot): Promise<boolean> {
  const db = serviceClient();
  if (!db) return false;
  const body = new Blob([JSON.stringify(snapshot)], { type: "application/json" });
  const { error } = await db.storage.from(BUCKET).upload(PATH, body, { contentType: "application/json", upsert: true });
  if (error) { console.info("tender_snapshot_save_failed", { message: error.message }); return false; }
  return true;
}
