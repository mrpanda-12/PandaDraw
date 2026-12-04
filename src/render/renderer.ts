import { cachedPath } from "../format/hitTest";
import type { DrawingDocument, PaintCommand, PatternId } from "../format/types";
import { paintStyle, tracePolyline } from "./paint";

/**
 * Rendering order, bottom to top:
 *   background → region fills → pen/eraser strokes → outlines.
 *
 * Fills are ordered by the template's region list, so a large background fill
 * can never repaint over smaller shapes, and strokes always stay above fills.
 * Outlines are line art and are never erased; the line-color tool recolors them.
 */

export type StrokeCommand = Extract<
  PaintCommand,
  { kind: "stroke" | "patternStroke" | "erase" }
>;

type FillPaint = Extract<PaintCommand, { kind: "fill" }>["paint"];

export function renderBackground(
  ctx: CanvasRenderingContext2D,
  document: DrawingDocument,
): void {
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = document.background;
  ctx.fillRect(0, 0, document.width, document.height);
  ctx.restore();
}

export function renderOutlines(
  ctx: CanvasRenderingContext2D,
  document: DrawingDocument,
  colors?: Map<number, string> | null,
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  document.outlines.forEach((outline, index) => {
    if (outline.fill) {
      // Traced line art: the ink itself is a solid shape, holes included.
      ctx.fillStyle = colors?.get(index) ?? outline.fill;
      ctx.fill(cachedPath(outline.path), "evenodd");
      return;
    }
    ctx.strokeStyle = colors?.get(index) ?? outline.stroke;
    ctx.lineWidth = outline.width;
    ctx.stroke(cachedPath(outline.path));
  });
  ctx.restore();
}

export function fillRegion(
  ctx: CanvasRenderingContext2D,
  document: DrawingDocument,
  regionId: string,
  paint: FillPaint,
): boolean {
  const region = document.regions.find((item) => item.id === regionId);
  if (!region) return false;
  const path = cachedPath(region.path);
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = paintStyle(ctx, paint);
  ctx.fill(path);
  // Regions stop exactly at the ink edge, and contour simplification leaves a
  // hairline of paper there. Stroking the same paint with a small width tucks
  // it under the line, which is drawn above the paint anyway. Paper-coloured
  // fills skip this so they cannot nibble at a neighbour's paint.
  if (!(paint.kind === "solid" && paint.color === document.background)) {
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineWidth = 6;
    ctx.lineJoin = "round";
    ctx.stroke(path);
  }
  ctx.restore();
  return true;
}

/** Latest global line color chosen by the user, or null for the template's own. */
export function lineColorOf(commands: PaintCommand[]): string | null {
  for (let index = commands.length - 1; index >= 0; index -= 1) {
    const command = commands[index];
    if (command.kind === "lineColor") return command.color;
  }
  return null;
}

/**
 * Per-outline colors. A global line color paints every line; a later
 * `outlineColor` repaints just the tapped one.
 */
export function outlineColorsOf(
  commands: PaintCommand[],
  document: DrawingDocument,
): Map<number, string> {
  let colors = new Map<number, string>();
  for (const command of commands) {
    if (command.kind === "lineColor") {
      colors = new Map(
        document.outlines.map((_, index) => [index, command.color]),
      );
    } else if (
      command.kind === "outlineColor" &&
      command.index >= 0 &&
      command.index < document.outlines.length
    ) {
      colors.set(command.index, command.color);
    }
  }
  return colors;
}

function normalizeColor(color: string): string {
  const value = color.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(value)) {
    return `#${value[1]}${value[1]}${value[2]}${value[2]}${value[3]}${value[3]}`;
  }
  return value;
}

function paintColors(paint: FillPaint): string[] {
  return paint.kind === "solid"
    ? [paint.color]
    : [paint.colors[0], paint.colors[1]];
}

/**
 * Every fill of a region, plus the paint that region showed just before it.
 * `before` is what lets a scribble in the area's own colour be recognized
 * even after the area has been recoloured more than once.
 */
