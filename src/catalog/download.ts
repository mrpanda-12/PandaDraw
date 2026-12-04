import { unzipSync } from "fflate";
import { CATALOG, rawUrl } from "../config";
import { parseDocumentXml } from "../format/parse";
import type { DrawingDocument } from "../format/types";
import { fetchWithTimeout } from "./http";
import { getOffline, putOffline } from "./offline";
import type { CatalogTemplate } from "./types";

const MAX_ARCHIVE_BYTES = 8 * 1024 * 1024;
const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];

function withoutLeadingTemplates(path: string): string {
  return path.replace(/^\.?\//, "").replace(/^templates\//, "");
}

export function templateUrl(template: CatalogTemplate): string {
  return rawUrl(`${CATALOG.templatesRoot}/${withoutLeadingTemplates(template.file)}`);
}

export function thumbUrl(template: CatalogTemplate): string | null {
  if (!template.thumb) return null;
  if (/^https?:\/\//i.test(template.thumb)) return template.thumb;
  return rawUrl(
    `${CATALOG.templatesRoot}/${withoutLeadingTemplates(template.thumb)}`,
  );
}

function ispdtPath(file: string): boolean {
  return /\.pdt$/i.test(file.trim());
}

/**
 * Download a .pdt and return its validated `document.xml`.
 * Checks in order: path suffix, size, zip magic, entry path safety, document
 * parsing. A failure throws instead of returning half-valid data.
 */
export async function fetchTemplateDocument(
  template: CatalogTemplate,
): Promise<string> {
  if (template.documentXml) return template.documentXml;
  if (!ispdtPath(template.file)) {
    throw new Error(`Not a .pdt template: ${template.file}`);
  }

  const response = await fetchWithTimeout(templateUrl(template), 15_000);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > MAX_ARCHIVE_BYTES) throw new Error("Template is too large");
  if (!ZIP_MAGIC.every((byte, index) => bytes[index] === byte)) {
    throw new Error("Template is not a PDT archive");
  }

  const files = unzipSync(bytes, {
    filter: (file) =>
      file.name.endsWith("document.xml") && file.size <= MAX_DOCUMENT_BYTES,
  });

  const name = Object.keys(files).find((key) =>
    key === "document.xml" || key.endsWith("/document.xml"),
  );
  if (!name) throw new Error("Template has no document.xml");
  if (name.split("/").some((part) => part === "..")) {
    throw new Error("Template contains an unsafe path");
  }

  const xml = new TextDecoder().decode(files[name]);
  const parsed = parseDocumentXml(xml);
  if (!parsed.ok) {
    throw new Error(parsed.errors[0] ?? "Template document is invalid");
  }
  return xml;
}

/** Offline copy first, then network; every load is validated. */
export async function loadTemplateDocument(
  template: CatalogTemplate,
): Promise<DrawingDocument> {
  const cached = getOffline(template.id);
  const xml = cached
    ? cached.documentXml
    : await fetchTemplateDocument(template);

  const parsed = parseDocumentXml(xml);
  if (!parsed.ok) {
    throw new Error(parsed.errors[0] ?? "Template document is invalid");
  }
  if (!cached) putOffline(template, xml);
  return parsed.document;
}
