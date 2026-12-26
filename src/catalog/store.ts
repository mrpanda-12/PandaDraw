import { useEffect, useSyncExternalStore } from "react";
import { failure } from "../app/errors";
import { fetchTemplateDocument } from "./download";
import { evictOffline, isOffline, putOffline } from "./offline";
import { prefetchTemplates, type DownloadState } from "./prefetch";
import { loadCatalog } from "./sync";
import type { CatalogTemplate } from "./types";

export type CatalogSource = "network" | "cache" | "starter";

export type CatalogState = {
  status: "idle" | "loading" | "ready";
  templates: CatalogTemplate[];
  source: CatalogSource | null;
  fetchedAt: number | null;
  online: boolean;
  error: string | null;
  downloads: Record<string, DownloadState>;
};

const initialState: CatalogState = {
  status: "idle",
  templates: [],
  source: null,
  fetchedAt: null,
  online: true,
  error: null,
  downloads: {},
};

let state: CatalogState = initialState;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit(patch: Partial<CatalogState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function snapshot(): CatalogState {
  return state;
}

export function clearDownloadStates(): void {
  emit({ downloads: {} });
}

export function markDownload(id: string, next: DownloadState): void {
  if (state.downloads[id] === next) return;
  emit({ downloads: { ...state.downloads, [id]: next } });
}

async function begin(): Promise<void> {
  emit({ status: "loading" });
  const result = await loadCatalog();

  const downloads: Record<string, DownloadState> = {};
  for (const template of result.templates) {
    if (isOffline(template.id)) downloads[template.id] = "offline";
  }

  emit({
    status: "ready",
    templates: result.templates,
    source: result.source,
    fetchedAt: result.fetchedAt,
    online: result.online,
    error: result.error ?? null,
    downloads,
  });

  void prefetchTemplates(result.templates, markDownload);
}

export function ensureCatalog(): Promise<void> {
  if (!loading) loading = begin();
  return loading;
}

/** Force a re-fetch (used by "retry" after an offline start). */
export function refreshCatalog(): Promise<void> {
  loading = null;
  return ensureCatalog();
}

/** Re-run the prefetcher, e.g. after the download cap changed in settings. */
export function prefetchNow(): void {
  if (state.status !== "ready") return;
  void prefetchTemplates(state.templates, markDownload);
}

/** Explicit download from a card/preview; also used by the prefetcher path. */
export async function downloadTemplate(
  template: CatalogTemplate,
): Promise<string> {
  markDownload(template.id, "downloading");
  try {
    const xml = await fetchTemplateDocument(template);
    if (!putOffline(template, xml)) {
      // The cache filled up: free older cached templates and retry once.
      evictOffline(xml.length);
      if (!putOffline(template, xml)) {
        throw failure("download", new Error("Out of storage"));
      }
    }
    markDownload(template.id, "offline");
    return xml;
  } catch (error) {
    markDownload(template.id, "failed");
    throw error;
  }
}

export function useCatalog(): CatalogState {
  useEffect(() => {
    void ensureCatalog();
  }, []);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