type FillEvent = { paint: FillPaint; before: FillPaint; index: number };

/**
 * When a fill comes after a pen stroke, the fill wins inside that region so
 * the area reads as one clean colour/pattern. A stroke is swallowed when any
 * later fill of that region either paints the stroke's own colour, or lands on
 * a region that already showed the stroke's colour (a scribble in the area's
 * own colour disappears under the new paint and never comes back on the next
 * recolour). Returns a clip path (canvas minus those regions) or null.
 */
function fillOverStrokeClip(
  document: DrawingDocument,
  fills: Map<string, FillEvent[]>,
  colors: string[],
  strokeIndex: number,
): Path2D | null {
  const targets = new Set(colors.map(normalizeColor));
  const matches = (paint: FillPaint) =>
    paintColors(paint).some((value) => targets.has(normalizeColor(value)));
  const regions: Path2D[] = [];
  for (const [regionId, events] of fills) {
    const hidden = events.some(
      (event) =>
        event.index > strokeIndex &&
        (matches(event.paint) || matches(event.before)),
    );
    if (!hidden) continue;
    const region = document.regions.find((item) => item.id === regionId);
    if (region) regions.push(cachedPath(region.path));
  }
  if (regions.length === 0) return null;
  const clip = new Path2D();
  clip.rect(0, 0, document.width, document.height);
  for (const path of regions) clip.addPath(path);
  return clip;
}

function isStroke(command: PaintCommand): command is StrokeCommand {
  return (
    command.kind === "stroke" ||
    command.kind === "patternStroke" ||
    command.kind === "erase"
  );
}

function configureStroke(
  ctx: CanvasRenderingContext2D,
  command: StrokeCommand,
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = command.width;

  if (command.kind === "erase") {
    ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = "#000000";
    ctx.fillStyle = "#000000";
    return;
  }

  ctx.globalCompositeOperation = "source-over";
  const style: { color: string } | { pattern: PatternId; colors: [string, string] } =
    command.kind === "stroke"
      ? { color: command.color }
      : { pattern: command.pattern, colors: command.colors };
  const resolved = paintStyle(
    ctx,
    "color" in style
      ? { kind: "solid", color: style.color }
      : { kind: "pattern", pattern: style.pattern, colors: style.colors },
  );
  ctx.strokeStyle = resolved;
  ctx.fillStyle = resolved;
}

