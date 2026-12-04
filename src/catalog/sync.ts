import { CATALOG, rawUrl } from "../config";
import { readJson, writeJson } from "../storage/local";
import { STARTER_TEMPLATES } from "./starter";
import type { CatalogSnapshot, CatalogTemplate } from "./types";

const CACHE_KEY = "catalogCache";
const FETCH_TIMEOUT_MS = 5_000;
const MAX_TEMPLATES = 2_000;

type CachedCatalog = {
  fetchedAt: number;
  etag: string | null;
  templates: CatalogTemplate[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isoTimestamp(value: unknown): string | null {
  const raw = asString(value);
  if (!raw) return null;
  const time = Date.parse(raw);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/**
 * Validate one manifest entry. Only `.pdt` files survive, so anything else
 * committed to the repo is ignored rather than shown as a broken card.
 */
function parseTemplate(raw: unknown): CatalogTemplate | null {
  if (!isRecord(raw)) return null;

  const id = asString(raw.id);
  const title = asString(raw.title);
  const file = asString(raw.file);
  const createdAt = isoTimestamp(raw.createdAt);
  if (!id || !title || !file || !createdAt) return null;
  if (!/\.pdt$/i.test(file)) return null;

  const tags = Array.isArray(raw.tags)
    ? raw.tags.filter((tag): tag is string => typeof tag === "string")
    : [];

  const thumb = asString(raw.thumb);
  const titleDe = asString(raw.titleDe);
  const updatedAt = isoTimestamp(raw.updatedAt);
  const sizeBytes =
    typeof raw.sizeBytes === "number" && Number.isFinite(raw.sizeBytes)
      ? raw.sizeBytes
      : undefined;

  return {
    id,
    title,
    ...(titleDe ? { titleDe } : {}),
    file,
    ...(thumb ? { thumb } : {}),
    tags,
    createdAt,
    ...(updatedAt ? { updatedAt } : {}),
    ...(sizeBytes !== undefined ? { sizeBytes } : {}),
    source: "remote",
  };
}

function parseManifest(payload: unknown): CatalogTemplate[] {
  if (!isRecord(payload)) throw new Error("Catalog manifest is not an object");
  const list = payload.templates;
  if (!Array.isArray(list)) throw new Error("Catalog manifest has no templates");

  const seen = new Set<string>();
  const templates: CatalogTemplate[] = [];
  for (const raw of list) {
    if (templates.length >= MAX_TEMPLATES) break;
    const template = parseTemplate(raw);
    if (!template || seen.has(template.id)) continue;
    seen.add(template.id);
    templates.push(template);
  }
  return templates;
}

function starterSnapshot(error?: string): CatalogSnapshot {
  return {
    templates: [...STARTER_TEMPLATES],
    source: "starter",
    fetchedAt: null,
    online: typeof navigator === "undefined" ? false : navigator.onLine,
    ...(error ? { error } : {}),
  };
}

function cachedSnapshot(cached: CachedCatalog, error?: string): CatalogSnapshot {
  return {
    templates: cached.templates,
    source: "cache",
    fetchedAt: cached.fetchedAt,
    online: false,
    ...(error ? { error } : {}),
  };
}

/**
 * Load the catalog: render from cache immediately, revalidate with a
 * conditional GET, fall back to bundled starter templates on a cold failure.
 */
export async function loadCatalog(): Promise<CatalogSnapshot> {
  const cached = readJson<CachedCatalog | null>(CACHE_KEY, null);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {};
    if (cached?.etag) headers["If-None-Match"] = cached.etag;

    const response = await fetch(rawUrl(CATALOG.manifestPath), {
      headers,
      signal: controller.signal,
      cache: "no-cache",
    });

    if (response.status === 304 && cached) {
      return {
        templates: cached.templates,
        source: "cache",
        fetchedAt: cached.fetchedAt,
        online: true,
      };
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);

    const templates = parseManifest(await response.json());
    const snapshot: CachedCatalog = {
      fetchedAt: Date.now(),
      etag: response.headers.get("etag"),
      templates,
    };
    writeJson(CACHE_KEY, snapshot);
    return {
      templates,
      source: "network",
      fetchedAt: snapshot.fetchedAt,
      online: true,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Catalog unreachable";
    if (cached?.templates.length) return cachedSnapshot(cached, message);
    return starterSnapshot(message);
  } finally {
    clearTimeout(timer);
  }
}
