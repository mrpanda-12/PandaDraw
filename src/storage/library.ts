import { failure, type PandaDrawError } from "../app/errors";
import { evictOffline } from "../catalog/offline";
import { parseDocumentXml } from "../format/parse";
import { documentToXml } from "../format/serialize";
import type { DrawingDocument, PaintCommand } from "../format/types";
import { renderThumbnail, THUMB_VERSION } from "../render/thumbnail";
import { deleteEntryById, getAllEntries, openDatabase, putEntry } from "./idb";
import { readJson, removeKey, writeJson } from "./local";

/** A saved drawing: the template document plus the paint commands on it. */
export type LibraryEntry = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  documentXml: string;
  commands: PaintCommand[];
  thumb: string;
  /** Preview format version; older entries are re-rendered once. */
  thumbVersion?: number;
  templateId?: string;
};

const LIBRARY_KEY = "library";
const MAX_ENTRIES = 500;

/**
 * In-memory copy of the library when IndexedDB is active. `null` means
 * IndexedDB is unavailable and localStorage is used directly instead.
 */
let cache: LibraryEntry[] | null = null;
let database: IDBDatabase | null = null;
let writeQueue: Promise<void> = Promise.resolve();
let writeErrorListener: ((error: PandaDrawError) => void) | null = null;
let lastFailure: PandaDrawError | null = null;

/** Called when a queued IndexedDB write fails, so the editor can report it. */
export function onLibraryWriteError(
  listener: ((error: PandaDrawError) => void) | null,
): void {
  writeErrorListener = listener;
}

/** Technical details of the last failed create or save, for error messages. */
export function lastLibraryFailure(): PandaDrawError | null {
  return lastFailure;
}

function isEntry(value: unknown): value is LibraryEntry {
  const entry = value as Partial<LibraryEntry> | null;
  return (
    typeof entry === "object" &&
    entry !== null &&
    typeof entry.id === "string" &&
    typeof entry.documentXml === "string"
  );
}

function readLocal(): LibraryEntry[] {
  const entries = readJson<LibraryEntry[]>(LIBRARY_KEY, []);
  return Array.isArray(entries) ? entries.filter(isEntry) : [];
}

function read(): LibraryEntry[] {
  return cache ? cache.slice() : readLocal();
}

function writeLocal(entries: LibraryEntry[]): boolean {
  return writeJson(LIBRARY_KEY, entries);
}

/** Queue one IndexedDB write so saves land in order; a failure never stops the queue. */
function queueWrite(task: () => Promise<void>, what?: string): void {
  writeQueue = writeQueue.then(task).catch((error) => {
    console.error("Pandadraw: library write failed", error);
    if (!what) return;
    lastFailure = failure(what, error);
    writeErrorListener?.(lastFailure);
  });
}

function persistEntry(entry: LibraryEntry): void {
  const db = database;
  if (!db) return;
  queueWrite(async () => {
    await putEntry(db, entry);
    lastFailure = null;
  }, "save");
}

function deletePersisted(id: string): void {
  const db = database;
  if (!db) return;
  queueWrite(() => deleteEntryById(db, id));
}

/**
 * Load the drawing library from IndexedDB, moving any old localStorage copy
 * over on first run so existing drawings are kept. When IndexedDB cannot be
 * opened, the library keeps using localStorage through the old code path.
 */
export async function initLibrary(): Promise<void> {
  if (cache) return;
  try {
    const db = await openDatabase();
    let loaded = (await getAllEntries<unknown>(db)).filter(isEntry);

    const legacy = readLocal();
    if (legacy.length > 0) {
      const known = new Set(loaded.map((entry) => entry.id));
      for (const entry of legacy) {
        if (known.has(entry.id)) continue;
        loaded.push(entry);
        await putEntry(db, entry);
      }
      // Saved drawings no longer count against the small localStorage quota.
      removeKey(LIBRARY_KEY);
    }

    loaded.sort((a, b) => a.createdAt - b.createdAt);
    database = db;
    cache = loaded;
  } catch (error) {
    console.warn(
      "Pandadraw: IndexedDB unavailable, keeping the library in localStorage",
      error,
    );
  }
}

