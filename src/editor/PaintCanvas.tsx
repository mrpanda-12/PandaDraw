import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  findCustomStrokeAt,
  findOutlineAt,
  findRegionAt,
} from "../format/hitTest";
import type {
  DrawingDocument,
  FillPaint,
  PaintCommand,
  PatternId,
  Point,
} from "../format/types";
import {
  drawStrokeProgress,
  outlineColorsOf,
  renderBackground,
  renderOutlines,
  replayCommands,
  type StrokeCommand,
} from "../render/renderer";
import { pinchToZoom, type PinchStart } from "./zoom";

export type Tool = "pen" | "eraser" | "fill" | "pick";

export type Brush =
  | { kind: "solid"; color: string }
  | { kind: "pattern"; pattern: PatternId; colors: [string, string] };

type Props = {
  document: DrawingDocument;
  commands: PaintCommand[];
  tool: Tool;
  brush: Brush;
  size: number;
  onCommit: (command: PaintCommand) => void;
  onLockedRegion: () => void;
  onPickColor: (color: string) => void;
};

/** Two fingers zoom up to this factor on top of the fit-to-screen view. */
const MAX_ZOOM = 6;
/** A finger that travels further than this is a drag, not a tap. */
const TAP_SLOP_PX = 12;

function fillPaint(brush: Brush): FillPaint {
  return brush.kind === "solid"
    ? { kind: "solid", color: brush.color }
    : { kind: "pattern", pattern: brush.pattern, colors: brush.colors };
}

function strokeStart(
  tool: Tool,
  brush: Brush,
  size: number,
  point: Point,
): StrokeCommand {
  if (tool === "eraser") {
    return { kind: "erase", width: size, points: [point] };
  }
  if (brush.kind === "solid") {
    return { kind: "stroke", color: brush.color, width: size, points: [point] };
  }
  return {
    kind: "patternStroke",
    pattern: brush.pattern,
    colors: brush.colors,
    width: size,
    points: [point],
  };
}

function toHex(value: number): string {
  return value.toString(16).padStart(2, "0");
}

function clampPan(value: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, value));
}

