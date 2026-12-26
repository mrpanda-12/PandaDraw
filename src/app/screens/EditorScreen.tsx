import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { navigate } from "../router";
import { useT } from "../../i18n";
import { PaintCanvas, type Brush, type Tool } from "../../editor/PaintCanvas";
import { useArtwork } from "../../editor/useArtwork";
import type { PatternId } from "../../format/types";
import { PATTERN_IDS } from "../../render/paint";
import { lineColorOf } from "../../render/renderer";
import { useSettings } from "../../storage/settings";
import { TechError } from "../../ui/TechError";
import { Toast } from "../../ui/Toast";
import { patternCss } from "../../ui/patternCss";
import {
  DropperIcon,
  EraserIcon,
  ExportIcon,
  FillIcon,
  PenIcon,
  RedoIcon,
  UndoIcon,
} from "../../ui/icons";
import { ExportSheet } from "./ExportSheet";

const PALETTE = [
  "#1f2937",
  "#e4572e",
  "#f2a51a",
  "#f7d154",
  "#7cb342",
  "#2e9e8f",
  "#3d7dd8",
  "#5a4fd1",
  "#b4479a",
  "#8b5e3c",
  "#f4a7b9",
  "#ffffff",
];

const BASE_COLORS = ["#ffffff", "#fdf6e3", "#e8f1ff", "#ffe9e3", "#eaf7ea"];
const LINE_COLORS = [
  "#1f2937",
  "#7c3f2b",
  "#1d4ed8",
  "#b91c1c",
  "#15803d",
  "#ffffff",
];
const MAX_SIZE = 64;

/** `#abc` / `abc` / `#aabbcc` → `#aabbcc`, or null while the input is invalid. */
function normalizeHex(value: string): string | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  const hex = match[1].toLowerCase();
  const full =
    hex.length === 3
      ? hex
          .split("")
          .map((char) => char + char)
          .join("")
      : hex;
  return `#${full}`;
}

