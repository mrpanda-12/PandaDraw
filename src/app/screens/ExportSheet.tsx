import { useEffect, useState } from "react";
import type { DrawingDocument, PaintCommand } from "../../format/types";
import { useT } from "../../i18n";
import {
  downloadImage,
  exportFileName,
  exportImageSize,
  renderExportImage,
  type ExportFormat,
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
  const [format, setFormat] = useState<ExportFormat>("png");
  const [preview, setPreview] = useState("");
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    setPreview(renderExportImage(document, commands, format));
  }, [document, commands, format]);

  const size = exportImageSize(document);

  const save = () => {
    setBlocked(!downloadImage(preview, exportFileName(title, format)));
  };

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
                setBlocked(false);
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

        <p className={`muted export-hint ${blocked ? "export-blocked" : ""}`}>
          {blocked ? t("export.blocked") : t("export.hint")}
        </p>

        <div className="sheet-actions">
          <button
            type="button"
            className="btn-primary"
            disabled={!preview}
            onClick={save}
          >
            {t("export.save")}
          </button>
          <button type="button" className="btn-ghost" onClick={onClose}>
            {t("common.close")}
          </button>
        </div>
      </div>
    </div>
  );
}
