import { useCallback, useEffect, useRef, useState } from "react";
import { failure, formatTechnicalError } from "../app/errors";
import { parseDocumentXml } from "../format/parse";
import type { DrawingDocument, PaintCommand } from "../format/types";
import { renderThumbnail, THUMB_VERSION } from "../render/thumbnail";
import {
  getEntry,
  lastLibraryFailure,
  onLibraryWriteError,
  saveEntry,
  type LibraryEntry,
} from "../storage/library";

export type SaveStatus = "loading" | "saved" | "saving" | "error" | "missing";

type History = { commands: PaintCommand[]; redo: PaintCommand[] };

const AUTOSAVE_DELAY_MS = 700;

/** Java-style backtrace for the last failed save. */
function describeSaveFailure(): string {
  const error =
    lastLibraryFailure() ?? failure("save", new Error("device storage is full"));
  return formatTechnicalError(error, "save");
}

/**
 * Loads one library entry and owns its paint history.
 *
 * The command list is the source of truth: undo drops the newest command and
 * the canvas replays the rest. Every history update is a pure reducer so React
 * StrictMode double-invocation cannot corrupt undo/redo.
 */
export function useArtwork(
  entryId: string,
) {
  const [document, setDocument] = useState<DrawingDocument | null>(null);
  const [history, setHistory] = useState<History>({
    commands: [],
    redo: [],
  });
  const [status, setStatus] = useState<SaveStatus>("loading");
  const [title, setTitle] = useState("");
  /** Technical backtrace of the failed save, when the status is "error". */
  const [saveError, setSaveError] = useState<string | null>(null);

  const entryRef = useRef<LibraryEntry | null>(null);
  const documentRef = useRef<DrawingDocument | null>(null);
  const loadedRef = useRef(false);
  // Latest values for saves triggered outside a render (unmount, background).
  const commandsRef = useRef<PaintCommand[]>([]);
  const titleRef = useRef("");

  const { commands, redo } = history;
  commandsRef.current = commands;
  titleRef.current = title;

  // A failed background IndexedDB write must show up as a save error.
  useEffect(() => {
    onLibraryWriteError((error) => {
      setSaveError(formatTechnicalError(error, "save"));
      setStatus("error");
    });
    return () => onLibraryWriteError(null);
  }, []);

  useEffect(() => {
    setSaveError(null);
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
    const loadedCommands = Array.isArray(found.commands) ? found.commands : [];
    entryRef.current = found;
    documentRef.current = parsed.document;
    commandsRef.current = loadedCommands;
    titleRef.current = found.title;
    loadedRef.current = true;
    setDocument(parsed.document);
    setHistory({ commands: loadedCommands, redo: [] });
    setTitle(found.title);
    setStatus("saved");
  }, [entryId]);

  const persist = useCallback((): boolean => {
    const current = entryRef.current;
    const doc = documentRef.current;
    if (!current || !doc) return false;

    // Read the latest values from refs, so a save fired from an effect cleanup
    // or a background event can never write stale title/commands.
    const latestCommands = commandsRef.current;
    // Rendered from the document, not captured from the canvas, so a zoomed-
    // in editor still stores a complete preview of the drawing.
    const thumb = renderThumbnail(doc, latestCommands, 640);
    const updated: LibraryEntry = {
      ...current,
      title: titleRef.current,
      commands: latestCommands,
      thumb: thumb || current.thumb,
      thumbVersion: THUMB_VERSION,
    };
    const ok = saveEntry(updated);
    entryRef.current = { ...updated };
    setSaveError(ok ? null : describeSaveFailure());
    setStatus(ok ? "saved" : "error");
    return ok;
  }, []);

  /**
   * Write immediately; used when leaving the editor or going to background.
   * Returns null when the drawing is saved, or the technical backtrace when
   * the save failed.
   */
  const flush = useCallback((): string | null => {
    if (!loadedRef.current) return null;
    const current = entryRef.current;
    const doc = documentRef.current;
    if (!current || !doc) return null;
    return persist() ? null : describeSaveFailure();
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
    saveError,
    canUndo: commands.length > 0,
    canRedo: redo.length > 0,
    commit,
    undo,
    redo: redoLast,
    rename: setTitle,
    flush,
  };
}
