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
  /** Filled with a function that returns a JPEG screenshot of the drawing. */
  snapshotRef?: { current: (() => string | null) | null };
};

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

export function PaintCanvas({
  document,
  commands,
  tool,
  brush,
  size,
  onCommit,
  onLockedRegion,
  onPickColor,
  snapshotRef,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLCanvasElement | null>(null);
  const layerContextRef = useRef<CanvasRenderingContext2D | null>(null);
  const activeRef = useRef<StrokeCommand | null>(null);
  const transformRef = useRef({ scale: 1, x: 0, y: 0 });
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

    const scale = Math.min(
      view.width / document.width,
      view.height / document.height,
    );
    const x = (view.width - document.width * scale) / 2;
    const y = (view.height - document.height * scale) / 2;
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

  // Preview quality is a headline feature, so the library preview is a real
  // capture of the rendered canvas (cropped to the document), not a re-render.
  const snapshot = useCallback((): string | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const { scale, x, y } = transformRef.current;
    const dpr = window.devicePixelRatio || 1;
    const sourceWidth = document.width * scale * dpr;
    const sourceHeight = document.height * scale * dpr;
    if (sourceWidth < 1 || sourceHeight < 1) return null;

    const out = window.document.createElement("canvas");
    out.width = 640;
    out.height = Math.max(1, Math.round(640 * (document.height / document.width)));
    const ctx = out.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = document.background;
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(
      canvas,
      Math.max(0, x * dpr),
      Math.max(0, y * dpr),
      sourceWidth,
      sourceHeight,
      0,
      0,
      out.width,
      out.height,
    );
    return out.toDataURL("image/jpeg", 0.88);
  }, [document]);

  useEffect(() => {
    if (!snapshotRef) return;
    snapshotRef.current = snapshot;
    return () => {
      snapshotRef.current = null;
    };
  }, [snapshot, snapshotRef]);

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

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      const point = toDocumentPoint(event);

      if (tool === "pick") {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (!canvas || !ctx) return;
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const data = ctx.getImageData(
          Math.round((event.clientX - rect.left) * dpr),
          Math.round((event.clientY - rect.top) * dpr),
          1,
          1,
        ).data;
        onPickColor(`#${toHex(data[0])}${toHex(data[1])}${toHex(data[2])}`);
        return;
      }

      if (tool === "fill") {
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
          // Empty paper: templates without a background region still need a
          // way to color the page.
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
        return;
      }

      const command = strokeStart(tool, brush, size, point);
      activeRef.current = command;
      const ctx = layerContextRef.current;
      if (ctx) drawStrokeProgress(ctx, command);
      redraw();
    },
    [
      brush,
      commands,
      document,
      onCommit,
      onLockedRegion,
      onPickColor,
      redraw,
      size,
      toDocumentPoint,
      tool,
    ],
  );

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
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
    [clientToDocument, redraw],
  );

  const finishStroke = useCallback(
    (event: ReactPointerEvent<HTMLCanvasElement>) => {
      const command = activeRef.current;
      if (!command) return;
      activeRef.current = null;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      if (command.points.length === 0) return;
      onCommit(command);
    },
    [onCommit],
  );

  return (
    <div className="canvas-host" ref={hostRef}>
      <canvas
        ref={canvasRef}
        className="paint-canvas"
        style={{ touchAction: "none" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
      />
    </div>
  );
}
