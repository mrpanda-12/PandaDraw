#!/usr/bin/env node
/**
 * Builds the template catalog the app downloads.
 *
 *   templates/sources/<id>/{meta.json,document.xml}
 *        → templates/<category>/<id>.pdt          (zip: document.xml)
 *        → templates/thumbs/<id>.svg              (line-art preview for cards)
 *        → templates/catalog.json                 (manifest, newest first)
 *
 * Run with `npm run catalog`. The script fails without writing anything when
 * one source is invalid, so the catalog can never reference a broken template.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { strToU8, zipSync } from "fflate";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const templatesDir = join(projectRoot, "templates");
const sourcesDir = join(templatesDir, "sources");
const thumbsDir = join(templatesDir, "thumbs");

const MIN_DIMENSION = 64;
const MAX_DIMENSION = 4096;
const MAX_REGIONS = 400;
const MAX_OUTLINES = 200;
const PREVIEW_WIDTH = 480;

const problems = [];

/* ---------- tiny XML reader (sources are machine-written, so regex is fine) */

function decodeEntities(value) {
  return value.replace(/&(amp|quot|lt|gt|#\d+);/g, (whole, entity) => {
    if (entity === "amp") return "&";
    if (entity === "quot") return '"';
    if (entity === "lt") return "<";
    if (entity === "gt") return ">";
    return String.fromCharCode(Number(entity.slice(1)));
  });
}

function escapeXml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function readAttributes(source) {
  const attributes = {};
  for (const match of source.matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)"/g)) {
    attributes[match[1]] = decodeEntities(match[2]);
  }
  return attributes;
}

function readTags(xml, name) {
  const tags = [];
  const pattern = new RegExp(`<${name}\\b([^>]*)>`, "g");
  for (const match of xml.matchAll(pattern)) {
    tags.push(readAttributes(match[1]));
  }
  return tags;
}

function toPosix(path) {
  return path.split(sep).join("/");
}

/* ---------- validation */

function validateDocument(xml, label) {
  const issues = [];
  if (!/^\s*(<\?xml[^>]*\?>\s*)?<pdt\b/.test(xml)) {
    issues.push(`${label}: root element must be <pdt>`);
    return issues;
  }

  const canvas = readTags(xml, "canvas")[0];
  if (!canvas) {
    issues.push(`${label}: missing <canvas>`);
  } else {
    for (const side of ["width", "height"]) {
      const value = Number(canvas[side]);
      if (
        !Number.isFinite(value) ||
        value < MIN_DIMENSION ||
        value > MAX_DIMENSION
      ) {
        issues.push(
          `${label}: canvas ${side} must be ${MIN_DIMENSION}-${MAX_DIMENSION}`,
        );
      }
    }
  }

  const regions = readTags(xml, "region");
  if (regions.length > MAX_REGIONS) {
    issues.push(`${label}: too many regions (max ${MAX_REGIONS})`);
  }
  const ids = new Set();
  for (const region of regions) {
    const id = (region.id ?? "").trim();
    if (!id) issues.push(`${label}: a <region> has no id`);
    else if (ids.has(id)) issues.push(`${label}: duplicate region id "${id}"`);
    else ids.add(id);
    if (!(region.d ?? "").trim()) {
      issues.push(`${label}: region "${id || "?"}" has no path`);
    }
  }

  const outlines = readTags(xml, "outline");
  if (outlines.length > MAX_OUTLINES) {
    issues.push(`${label}: too many outlines (max ${MAX_OUTLINES})`);
  }
  for (const outline of outlines) {
    if (!(outline.d ?? "").trim()) {
      issues.push(`${label}: an <outline> has no path`);
    }
  }

  if (regions.length === 0 && outlines.length === 0) {
    issues.push(`${label}: document has no drawable content`);
  }
  return issues;
}

function validateMeta(meta, folder) {
  const issues = [];
  const id = typeof meta.id === "string" ? meta.id.trim() : "";
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) {
    issues.push(`templates/sources/${folder}/meta.json: id must be kebab-case`);
  } else if (id !== folder) {
    issues.push(
      `templates/sources/${folder}/meta.json: id "${id}" must match the folder name`,
    );
  }
  if (typeof meta.title !== "string" || !meta.title.trim()) {
    issues.push(`templates/sources/${folder}/meta.json: title is required`);
  }
  if (Number.isNaN(Date.parse(meta.createdAt))) {
    issues.push(
      `templates/sources/${folder}/meta.json: createdAt must be an ISO date`,
    );
  }
  if (meta.updatedAt !== undefined && Number.isNaN(Date.parse(meta.updatedAt))) {
    issues.push(
      `templates/sources/${folder}/meta.json: updatedAt must be an ISO date`,
    );
  }
  if (meta.category !== undefined && !/^[a-z0-9-]+$/.test(meta.category)) {
    issues.push(
      `templates/sources/${folder}/meta.json: category must be kebab-case`,
    );
  }
  if (meta.tags !== undefined && !Array.isArray(meta.tags)) {
    issues.push(`templates/sources/${folder}/meta.json: tags must be an array`);
  }
  return issues;
}

