import { evictOffline } from "../catalog/offline";
import { parseDocumentXml } from "../format/parse";
import { documentToXml } from "../format/serialize";
import type { DrawingDocument, PaintCommand } from "../format/types";
import { renderThumbnail, THUMB_VERSION } from "../render/thumbnail";
import { readJson, writeJson } from "./local";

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

function read(): LibraryEntry[] {
  const entries = readJson<LibraryEntry[]>(LIBRARY_KEY, []);
  return Array.isArray(entries)
    ? entries.filter(
        (entry): entry is LibraryEntry =>
          typeof entry?.id === "string" &&
          typeof entry?.documentXml === "string",
      )
    : [];
}

function write(entries: LibraryEntry[]): boolean {
  return writeJson(LIBRARY_KEY, entries);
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
 * is lost; without this, a full catalog cache made every new drawing vanish.
 */
function writeWithRoom(entries: LibraryEntry[]): boolean {
  if (write(entries)) return true;
  const needed = entries.reduce(
    (total, entry) => total + entryChars(entry),
    0,
  );
  if (evictOffline(needed) > 0 && write(entries)) return true;
  if (evictOffline(Number.POSITIVE_INFINITY) > 0 && write(entries)) return true;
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
  const entries = read();
  entries.push(entry);
  return writeWithRoom(entries.slice(-MAX_ENTRIES)) ? entry : null;
}

export function saveEntry(entry: LibraryEntry): boolean {
  const entries = read();
  const index = entries.findIndex((item) => item.id === entry.id);
  const next = { ...entry, updatedAt: Date.now(), thumbVersion: THUMB_VERSION };
  if (index === -1) {
    entries.push(next);
  } else {
    entries[index] = next;
  }
  return writeWithRoom(entries);
}

export function deleteEntry(id: string): void {
  write(read().filter((entry) => entry.id !== id));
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
    return {
      ...entry,
      thumb: renderThumbnail(parsed.document, commands, 640),
      thumbVersion: THUMB_VERSION,
    };
  });
  if (changed) write(next);
  return next.sort((a, b) => b.updatedAt - a.updatedAt);
}
