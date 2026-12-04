import type { DrawingDocument, PaintCommand } from "../format/types";
import { renderScene } from "./renderer";

/** Exported artwork is always PNG or JPEG, never the template format. */
export type ExportFormat = "png" | "jpeg";

/** Longest edge of an export; keeps data URLs small enough for a phone. */
const MAX_EXPORT_EDGE = 2400;
const JPEG_QUALITY = 0.92;

export type ImageSize = { width: number; height: number };

export function exportImageSize(document: DrawingDocument): ImageSize {
  const scale = Math.min(
    1,
    MAX_EXPORT_EDGE / Math.max(document.width, document.height),
  );
  return {
    width: Math.max(1, Math.round(document.width * scale)),
    height: Math.max(1, Math.round(document.height * scale)),
  };
}

/** Flattened artwork (background + paint + outlines) as a data URL. */
export function renderExportImage(
  document: DrawingDocument,
  commands: PaintCommand[],
  format: ExportFormat,
): string {
  const size = exportImageSize(document);
  const canvas = window.document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const scale = size.width / document.width;
  ctx.scale(scale, scale);
  renderScene(ctx, document, commands);

  return format === "png"
    ? canvas.toDataURL("image/png")
    : canvas.toDataURL("image/jpeg", JPEG_QUALITY);
}

export function exportFileName(title: string, format: ExportFormat): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, " ")
    .slice(0, 60)
    .trim();
  return `${cleaned || "pandadraw"}.${format === "png" ? "png" : "jpg"}`;
}

/**
 * Hand the image to the platform. Browsers honour `download`; Tauri's mobile
 * webview ignores it, which is why the export sheet also shows the image so it
 * can be saved with a long press.
 */
export function downloadImage(dataUrl: string, fileName: string): boolean {
  if (!dataUrl) return false;
  try {
    const link = window.document.createElement("a");
    link.href = dataUrl;
    link.download = fileName;
    link.rel = "noopener";
    window.document.body.append(link);
    link.click();
    link.remove();
    return true;
  } catch {
    return false;
  }
}
