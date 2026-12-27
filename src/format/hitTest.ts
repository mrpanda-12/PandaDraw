import type { DrawingDocument, PaintCommand, Point, Region } from "./types";

/**
 * Region hit-testing. Path2D objects are cached per path so scrubbing the
 * canvas doesn't rebuild geometry on every tap.
 */
const pathCache = new Map<string, Path2D>();
let context: CanvasRenderingContext2D | null = null;

function hitContext(): CanvasRenderingContext2D | null {
  if (context) return context;
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  context = canvas.getContext("2d");
  return context;
}

export function cachedPath(data: string): Path2D {
  const cached = pathCache.get(data);
  if (cached) return cached;
  const path = new Path2D(data);
  if (pathCache.size > 500) pathCache.clear();
  pathCache.set(data, path);
  return path;
}

export function pathFor(region: Region): Path2D {
  return cachedPath(region.path);
}

/**
 * Topmost region containing the point, or null. Locked regions are returned
 * too, so the editor can explain why a tap did nothing.
 */
export function findRegionAt(
  document: DrawingDocument,
  point: Point,
): Region | null {
  const ctx = hitContext();
  if (!ctx) return null;
  for (let index = document.regions.length - 1; index >= 0; index -= 1) {
    const region = document.regions[index];
    if (ctx.isPointInPath(pathFor(region), point.x, point.y)) return region;
  }
  return null;
}

/**
 * Topmost region containing the point. If the point lands on an outline
 * stroke between regions, probe in rings around it up to `radius` and return
 * the first region found, so a tap on a line fills the shape next to it.
 */
export function findRegionNear(
  document: DrawingDocument,
  point: Point,
  radius: number,
): Region | null {
  const direct = findRegionAt(document, point);
  if (direct || radius <= 0) return direct;
  const steps = 16;
  for (let ring = 1; ring <= 3; ring += 1) {
    const distance = (radius * ring) / 3;
    for (let step = 0; step < steps; step += 1) {
      const angle = (step / steps) * Math.PI * 2;
      const region = findRegionAt(document, {
        x: point.x + Math.cos(angle) * distance,
        y: point.y + Math.sin(angle) * distance,
      });
      if (region) return region;
    }
  }
  return null;
}

/** Distance from a point to a line segment. */
function distanceToSegment(
  point: Point,
  from: Point,
  to: Point,
): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(point.x - from.x, point.y - from.y);
  const t = Math.max(
    0,
    Math.min(
      1,
      ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared,
    ),
  );
  return Math.hypot(point.x - (from.x + t * dx), point.y - (from.y + t * dy));
}

/**
 * True when the tap lands on the user's own pen/pattern strokes. The fill
 * bucket ignores that paint: it fills the region underneath instead of
 * recoloring a template line that happens to run nearby.
 */
export function findCustomStrokeAt(
  commands: PaintCommand[],
  point: Point,
  tolerance = 0,
): boolean {
  for (let index = commands.length - 1; index >= 0; index -= 1) {
    const command = commands[index];
    if (command.kind !== "stroke" && command.kind !== "patternStroke") continue;
    const reach = command.width / 2 + tolerance;
    const points = command.points;
    if (points.length === 0) continue;
    if (points.length === 1) {
      if (Math.hypot(point.x - points[0].x, point.y - points[0].y) <= reach) {
        return true;
      }
      continue;
    }
    for (let i = 1; i < points.length; i += 1) {
      if (distanceToSegment(point, points[i - 1], points[i]) <= reach) return true;
    }
  }
  return false;
}

export function findOutlineAt(
  document: DrawingDocument,
  point: Point,
  tolerance = 12,
): number | null {
  const ctx = hitContext();
  if (!ctx) return null;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let index = document.outlines.length - 1; index >= 0; index -= 1) {
    const outline = document.outlines[index];
    const path = cachedPath(outline.path);
    if (outline.fill) {
      // Traced ink is a solid shape whose holes stay open (even-odd). Only a
      // tap that lands on the ink itself recolors the line; testing the
      // contour with a touch tolerance would swallow the small holes inside
      // the ink and recolor the outline instead of filling the hole.
      if (ctx.isPointInPath(path, point.x, point.y, "evenodd")) {
        ctx.restore();
        return index;
      }
      continue;
    }
    ctx.lineWidth = outline.width + tolerance;
    if (ctx.isPointInStroke(path, point.x, point.y)) {
      ctx.restore();
      return index;
    }
  }
  ctx.restore();
  return null;
}
