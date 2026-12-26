import { listKeys, readJson, removeKey, writeJson } from "../storage/local";
import type { CatalogTemplate } from "./types";

/**
 * Offline cache for template documents. Stored per template so one corrupt
 * entry can't take down the whole cache, plus a light index for byte totals.
 */
const INDEX_KEY = "offlineIndex";

type IndexEntry = { id: string; sizeBytes: number };

export type OfflineTemplate = {
  id: string;
  title: string;
  tags: string[];
  documentXml: string;
  sizeBytes: number;
  savedAt: number;
  updatedAt?: string;
};

function index(): IndexEntry[] {
  return readJson<IndexEntry[]>(INDEX_KEY, []);
}

function entryKey(id: string): string {
  return `offline:${id}`;
}

export function offlineBytes(): number {
  return index().reduce((total, entry) => total + entry.sizeBytes, 0);
}

export function offlineCount(): number {
  return index().length;
}

export function isOffline(id: string): boolean {
  return getOffline(id) !== null;
}

export function getOffline(id: string): OfflineTemplate | null {
  const stored = readJson<OfflineTemplate | null>(entryKey(id), null);
  if (!stored || typeof stored.documentXml !== "string") return null;
  return stored;
}

export function putOffline(
  template: CatalogTemplate,
  documentXml: string,
): boolean {
  const record: OfflineTemplate = {
    id: template.id,
    title: template.title,
    tags: template.tags,
    documentXml,
    sizeBytes: documentXml.length,
    savedAt: Date.now(),
    ...(template.updatedAt ? { updatedAt: template.updatedAt } : {}),
  };
  if (!writeJson(entryKey(template.id), record)) return false;

  const nextIndex = index().filter((item) => item.id !== template.id);
  nextIndex.push({ id: template.id, sizeBytes: record.sizeBytes });
  if (!writeJson(INDEX_KEY, nextIndex)) {
    // An unindexed record could never be evicted again, so undo it.
    removeKey(entryKey(template.id));
    return false;
  }
  return true;
}

export function clearOffline(): void {
  for (const entry of index()) removeKey(entryKey(entry.id));
  removeKey(INDEX_KEY);
}

/**
 * Free cached template bytes, oldest download first. Cached templates can
 * always be fetched again, while a saved drawing cannot, so artwork saves use
 * this to make room. Returns the number of characters freed.
 */
export function evictOffline(characters: number): number {
  if (characters <= 0) return 0;
  const entries = index();
  let freed = 0;
  const kept: IndexEntry[] = [];
  for (const entry of entries) {
    if (freed < characters) {
      removeKey(entryKey(entry.id));
      freed += entry.sizeBytes;
    } else {
      kept.push(entry);
    }
  }
  if (freed > 0) writeJson(INDEX_KEY, kept);
  // Records missing from the index (for example after a failed index write)
  // would hold space forever, so sweep them too while more room is needed.
  if (freed < characters) {
    const known = new Set(kept.map((item) => item.id));
    for (const key of listKeys("offline:")) {
      const id = key.slice("offline:".length);
      if (known.has(id)) continue;
      removeKey(key);
      freed += 1;
    }
  }
  return freed;
}