/** Draw one stroke command on the paint layer (full replay path). */
export function drawCommand(
  ctx: CanvasRenderingContext2D,
  command: StrokeCommand,
): void {
  if (command.points.length === 0) return;
  configureStroke(ctx, command);
  if (command.points.length === 1) {
    // A tap is a dot of the brush width, matching the live preview.
    const point = command.points[0];
    ctx.beginPath();
    ctx.arc(point.x, point.y, Math.max(command.width / 2, 0.5), 0, Math.PI * 2);
    ctx.fill();
  } else {
    tracePolyline(ctx, command.points);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Incremental drawing for an in-progress stroke: only the newest segment is
 * painted, so freehand drawing stays cheap on long strokes.
 */
export function drawStrokeProgress(
  ctx: CanvasRenderingContext2D,
  command: StrokeCommand,
): void {
  const count = command.points.length;
  if (count === 0) return;
  configureStroke(ctx, command);

  if (count === 1) {
    ctx.beginPath();
    ctx.arc(command.points[0].x, command.points[0].y, command.width / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const from = command.points[count - 2];
    const to = command.points[count - 1];
    ctx.beginPath();
    if (count === 2) {
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
    } else {
      // Same midpoint smoothing as tracePolyline, one segment at a time.
      const previous = command.points[count - 3];
      ctx.moveTo(
        (previous.x + from.x) / 2,
        (previous.y + from.y) / 2,
      );
      ctx.quadraticCurveTo(from.x, from.y, (from.x + to.x) / 2, (from.y + to.y) / 2);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Clear the paint layer and replay the command list.
 *
 * `clear` is false when the caller already owns the canvas (renderScene paints
 * the paper first, and that background must survive).
 */
export function replayCommands(
  ctx: CanvasRenderingContext2D,
  document: DrawingDocument,
  commands: PaintCommand[],
  clear = true,
): void {
  if (clear) {
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.clearRect(0, 0, document.width, document.height);
    ctx.restore();
  }

  // Paper color first, so a region fill and the pen still win over it.
  let paper: FillPaint | null = null;
  for (const command of commands) {
    if (command.kind === "canvasFill") paper = command.paint;
  }
  if (paper) {
    ctx.save();
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = paintStyle(ctx, paper);
    ctx.fillRect(0, 0, document.width, document.height);
    ctx.restore();
  }

  // Latest fill per region, painted in template order (bottom-up).
  const fills = new Map<string, FillPaint>();
  for (const command of commands) {
    if (command.kind === "fill") fills.set(command.regionId, command.paint);
  }

  // Regions are opaque stickers: a filled one shows its paint, an unfilled
  // one shows the paper, and later regions sit on top. Painting the paper
  // into every unfilled region is what stops a sky fill from bleeding through
  // the sun, petals or other shapes that have not been colored yet.
  for (const region of document.regions) {
    const paint =
      fills.get(region.id) ??
      ({ kind: "solid", color: document.background } as FillPaint);
    fillRegion(ctx, document, region.id, paint);
  }

  // A fill issued after a pen stroke may swallow that stroke, so an area
  // refilled with its own colour looks uniform and stays uniform on the next
  // recolour. Record every fill with the paint its region showed before it.
  const fillEvents = new Map<string, FillEvent[]>();
  let paperRecord: { paint: FillPaint; index: number } | null = null;
  let paperSoFar: FillPaint = { kind: "solid", color: document.background };
  const regionSoFar = new Map<string, FillPaint>();
  commands.forEach((command, index) => {
    if (command.kind === "canvasFill") {
      paperRecord = { paint: command.paint, index };
      paperSoFar = command.paint;
      return;
    }
    if (command.kind !== "fill") return;
    const events = fillEvents.get(command.regionId) ?? [];
    events.push({
      paint: command.paint,
      before: regionSoFar.get(command.regionId) ?? paperSoFar,
      index,
    });
    fillEvents.set(command.regionId, events);
    regionSoFar.set(command.regionId, command.paint);
  });

  // Strokes and erases stay chronological and above the fills.
  commands.forEach((command, index) => {
    if (!isStroke(command)) return;
    // Erasing always works; only visible pen paint can be covered by a fill.
    if (command.kind === "erase") {
      drawCommand(ctx, command);
      return;
    }
    const strokeColors =
      command.kind === "stroke" ? [command.color] : command.colors;
    const strokeTargets = new Set(strokeColors.map(normalizeColor));
    if (
      paperRecord &&
      paperRecord.index > index &&
      paintColors(paperRecord.paint).some((value) =>
        strokeTargets.has(normalizeColor(value)),
      )
    ) {
      return;
    }
    const clip = fillOverStrokeClip(
      document,
      fillEvents,
      strokeColors,
      index,
    );
    if (!clip) {
      drawCommand(ctx, command);
      return;
    }
    ctx.save();
    ctx.clip(clip, "evenodd");
    drawCommand(ctx, command);
    ctx.restore();
  });
}

/** Full scene into an existing context (thumbnails, previews, export). */
export function renderScene(
  ctx: CanvasRenderingContext2D,
  document: DrawingDocument,
  commands: PaintCommand[] = [],
): void {
  // Start from a blank canvas, lay down the paper, then paint above it. The
  // replay must not clear here or the background (and JPEG/PNG export) turns
  // transparent black.
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, document.width, document.height);
  ctx.restore();
  renderBackground(ctx, document);
  replayCommands(ctx, document, commands, false);
  renderOutlines(ctx, document, outlineColorsOf(commands, document));
}