/* ---------- previews */

function buildPreview(xml) {
  const canvas = readTags(xml, "canvas")[0] ?? {};
  const width = Number(canvas.width) || 1200;
  const height = Number(canvas.height) || 800;
  const background = canvas.background ?? "#ffffff";

  const paths = readTags(xml, "outline")
    .filter((outline) => (outline.d ?? "").trim())
    .map((outline) => {
      if ((outline.fill ?? "").trim()) {
        return `<path d="${escapeXml(outline.d)}" fill="${escapeXml(
          outline.fill,
        )}" fill-rule="evenodd"/>`;
      }
      const strokeWidth =
        Number(outline.width) > 0 ? Number(outline.width) : 4;
      const stroke = outline.stroke ?? "#1f2937";
      return `<path d="${escapeXml(outline.d)}" fill="none" stroke="${escapeXml(
        stroke,
      )}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round"/>`;
    });

  const previewHeight = Math.round(PREVIEW_WIDTH * (height / width));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PREVIEW_WIDTH}" height="${previewHeight}" viewBox="0 0 ${width} ${height}" role="img">
<rect width="100%" height="100%" fill="${escapeXml(background)}"/>
${paths.join("\n")}
</svg>
`;
}

/* ---------- build */

if (!existsSync(sourcesDir)) {
  console.error("✖ templates/sources/ is missing");
  process.exit(1);
}

const folders = readdirSync(sourcesDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

const plans = [];

for (const folder of folders) {
  const metaPath = join(sourcesDir, folder, "meta.json");
  const documentPath = join(sourcesDir, folder, "document.xml");

  if (!existsSync(metaPath) || !existsSync(documentPath)) {
    problems.push(
      `templates/sources/${folder}: needs meta.json and document.xml`,
    );
    continue;
  }

  let meta;
  try {
    meta = JSON.parse(readFileSync(metaPath, "utf8"));
  } catch (error) {
    problems.push(
      `templates/sources/${folder}/meta.json: ${error.message}`,
    );
    continue;
  }

  problems.push(...validateMeta(meta, folder));

  const xml = readFileSync(documentPath, "utf8").trim();
  problems.push(
    ...validateDocument(xml, `templates/sources/${folder}/document.xml`),
  );

  const id = folder;
  const category = meta.category ?? "misc";
  plans.push({ id, category, meta, xml });
}

if (problems.length > 0) {
  for (const problem of problems) console.error(`✖ ${problem}`);
  console.error(
    `\n${problems.length} problem(s) — the catalog was not written.`,
  );
  process.exit(1);
}

const written = new Set();
const templates = [];

for (const { id, category, meta, xml } of plans) {
  const archive = zipSync({ "document.xml": strToU8(xml) }, { level: 9 });
  const archivePath = join(templatesDir, category, `${id}.pdt`);
  mkdirSync(dirname(archivePath), { recursive: true });
  writeFileSync(archivePath, archive);
  written.add(resolve(archivePath));

  const thumbPath = join(thumbsDir, `${id}.svg`);
  mkdirSync(thumbsDir, { recursive: true });
  writeFileSync(thumbPath, buildPreview(xml));
  written.add(resolve(thumbPath));

  templates.push({
    id,
    title: meta.title.trim(),
    ...(meta.titleDe ? { titleDe: meta.titleDe } : {}),
    file: `templates/${category}/${id}.pdt`,
    thumb: `templates/thumbs/${id}.svg`,
    tags: (meta.tags ?? []).filter((tag) => typeof tag === "string"),
    createdAt: new Date(meta.createdAt).toISOString(),
    ...(meta.updatedAt
      ? { updatedAt: new Date(meta.updatedAt).toISOString() }
      : {}),
    sizeBytes: archive.length,
  });
}

templates.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

const manifest = {
  schema: 1,
  generatedAt: new Date().toISOString(),
  templates,
};
writeFileSync(
  join(templatesDir, "catalog.json"),
  `${JSON.stringify(manifest, null, 2)}\n`,
);

/* Remove generated files whose source was deleted, so the repo never serves
   templates the manifest no longer lists. */
function walk(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (full === sourcesDir) continue;
      files.push(...walk(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

let removed = 0;
for (const file of walk(templatesDir)) {
  const isGenerated =
    file.endsWith(".pdt") ||
    (dirname(file) === thumbsDir && file.endsWith(".svg"));
  if (isGenerated && !written.has(resolve(file))) {
    rmSync(file);
    removed += 1;
  }
}

console.log(
  `✔ ${templates.length} template(s) → templates/catalog.json` +
    (removed ? ` (${removed} stale file(s) removed)` : ""),
);
for (const template of templates) {
  console.log(`  • ${template.id.padEnd(16)} ${template.file}`);
}
