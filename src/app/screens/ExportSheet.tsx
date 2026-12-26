import { useEffect, useState } from "react";
import type { DrawingDocument, PaintCommand } from "../../format/types";
import { useT } from "../../i18n";
import { useSettings } from "../../storage/settings";
import {
  exportFileName,
  exportImageSize,
  renderExportImage,
  saveImage,
  type ExportFormat,
  type SaveResult,
} from "../../render/export";

type Props = {
  document: DrawingDocument;
  commands: PaintCommand[];
  title: string;
  onClose: () => void;
};

const FORMATS: Array<{ value: ExportFormat; label: string }> = [
  { value: "png", label: "PNG" },
  { value: "jpeg", label: "JPEG" },
];

export function ExportSheet({ document, commands, title, onClose }: Props) {
  const t = useT();
  const settings = useSettings();
  const [format, setFormat] = useState<ExportFormat>("png");
  const [preview, setPreview] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<SaveResult | null>(null);

  useEffect(() => {
    setPreview(renderExportImage(document, commands, format));
  }, [document, commands, format]);

  const size = exportImageSize(document);

  const save = async () => {
    if (!preview || saving) return;
    setSaving(true);
    setSaveState(null);
    setSaveState(await saveImage(preview, exportFileName(title, format)));
    setSaving(false);
  };

  const technicalError =
    settings.technicalErrors && saveState && saveState.status === "failed"
      ? (saveState.error ?? null)
      : null;

  const statusText =
    saveState === null
      ? t("export.hint")
      : saveState.status === "failed"
        ? (technicalError ?? t("export.failed"))
        : saveState.path
          ? t("export.savedTo", { path: saveState.path })
          : saveState.destination === "gallery"
            ? t("export.savedGallery")
            : t("export.saved");

  return (
    <div className="overlay" role="dialog" aria-modal="true">
      <button
        type="button"
        className="overlay-backdrop"
        aria-label={t("common.close")}
        onClick={onClose}
      />
      <div className="sheet export-sheet">
        <div className="export-heading">
          <h2>{t("export.title")}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label={t("common.close")}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div
          className="format-row"
          role="radiogroup"
          aria-label={t("export.format")}
        >
          {FORMATS.map(({ value, label }) => (
            <button
              type="button"
              key={value}
              role="radio"
              aria-checked={format === value}
              className={`chip ${format === value ? "chip-active" : ""}`}
              onClick={() => {
                setFormat(value);
                setSaveState(null);
              }}
            >
              {label}
            </button>
          ))}
          <span className="muted export-size">
            {size.width} × {size.height}
          </span>
        </div>

        <div className="export-preview">
          {preview ? (
            <img src={preview} alt={t("export.title")} />
          ) : (
            <div className="card-placeholder">…</div>
          )}
        </div>

        <p
          className={`muted export-hint ${
            saveState === null
              ? ""
              : saveState.status === "failed"
                ? `export-blocked${technicalError ? " export-technical" : ""}`
                : "export-saved"
          }`}
          role="status"
        >
          {statusText}
        </p>

        <div className="sheet-actions">
          <button
            type="button"
            className="btn-primary"
            disabled={!preview || saving}
            onClick={() => void save()}
          >
            {saving ? t("common.saving") : t("export.save")}
          </button>
          <button type="button" className="btn-ghost" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