export function PaintCanvas({
  document,
  commands,
  tool,
  brush,
  size,
  onCommit,
  onLockedRegion,
  onPickColor,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLCanvasElement | null>(null);
  const layerContextRef = useRef<CanvasRenderingContext2D | null>(null);
  const layerQualityRef = useRef(1);
  const activeRef = useRef<StrokeCommand | null>(null);
  const transformRef = useRef({ scale: 1, x: 0, y: 0 });
  /** User zoom/pan on top of the fit-to-screen view, in CSS pixels. */
  const zoomRef = useRef({ zoom: 1, panX: 0, panY: 0 });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<PinchStart | null>(null);
  const tapRef = useRef<{
    pointerId: number;
    clientX: number;
    clientY: number;
    point: Point;
  } | null>(null);
  const [view, setView] = useState({ width: 0, height: 0 });

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const layer = layerRef.current;
    if (!canvas || !layer || view.width === 0 || view.height === 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const backingWidth = Math.round(view.width * dpr);
    const backingHeight = Math.round(view.height * dpr);
    if (canvas.width !== backingWidth) canvas.width = backingWidth;
    if (canvas.height !== backingHeight) canvas.height = backingHeight;

    const fit = Math.min(
      view.width / document.width,
      view.height / document.height,
    );
    const { zoom } = zoomRef.current;
    const scale = fit * zoom;
    // Never let the page be dragged off-screen; at 1x both limits are zero.
    const panX = clampPan(
      zoomRef.current.panX,
      Math.max(0, (document.width * scale - view.width) / 2),
    );
    const panY = clampPan(
      zoomRef.current.panY,
      Math.max(0, (document.height * scale - view.height) / 2),
    );
    zoomRef.current.panX = panX;
    zoomRef.current.panY = panY;

    const x = (view.width - document.width * scale) / 2 + panX;
    const y = (view.height - document.height * scale) / 2 + panY;
    transformRef.current = { scale, x, y };

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    renderBackground(ctx, document);
    // The layer may be rendered above document resolution for sharp strokes.
    ctx.drawImage(layer, 0, 0, document.width, document.height);
    renderOutlines(ctx, document, outlineColorsOf(commands, document));
    ctx.restore();
  }, [commands, document, view]);

  // Rebuild the paint layer and composite whenever the document, its command
  // history, or the viewport size changes. The layer is rendered at up to 2x
  // the document resolution so strokes stay sharp when the art is shown large.
  useEffect(() => {
    const dpr = window.devicePixelRatio || 1;
    const quality = Math.min(
      2,
      Math.max(1, Math.ceil((view.width * dpr) / document.width)),
    );
    layerQualityRef.current = quality;
    const layer = window.document.createElement("canvas");
    layer.width = Math.round(document.width * quality);
    layer.height = Math.round(document.height * quality);
    layerRef.current = layer;
    const layerContext = layer.getContext("2d");
    layerContextRef.current = layerContext;
    if (layerContext) {
      layerContext.scale(quality, quality);
      replayCommands(layerContext, document, commands);
    }
    redraw();
  }, [document, commands, redraw, view.width]);

  /** Throw away an uncommitted stroke preview (e.g. when a pinch starts). */
  const resetLayer = useCallback(() => {
    const ctx = layerContextRef.current;
    if (!ctx) return;
    const quality = layerQualityRef.current;
    ctx.save();
    ctx.setTransform(quality, 0, 0, quality, 0, 0);
    ctx.clearRect(0, 0, document.width, document.height);
    replayCommands(ctx, document, commands);
    ctx.restore();
    redraw();
  }, [commands, document, redraw]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect) setView({ width: rect.width, height: rect.height });
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  const clientToDocument = useCallback(
    (clientX: number, clientY: number): Point => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      const { scale, x, y } = transformRef.current;
      return {
        x: (clientX - rect.left - x) / scale,
        y: (clientY - rect.top - y) / scale,
      };
    },
    [],
  );

  const toDocumentPoint = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>): Point =>
      clientToDocument(event.clientX, event.clientY),
    [clientToDocument],
  );

  const beginPinch = useCallback(() => {
    const canvas = canvasRef.current;
    const points = [...pointersRef.current.values()];
    if (!canvas || points.length < 2) return;
    const rect = canvas.getBoundingClientRect();
    const [a, b] = points;
    pinchRef.current = {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      midX: (a.x + b.x) / 2 - rect.left,
      midY: (a.y + b.y) / 2 - rect.top,
      zoom: zoomRef.current.zoom,
      panX: zoomRef.current.panX,
      panY: zoomRef.current.panY,
    };
  }, []);

  /** Zoom around the moving finger midpoint and pan with it at the same time. */
  const updatePinch = useCallback(() => {
    const pinch = pinchRef.current;
    const canvas = canvasRef.current;
    const points = [...pointersRef.current.values()];
    if (!pinch || !canvas || points.length < 2) return;

    const rect = canvas.getBoundingClientRect();
    const [a, b] = points;
    zoomRef.current = pinchToZoom(
      pinch,
      {
        distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
        midX: (a.x + b.x) / 2 - rect.left,
        midY: (a.y + b.y) / 2 - rect.top,
      },
      {
        width: rect.width,
        height: rect.height,
        docWidth: document.width,
        docHeight: document.height,
      },
      MAX_ZOOM,
    );
    redraw();
  }, [document.width, document.height, redraw]);

  /** Tap handling for the bucket and the dropper; runs when the finger lifts. */
  const handleTap = useCallback(
    (clientX: number, clientY: number, point: Point) => {
      if (tool === "pick") {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (!canvas || !ctx) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const data = ctx.getImageData(
          Math.round((clientX - rect.left) * dpr),
          Math.round((clientY - rect.top) * dpr),
          1,
          1,
        ).data;
        onPickColor(`#${toHex(data[0])}${toHex(data[1])}${toHex(data[2])}`);
        return;
      }

      if (tool !== "fill") return;

      // A tap on line art colors that line; otherwise fill the region behind.
      const ink = brush.kind === "solid" ? brush.color : brush.colors[0];
      // Keep the hit target roughly constant on screen, whatever the zoom.
      const tolerance = Math.min(
        40,
        Math.max(8, 9 / Math.max(0.01, transformRef.current.scale)),
      );
      // Tapping your own paint must not recolor a template line that runs
      // underneath it; fill the shape under the stroke instead.
      const onOwnStroke = findCustomStrokeAt(commands, point, tolerance);
      if (!onOwnStroke) {
        const outlineIndex = findOutlineAt(document, point, tolerance);
        if (outlineIndex !== null) {
          onCommit({ kind: "outlineColor", index: outlineIndex, color: ink });
          return;
        }
      }
      const region = findRegionAt(document, point);
      if (!region) {
        // An empty page with no regions at all is the only place where a tap
        // means "colour the whole paper". Everywhere else a missing region is
        // a speck too small to fill, and flooding the page there would wipe
        // out the drawing.
        if (document.regions.length > 0) return;
        const inside =
          point.x >= 0 &&
          point.y >= 0 &&
          point.x <= document.width &&
          point.y <= document.height;
        if (inside) onCommit({ kind: "canvasFill", paint: fillPaint(brush) });
        return;
      }
      if (!region.fillable) {
        onLockedRegion();
        return;
      }
      onCommit({ kind: "fill", regionId: region.id, paint: fillPaint(brush) });
    },
    [
      brush,
      commands,
      document,
      onCommit,
      onLockedRegion,
      onPickColor,
      tool,
    ],
  );

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      pointersRef.current.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
      });

      // A second finger turns the gesture into a pinch: drop whatever the
      // first finger was painting and never commit it.
      if (pointersRef.current.size > 1) {
        tapRef.current = null;
        if (activeRef.current) {
          activeRef.current = null;
          resetLayer();
        }
        beginPinch();
        return;
      }

      const point = toDocumentPoint(event);

      if (tool === "fill" || tool === "pick") {
        // Filled on release, so a pinch that starts here cannot paint.
        tapRef.current = {
          pointerId: event.pointerId,
          clientX: event.clientX,
          clientY: event.clientY,
          point,
        };
        return;
      }

      const command = strokeStart(tool, brush, size, point);
      activeRef.current = command;
      const ctx = layerContextRef.current;
      if (ctx) drawStrokeProgress(ctx, command);
      redraw();
    },
    [beginPinch, brush, redraw, resetLayer, size, toDocumentPoint, tool],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      const tracked = pointersRef.current.get(event.pointerId);
      if (tracked) {
        tracked.x = event.clientX;
        tracked.y = event.clientY;
      }

      if (pinchRef.current) {
        updatePinch();
        return;
      }

      const command = activeRef.current;
      if (!command) return;

      // Coalesced events give the full path between frames, which is what
      // keeps fast circles round instead of faceted.
      const native = event.nativeEvent;
      const coalesced =
        typeof native.getCoalescedEvents === "function"
          ? native.getCoalescedEvents()
          : [];
      const samples = coalesced.length > 0 ? coalesced : [native];
      const ctx = layerContextRef.current;
      let added = false;

      for (const sample of samples) {
        const point = clientToDocument(sample.clientX, sample.clientY);
        const last = command.points[command.points.length - 1];
        if (Math.hypot(point.x - last.x, point.y - last.y) < 0.75) continue;
        command.points.push(point);
        added = true;
        if (ctx) drawStrokeProgress(ctx, command);
      }

      if (added) redraw();
    },
    [clientToDocument, redraw, updatePinch],
  );

  const finishStroke = useCallback(() => {
      const command = activeRef.current;
      if (!command) return;
      activeRef.current = null;
      if (command.points.length === 0) return;
      onCommit(command);
    },
    [onCommit],
  );

  const handlePointerUp = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      const tracked = pointersRef.current.delete(event.pointerId);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }

      if (pinchRef.current) {
        tapRef.current = null;
        if (pointersRef.current.size >= 2) beginPinch();
        else pinchRef.current = null;
        return;
      }

      const tap = tapRef.current;
      tapRef.current = null;
      if (tap && tap.pointerId === event.pointerId && tracked) {
        const travelled = Math.hypot(
          event.clientX - tap.clientX,
          event.clientY - tap.clientY,
        );
        if (travelled <= TAP_SLOP_PX) {
          handleTap(tap.clientX, tap.clientY, tap.point);
          return;
        }
      }

      finishStroke();
    },
    [beginPinch, finishStroke, handleTap],
  );

  const handlePointerCancel = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      pointersRef.current.delete(event.pointerId);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      tapRef.current = null;
      if (pinchRef.current) {
        if (pointersRef.current.size >= 2) beginPinch();
        else pinchRef.current = null;
      }
      finishStroke();
    },
    [beginPinch, finishStroke],
  );

  return (
    <div className="canvas-host" ref={hostRef}>
      <canvas
        ref={canvasRef}
        className="paint-canvas"
        style={{ touchAction: "none" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
      />
    </div>
  );
}
