import { useCallback, useEffect, useRef, useState } from "react";
import { parseDocumentXml } from "../format/parse";
import type { DrawingDocument, PaintCommand } from "../format/types";
import { renderThumbnail, THUMB_VERSION } from "../render/thumbnail";
import { getEntry, saveEntry, type LibraryEntry } from "../storage/library";

export type SaveStatus = "loading" | "saved" | "saving" | "error" | "missing";

type History = { commands: PaintCommand[]; redo: PaintCommand[] };

const AUTOSAVE_DELAY_MS = 700;

/**
 * Loads one library entry and owns its paint history.
 *
 * The command list is the source of truth: undo drops the newest command and
 * the canvas replays the rest. Every history update is a pure reducer so React
 * StrictMode double-invocation cannot corrupt undo/redo.
 */
export function useArtwork(
  entryId: string,
  /** Live editor snapshot; falls back to a re-render when not available. */
  getPreview?: () => string | null,
) {
  const [document, setDocument] = useState<DrawingDocument | null>(null);
  const [history, setHistory] = useState<History>({
    commands: [],
    redo: [],
  });
  const [status, setStatus] = useState<SaveStatus>("loading");
  const [title, setTitle] = useState("");

  const entryRef = useRef<LibraryEntry | null>(null);
  const documentRef = useRef<DrawingDocument | null>(null);
  const loadedRef = useRef(false);
  const previewRef = useRef(getPreview);
  previewRef.current = getPreview;

  const { commands, redo } = history;

  useEffect(() => {
    const found = getEntry(entryId);
    if (!found) {
      setStatus("missing");
      return;
    }
    const parsed = parseDocumentXml(found.documentXml);
    if (!parsed.ok) {
      setStatus("error");
      return;
    }
    entryRef.current = found;
    documentRef.current = parsed.document;
    loadedRef.current = true;
    setDocument(parsed.document);
    setHistory({
      commands: Array.isArray(found.commands) ? found.commands : [],
      redo: [],
    });
    setTitle(found.title);
    setStatus("saved");
  }, [entryId]);

  const persist = useCallback((): boolean => {
    const current = entryRef.current;
    const doc = documentRef.current;
    if (!current || !doc) return false;

    // A screenshot of the editor is the truest preview; re-render as fallback.
    const shot = previewRef.current?.() ?? "";
    const updated: LibraryEntry = {
      ...current,
      title,
      commands,
      thumb: shot || renderThumbnail(doc, commands, 640),
      thumbVersion: THUMB_VERSION,
    };
    const ok = saveEntry(updated);
    entryRef.current = { ...updated };
    setStatus(ok ? "saved" : "error");
    return ok;
  }, [commands, title]);

  /** Write immediately; used when leaving the editor. */
  const flush = useCallback(() => {
    if (!loadedRef.current) return;
    persist();
  }, [persist]);

  // Debounced autosave after any paint or rename.
  useEffect(() => {
    if (!loadedRef.current) return;
    setStatus("saving");
    const timer = window.setTimeout(() => {
      persist();
    }, AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [commands, title, persist]);

  const commit = useCallback((command: PaintCommand) => {
    setHistory((current) => ({
      commands: [...current.commands, command],
      redo: [],
    }));
  }, []);

  const undo = useCallback(() => {
    setHistory((current) => {
      if (current.commands.length === 0) return current;
      const last = current.commands[current.commands.length - 1];
      return {
        commands: current.commands.slice(0, -1),
        redo: [...current.redo, last],
      };
    });
  }, []);

  const redoLast = useCallback(() => {
    setHistory((current) => {
      if (current.redo.length === 0) return current;
      const command = current.redo[current.redo.length - 1];
      return {
        commands: [...current.commands, command],
        redo: current.redo.slice(0, -1),
      };
    });
  }, []);

  return {
    document,
    commands,
    title,
    status,
    canUndo: commands.length > 0,
    canRedo: redo.length > 0,
    commit,
    undo,
    redo: redoLast,
    rename: setTitle,
    flush,
  };
}