export function EditorScreen({ id }: { id: string }) {
  const t = useT();
  const settings = useSettings();
  const artwork = useArtwork(id);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(PALETTE[1]);
  const [hexDraft, setHexDraft] = useState(PALETTE[1]);
  const [pattern, setPattern] = useState<PatternId | null>(null);
  const [baseColor, setBaseColor] = useState(BASE_COLORS[0]);
  const [size, setSize] = useState(14);
  const [toast, setToast] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const flushRef = useRef(artwork.flush);
  flushRef.current = artwork.flush;

  const childMode = settings.childMode;

  // Save pending paint if the editor unmounts (back gesture) or the app is
  // sent to the background before the autosave timer fires.
  useEffect(() => () => {
    flushRef.current();
  }, []);

  useEffect(() => {
    const flush = () => {
      flushRef.current();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Keep the typed hex in sync when a swatch, the picker or a pattern changes it.
  useEffect(() => setHexDraft(color), [color]);

  const brush: Brush = pattern
    ? { kind: "pattern", pattern, colors: [color, baseColor] }
    : { kind: "solid", color };

  const lineColor = lineColorOf(artwork.commands) ?? LINE_COLORS[0];

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA)$/.test(target.tagName)) return;
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() !== "z") return;
      event.preventDefault();
      if (event.shiftKey) artwork.redo();
      else artwork.undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [artwork.undo, artwork.redo]);

  // The backtrace panel can be closed; a new error opens it again.
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  useEffect(() => setDismissedError(null), [artwork.saveError]);

  if (!artwork.document) {
    return (
      <div className="editor-message">
        <h1>
          {artwork.status === "missing"
            ? t("library.empty.title")
            : t("common.loading")}
        </h1>
        <button
          type="button"
          className="btn-primary"
          onClick={() => navigate({ name: "library" })}
        >
          {t("common.back")}
        </button>
      </div>
    );
  }

  const leave = () => {
    const saveFailure = artwork.flush();
    if (saveFailure) {
      const message = settings.technicalErrors
        ? saveFailure
        : t("editor.leaveUnsaved");
      if (!window.confirm(message)) return;
    }
    navigate({ name: "library" });
  };

  const technical = settings.technicalErrors;
  const techError =
    technical &&
    artwork.status === "error" &&
    artwork.saveError &&
    artwork.saveError !== dismissedError
      ? (artwork.saveError ?? null)
      : null;

  const tools: Array<[Tool, ComponentType<{ size?: number }>, string]> = [
    ["pen", PenIcon, t("editor.pen")],
    ["eraser", EraserIcon, t("editor.eraser")],
    ["fill", FillIcon, t("editor.fill")],
    ["pick", DropperIcon, t("editor.picker")],
  ];

  return (
    <div className={`editor ${childMode ? "child-mode" : ""}`}>
      <header className="editor-bar">
        <button
          type="button"
          className="icon-button"
          aria-label={t("common.back")}
          onClick={leave}
        >
          ←
        </button>
        <input
          className="title-input"
          value={artwork.title}
          placeholder={t("editor.untitled")}
          aria-label={t("editor.untitled")}
          onChange={(event) => artwork.rename(event.currentTarget.value)}
        />
        <span
          className={`save-status save-${artwork.status}`}
          title={
            technical && artwork.status === "error"
              ? (artwork.saveError ?? undefined)
              : undefined
          }
        >
          {artwork.status === "saving"
            ? t("common.saving")
            : artwork.status === "error"
              ? technical && artwork.saveError
                ? artwork.saveError.split("\n")[0]
                : t("common.saveFailed")
              : t("common.saved")}
        </span>
        <div className="editor-actions">
          <button
            type="button"
            className="icon-button"
            aria-label={t("editor.export")}
            title={t("editor.export")}
            onClick={() => setExporting(true)}
          >
            <ExportIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("common.undo")}
            title={t("common.undo")}
            disabled={!artwork.canUndo}
            onClick={artwork.undo}
          >
            <UndoIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={t("common.redo")}
            title={t("common.redo")}
            disabled={!artwork.canRedo}
            onClick={artwork.redo}
          >
            <RedoIcon />
          </button>
        </div>
      </header>

      <div className="editor-body">
        <div className="canvas-stage">
          <PaintCanvas
            document={artwork.document}
            commands={artwork.commands}
            tool={tool}
            brush={brush}
            size={size}
            onCommit={artwork.commit}
            onLockedRegion={() => setToast(t("editor.lockedRegion"))}
            onPickColor={(picked) => {
              setColor(picked);
              setPattern(null);
              setTool("pen");
            }}
          />
        </div>

        <aside className="tool-rail">
          <div
            className="tool-group"
            role="radiogroup"
            aria-label={t("editor.topBarHint")}
          >
            {tools.map(([value, Icon, label]) => (
              <button
                type="button"
                key={value}
                role="radio"
                aria-checked={tool === value}
                aria-label={label}
                title={label}
                className={`tool-button ${tool === value ? "tool-active" : ""}`}
                onClick={() => setTool(value)}
              >
                <Icon size={childMode ? 24 : 19} />
                <span className="tool-label">{label}</span>
              </button>
            ))}
          </div>

          {tool !== "eraser" && (
            <section className="rail-section">
              <h3>{t("editor.color")}</h3>
              <div className="swatches">
                {PALETTE.map((swatch) => (
                  <button
                    type="button"
                    key={swatch}
                    className={`swatch ${
                      brush.kind === "solid" && brush.color === swatch
                        ? "swatch-active"
                        : ""
                    }`}
                    style={{ backgroundColor: swatch }}
                    aria-label={swatch}
                    onClick={() => {
                      setColor(swatch);
                      setPattern(null);
                    }}
                  />
                ))}
              </div>

              <div className="color-picker">
                <input
                  type="color"
                  value={color}
                  aria-label={t("editor.customColor")}
                  title={t("editor.customColor")}
                  onChange={(event) => {
                    setColor(event.currentTarget.value);
                    setPattern(null);
                  }}
                />
                {!childMode && (
                  <input
                    type="text"
                    className="hex-input"
                    value={hexDraft}
                    spellCheck={false}
                    autoComplete="off"
                    aria-label={t("editor.colorHex")}
                    placeholder="#000000"
                    onChange={(event) => {
                      const next = event.currentTarget.value;
                      setHexDraft(next);
                      const parsed = normalizeHex(next);
                      if (parsed) {
                        setColor(parsed);
                        setPattern(null);
                      }
                    }}
                    onBlur={() => setHexDraft(color)}
                  />
                )}
              </div>
            </section>
          )}

          {!childMode && (tool === "pen" || tool === "fill") && (
            <section className="rail-section">
              <h3>{t("editor.patterns")}</h3>
              <div className="pattern-grid">
                <button
                  type="button"
                  className={`pattern-chip ${
                    pattern === null ? "pattern-active" : ""
                  }`}
                  style={{ backgroundColor: color }}
                  aria-label={t("editor.patternNone")}
                  title={t("editor.patternNone")}
                  onClick={() => setPattern(null)}
                />
                {PATTERN_IDS.map((id) => (
                  <button
                    type="button"
                    key={id}
                    className={`pattern-chip ${
                      pattern === id ? "pattern-active" : ""
                    }`}
                    style={patternCss(id, color, baseColor)}
                    aria-label={id}
                    title={id}
                    onClick={() => setPattern(id)}
                  />
                ))}
              </div>
              {pattern && (
                <div className="base-colors">
                  {BASE_COLORS.map((swatch) => (
                    <button
                      type="button"
                      key={swatch}
                      className={`swatch swatch-small ${
                        baseColor === swatch ? "swatch-active" : ""
                      }`}
                      style={{ backgroundColor: swatch }}
                      aria-label={swatch}
                      onClick={() => setBaseColor(swatch)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {!childMode && (
            <section className="rail-section">
              <h3>{t("editor.lineColor")}</h3>
              <div className="swatches swatches-line">
                {LINE_COLORS.map((swatch) => (
                  <button
                    type="button"
                    key={swatch}
                    className={`swatch ${
                      lineColor === swatch ? "swatch-active" : ""
                    }`}
                    style={{ backgroundColor: swatch }}
                    aria-label={swatch}
                    onClick={() =>
                      artwork.commit({ kind: "lineColor", color: swatch })
                    }
                  />
                ))}
              </div>
            </section>
          )}

          {!childMode && (
            <section className="rail-section">
              <h3>{t("editor.size")}</h3>
              <input
                type="range"
                min={2}
                max={MAX_SIZE}
                step={1}
                value={size}
                aria-label={t("editor.size")}
                onChange={(event) => setSize(Number(event.currentTarget.value))}
              />
              <span className="muted rail-value">{size} px</span>
            </section>
          )}
        </aside>
      </div>

      {exporting && (
        <ExportSheet
          document={artwork.document}
          commands={artwork.commands}
          title={artwork.title}
          onClose={() => setExporting(false)}
        />
      )}

      {techError && (
        <TechError
          message={techError}
          onClose={() => setDismissedError(techError)}
        />
      )}

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}
