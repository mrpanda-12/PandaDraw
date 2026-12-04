import type { DrawingDocument, PaintCommand } from "../format/types";
import { renderScene } from "./renderer";

/** Bump when preview rendering changes so stored previews are rebuilt. */
export const THUMB_VERSION = 1;

export type ThumbnailSize = { width: number; height: number };

export function thumbnailSize(
  doc: DrawingDocument,
  maxWidth: number,
): ThumbnailSize {
  const scale = Math.min(1, maxWidth / doc.width);
  return {
    width: Math.round(doc.width * scale),
    height: Math.round(doc.height * scale),
  };
}

/**
 * Render a document to a small JPEG data URL for the library grid. The
 * document's own background is painted, so JPEG loses nothing here.
 */
export function renderThumbnail(
  doc: DrawingDocument,
  commands: PaintCommand[],
  maxWidth = 480,
): string {
  const scale = Math.min(1, maxWidth / doc.width);
  const canvas = window.document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(doc.width * scale));
  canvas.height = Math.max(1, Math.round(doc.height * scale));

  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.scale(scale, scale);
  renderScene(ctx, doc, commands);
  return canvas.toDataURL("image/jpeg", 0.88);
}
