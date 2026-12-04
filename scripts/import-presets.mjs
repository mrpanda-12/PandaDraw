#!/usr/bin/env node
/**
 * Downloads the generated line art, traces it with scripts/trace-template.py and
 * writes templates/sources/<id>/{document.xml,meta.json}.
 *
 * Image URLs live in scripts/presets/images.json (id → URL). Run
 * `npm run presets` afterwards (or use `npm run presets:all`) to build the
 * catalog.
 */
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PRESETS } from "./presets/presets.data.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const sourcesDir = join(projectRoot, "templates", "sources");
const imageDir = "/tmp/pd-preset-images";
mkdirSync(imageDir, { recursive: true });

const images = JSON.parse(
  readFileSync(join(projectRoot, "scripts/presets/images.json"), "utf8"),
);

const escapeXml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

async function download(url, path) {
  if (existsSync(path)) return path;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  return path;
}

let made = 0;
const failures = [];

for (const [id, title, category, tags, scene] of PRESETS) {
  const url = images[id];
  if (!url) {
    failures.push(`${id}: no image URL`);
    continue;
  }
  const imagePath = join(imageDir, `${id}.jpg`);
  const tracePath = join(imageDir, `${id}.json`);

  try {
    await download(url, imagePath);
    execFileSync("python3", [
      join(projectRoot, "scripts/trace-template.py"),
      imagePath,
      tracePath,
      "1.2",
    ]);
    const trace = JSON.parse(readFileSync(tracePath, "utf8"));

    if (trace.regions.length > 380) {
      throw new Error(`${trace.regions.length} regions (max 380)`);
    }

    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<pdt version="1">',
      '  <canvas width="1200" height="800" background="#ffffff" />',
    ];
    for (const region of trace.regions) {
      lines.push(
        `  <region id="${escapeXml(region.id)}" fillable="true" d="${escapeXml(
          region.path,
        )}" />`,
      );
    }
    for (const outline of trace.outlines) {
      lines.push(
        `  <outline d="${escapeXml(
          outline.path,
        )}" stroke="#1f2937" width="12" fill="#1f2937" />`,
      );
    }
    lines.push("</pdt>", "");

    const directory = join(sourcesDir, id);
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "document.xml"), lines.join("\n"));

    const createdAt = new Date(
      Date.parse("2026-12-04T12:00:00Z") - made * 6 * 60 * 60 * 1000,
    ).toISOString();
    writeFileSync(
      join(directory, "meta.json"),
      `${JSON.stringify(
        { id, title, category, tags, createdAt },
        null,
        2,
      )}\n`,
    );
    made += 1;
    console.log(
      `✔ ${id.padEnd(22)} regions=${String(trace.regions.length).padStart(3)} outlines=${trace.outlines.length}`,
    );
  } catch (error) {
    failures.push(`${id}: ${error.message}`);
  }
}

console.log(`\n${made}/${PRESETS.length} preset(s) imported`);
if (failures.length) {
  for (const failure of failures) console.error(`✖ ${failure}`);
  process.exitCode = 1;
}
