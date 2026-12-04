import type { DrawingDocument, Outline, Region } from "./types";

const MIN_DIMENSION = 64;
const MAX_DIMENSION = 4096;
const MAX_REGIONS = 400;
const MAX_OUTLINES = 200;
const MAX_PATH_LENGTH = 200_000;

export type ParseResult =
  | { ok: true; document: DrawingDocument }
  | { ok: false; errors: string[] };

function attribute(element: Element, name: string): string | null {
  return element.getAttribute(name);
}

function numberOf(value: string | null): number | null {
  if (value === null || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function colorOf(value: string | null, fallback: string): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  // #rgb, #rrggbb, #rrggbbaa and simple rgb()/hsl() are enough for line art.
  return /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\))$/i.test(trimmed)
    ? trimmed
    : fallback;
}

function validPath(value: string): boolean {
  return value.trim().length > 0 && value.length <= MAX_PATH_LENGTH;
}

/**
 * Parse and validate `document.xml`. Anything the renderer could choke on is
 * reported as an error rather than partially loaded.
 */
export function parseDocumentXml(xml: string): ParseResult {
  const errors: string[] = [];

  const dom = new DOMParser().parseFromString(xml, "application/xml");
  if (dom.querySelector("parsererror")) {
    return { ok: false, errors: ["Malformed XML"] };
  }

  const root = dom.documentElement;
  // `<pdw>` is the pre-rename root; stored artwork keeps parsing.
  if (!root || (root.tagName !== "pdt" && root.tagName !== "pdw")) {
    return { ok: false, errors: ["Root element must be <pdt>"] };
  }

  const version = numberOf(attribute(root, "version"));
  if (version !== null && version !== 1) {
    errors.push(`Unsupported document version: ${version}`);
  }

  const canvas = root.querySelector("canvas");
  if (!canvas) {
    return { ok: false, errors: ["Missing <canvas>"] };
  }

  const width = numberOf(attribute(canvas, "width"));
  const height = numberOf(attribute(canvas, "height"));
  if (width === null || height === null) {
    errors.push("<canvas> needs numeric width and height");
  }

  const regions: Region[] = [];
  const seenIds = new Set<string>();

  for (const element of Array.from(root.querySelectorAll("region"))) {
    if (regions.length >= MAX_REGIONS) {
      errors.push(`Too many regions (max ${MAX_REGIONS})`);
      break;
    }
    const id = attribute(element, "id")?.trim();
    const path = attribute(element, "d");
    if (!id) {
      errors.push("Every <region> needs an id");
      continue;
    }
    if (seenIds.has(id)) {
      errors.push(`Duplicate region id: ${id}`);
      continue;
    }
    if (!path || !validPath(path)) {
      errors.push(`Region "${id}" has no usable path`);
      continue;
    }
    seenIds.add(id);
    const name = attribute(element, "name")?.trim();
    regions.push({
      id,
      ...(name ? { name } : {}),
      fillable: attribute(element, "fillable") !== "false",
      path,
    });
  }

  const outlines: Outline[] = [];
  for (const element of Array.from(root.querySelectorAll("outline"))) {
    if (outlines.length >= MAX_OUTLINES) {
      errors.push(`Too many outlines (max ${MAX_OUTLINES})`);
      break;
    }
    const path = attribute(element, "d");
    if (!path || !validPath(path)) {
      errors.push("An <outline> has no usable path");
      continue;
    }
    const widthValue = numberOf(attribute(element, "width"));
    const fillValue = attribute(element, "fill")?.trim();
    outlines.push({
      path,
      stroke: colorOf(attribute(element, "stroke"), "#1f2937"),
      width: widthValue !== null && widthValue > 0 ? widthValue : 4,
      ...(fillValue ? { fill: colorOf(fillValue, "#1f2937") } : {}),
    });
  }

  if (regions.length === 0 && outlines.length === 0) {
    errors.push("Document has no drawable content");
  }

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    document: {
      version: 1,
      width: Math.min(MAX_DIMENSION, Math.max(MIN_DIMENSION, width as number)),
      height: Math.min(MAX_DIMENSION, Math.max(MIN_DIMENSION, height as number)),
      background: colorOf(attribute(canvas, "background"), "#ffffff"),
      regions,
      outlines,
    },
  };
}