/** Room one entry needs, in JS string characters (localStorage stores UTF-16). */
function entryChars(entry: LibraryEntry): number {
  return (
    entry.documentXml.length +
    (entry.thumb?.length ?? 0) +
    JSON.stringify(entry.commands).length +
    4096
  );
}

/**
 * Save the library, making room when storage is full. The offline template
 * cache is downloaded again on demand, so it gives way long before a drawing
 * is lost. Only used in the localStorage fallback.
 */
function writeWithRoom(entries: LibraryEntry[], what: string): boolean {
  if (writeLocal(entries)) {
    lastFailure = null;
    return true;
  }
  const needed = entries.reduce(
    (total, entry) => total + entryChars(entry),
    0,
  );
  if (evictOffline(needed) > 0 && writeLocal(entries)) {
    lastFailure = null;
    return true;
  }
  if (evictOffline(Number.POSITIVE_INFINITY) > 0 && writeLocal(entries)) {
    lastFailure = null;
    return true;
  }
  lastFailure = failure(what, new Error("device storage is full"));
  return false;
}

export function listLibrary(): LibraryEntry[] {
  return read().sort((a, b) => b.updatedAt - a.updatedAt);
}

export function getEntry(id: string): LibraryEntry | null {
  return read().find((entry) => entry.id === id) ?? null;
}

export function newEntryId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `art-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createEntry(
  document: DrawingDocument,
  options: { title?: string; templateId?: string } = {},
): LibraryEntry | null {
  const now = Date.now();
  const entry: LibraryEntry = {
    id: newEntryId(),
    title: options.title ?? "",
    createdAt: now,
    updatedAt: now,
    documentXml: documentToXml(document),
    commands: [],
    thumb: renderThumbnail(document, [], 640),
    thumbVersion: THUMB_VERSION,
    ...(options.templateId ? { templateId: options.templateId } : {}),
  };

  if (cache) {
    cache.push(entry);
    while (cache.length > MAX_ENTRIES) {
      const dropped = cache.shift();
      if (dropped) deletePersisted(dropped.id);
    }
    persistEntry(entry);
    return entry;
  }

  const entries = readLocal();
  entries.push(entry);
  return writeWithRoom(entries.slice(-MAX_ENTRIES), "create drawing")
    ? entry
    : null;
}

export function saveEntry(entry: LibraryEntry): boolean {
  const next = { ...entry, updatedAt: Date.now(), thumbVersion: THUMB_VERSION };

  if (cache) {
    const index = cache.findIndex((item) => item.id === next.id);
    if (index === -1) {
      cache.push(next);
    } else {
      cache[index] = next;
    }
    persistEntry(next);
    return true;
  }

  const entries = readLocal();
  const index = entries.findIndex((item) => item.id === entry.id);
  if (index === -1) {
    entries.push(next);
  } else {
    entries[index] = next;
  }
  return writeWithRoom(entries, "save");
}

export function deleteEntry(id: string): void {
  if (cache) {
    cache = cache.filter((entry) => entry.id !== id);
    deletePersisted(id);
    return;
  }
  writeLocal(readLocal().filter((entry) => entry.id !== id));
}

export function entryDocument(entry: LibraryEntry): DrawingDocument | null {
  const parsed = parseDocumentXml(entry.documentXml);
  return parsed.ok ? parsed.document : null;
}

export function countLibrary(): number {
  return read().length;
}

/**
 * Rebuild previews written by an older renderer (they had a transparent
 * background, which JPEG showed as black). Returns the fresh library list.
 */
export function refreshLibraryThumbnails(): LibraryEntry[] {
  const entries = read();
  let changed = false;
  const next = entries.map((entry) => {
    if (entry.thumbVersion === THUMB_VERSION) return entry;
    const parsed = parseDocumentXml(entry.documentXml);
    if (!parsed.ok) return entry;
    const commands = Array.isArray(entry.commands) ? entry.commands : [];
    changed = true;
    const updated: LibraryEntry = {
      ...entry,
      thumb: renderThumbnail(parsed.document, commands, 640),
      thumbVersion: THUMB_VERSION,
    };
    if (cache) persistEntry(updated);
    return updated;
  });
  if (changed) {
    if (cache) cache = next;
    else writeLocal(next);
  }
  return next.sort((a, b) => b.updatedAt - a.updatedAt);
}
