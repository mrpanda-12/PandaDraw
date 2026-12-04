import type { FillPaint, PatternId, Point } from "../format/types";

export const PATTERN_IDS: PatternId[] = [
  "dots",
  "stripes",
  "checker",
  "waves",
  "grid",
  "zigzag",
  "confetti",
  "bubbles",
];

/** Tile edge in document units. Divides the pattern periods below. */
export const PATTERN_TILE_SIZE = 32;
const TILE = PATTERN_TILE_SIZE;

/**
 * Build one repeatable pattern tile. `colors[0]` is the ink, `[1]` the base.
 *
 * Geometry is chosen to divide the tile evenly (dots on the lattice, stripes on
 * a 16/32 offset, waves with a 32 period), so repeats have no visible seam.
 */
function buildTile(
  pattern: PatternId,
  colors: [string, string],
): HTMLCanvasElement {
  const tile = document.createElement("canvas");
  tile.width = TILE;
  tile.height = TILE;
  const ctx = tile.getContext("2d");
  if (!ctx) return tile;

  ctx.fillStyle = colors[1];
  ctx.fillRect(0, 0, TILE, TILE);
  ctx.fillStyle = colors[0];
  ctx.strokeStyle = colors[0];
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (pattern) {
    case "dots": {
      // Lattice dots plus the four corner quarters, so the repeat is continuous.
      ctx.beginPath();
      for (const [x, y] of [
        [0, 0],
        [TILE, 0],
        [0, TILE],
        [TILE, TILE],
        [TILE / 2, TILE / 2],
      ]) {
        ctx.moveTo(x + 6, y);
        ctx.arc(x, y, 6, 0, Math.PI * 2);
      }
      ctx.fill();
      break;
    }
    case "stripes": {
      ctx.lineWidth = 9;
      ctx.beginPath();
      for (let offset = -TILE; offset <= TILE * 2; offset += 16) {
        ctx.moveTo(offset, -TILE);
        ctx.lineTo(offset + TILE * 2, TILE);
      }
      ctx.stroke();
      break;
    }
    case "checker": {
      const half = TILE / 2;
      ctx.fillRect(0, 0, half, half);
      ctx.fillRect(half, half, half, half);
      break;
    }
    case "waves": {
      ctx.lineWidth = 4;
      for (const baseY of [TILE * 0.3, TILE * 0.8]) {
        ctx.beginPath();
        ctx.moveTo(-TILE, baseY);
        for (let x = -TILE; x < TILE * 2; x += TILE) {
          ctx.quadraticCurveTo(x + TILE * 0.25, baseY - 9, x + TILE * 0.5, baseY);
          ctx.quadraticCurveTo(x + TILE * 0.75, baseY + 9, x + TILE, baseY);
        }
        ctx.stroke();
      }
      break;
    }
    case "grid": {
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (const line of [0, TILE / 2, TILE]) {
        ctx.moveTo(line, 0);
        ctx.lineTo(line, TILE);
        ctx.moveTo(0, line);
        ctx.lineTo(TILE, line);
      }
      ctx.stroke();
      break;
    }
    case "zigzag": {
      ctx.lineWidth = 5;
      for (const baseY of [TILE * 0.32, TILE * 0.82]) {
        ctx.beginPath();
        ctx.moveTo(-TILE, baseY);
        for (let x = -TILE; x < TILE * 2; x += 16) {
          ctx.lineTo(x + 8, baseY - 8);
          ctx.lineTo(x + 16, baseY);
        }
        ctx.stroke();
      }
      break;
    }
    case "confetti": {
      ctx.lineWidth = 5;
      for (const [x, y, angle, length] of [
        [7, 8, 0.5, 9],
        [19, 5, -0.4, 8],
        [28, 15, 0.2, 9],
        [9, 21, -0.7, 8],
        [22, 24, 0.9, 8],
        [14, 30, 0.3, 6],
      ] as Array<[number, number, number, number]>) {
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(angle) * length * 0.5, y - Math.sin(angle) * length * 0.5);
        ctx.lineTo(x + Math.cos(angle) * length * 0.5, y + Math.sin(angle) * length * 0.5);
        ctx.stroke();
      }
      break;
    }
    case "bubbles": {
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(10, 11, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(24, 24, 7, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }
  return tile;
}

const tileCache = new Map<string, HTMLCanvasElement>();

function tileFor(
  pattern: PatternId,
  colors: [string, string],
): HTMLCanvasElement {
  const key = `${pattern}|${colors[0]}|${colors[1]}`;
  const cached = tileCache.get(key);
  if (cached) return cached;
  const tile = buildTile(pattern, colors);
  if (tileCache.size > 60) tileCache.clear();
  tileCache.set(key, tile);
  return tile;
}

const urlCache = new Map<string, string>();

/**
 * The exact tile the canvas uses, as a data URL. UI swatches render this
 * instead of approximating the pattern in CSS, so a swatch can never promise a
 * pattern the brush doesn't paint.
 */
export function patternTileUrl(
  pattern: PatternId,
  colors: [string, string],
): string {
  const key = `${pattern}|${colors[0]}|${colors[1]}`;
  const cached = urlCache.get(key);
  if (cached) return cached;
  const url = tileFor(pattern, colors).toDataURL("image/png");
  if (urlCache.size > 60) urlCache.clear();
  urlCache.set(key, url);
  return url;
}

/** Pattern as a fill/stroke style for the given context. */
export function paintStyle(
  ctx: CanvasRenderingContext2D,
  paint: FillPaint,
): string | CanvasPattern {
  if (paint.kind === "solid") return paint.color;
  const tile = tileFor(paint.pattern, paint.colors);
  return ctx.createPattern(tile, "repeat") ?? paint.colors[1];
}

export function strokeStyle(
  ctx: CanvasRenderingContext2D,
  style: { color: string } | { pattern: PatternId; colors: [string, string] },
): string | CanvasPattern {
  if ("color" in style) return style.color;
  return paintStyle(ctx, {
    kind: "pattern",
    pattern: style.pattern,
    colors: style.colors,
  });
}

/**
 * Trace a freehand line as a smooth curve through the sampled points.
 * Straight `lineTo` segments make fast circles look like polygons, so each
 * sample becomes a control point and the path runs through midpoints.
 */
export function tracePolyline(
  ctx: CanvasRenderingContext2D,
  points: Point[],
): void {
  if (points.length === 0) return;
  ctx.beginPath();
  if (points.length === 1) {
    ctx.arc(points[0].x, points[0].y, 0.5, 0, Math.PI * 2);
    return;
  }
  ctx.moveTo(points[0].x, points[0].y);
  if (points.length === 2) {
    ctx.lineTo(points[1].x, points[1].y);
    return;
  }
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index];
    const next = points[index + 1];
    ctx.quadraticCurveTo(
      point.x,
      point.y,
      (point.x + next.x) / 2,
      (point.y + next.y) / 2,
    );
  }
  const last = points[points.length - 1];
  ctx.lineTo(last.x, last.y);
}
