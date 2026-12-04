import type { DrawingDocument } from "./types";

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;");
}

/** Serialize a document back to `document.xml` (used for saving artwork). */
export function documentToXml(document: DrawingDocument): string {
  const lines: string[] = ['<?xml version="1.0" encoding="UTF-8"?>'];
  lines.push(`<pdt version="${document.version}">`);
  lines.push(
    `  <canvas width="${document.width}" height="${document.height}" background="${escapeAttribute(
      document.background,
    )}" />`,
  );
  for (const region of document.regions) {
    const attrs = [
      `id="${escapeAttribute(region.id)}"`,
      `fillable="${region.fillable ? "true" : "false"}"`,
      `d="${escapeAttribute(region.path)}"`,
    ];
    if (region.name) attrs.unshift(`name="${escapeAttribute(region.name)}"`);
    lines.push(`  <region ${attrs.join(" ")} />`);
  }
  for (const outline of document.outlines) {
    lines.push(
      `  <outline d="${escapeAttribute(outline.path)}" stroke="${escapeAttribute(
        outline.stroke,
      )}" width="${outline.width}"${
        outline.fill ? ` fill="${escapeAttribute(outline.fill)}"` : ""
      } />`,
    );
  }
  lines.push("</pdt>");
  return lines.join("\n");
}
