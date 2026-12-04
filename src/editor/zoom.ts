/** Zoom state on top of the fit-to-screen view; pan is in CSS pixels. */
export type ZoomState = { zoom: number; panX: number; panY: number };

/** Where a pinch gesture started, in canvas-relative CSS pixels. */
export type PinchStart = ZoomState & {
  distance: number;
  midX: number;
  midY: number;
};

export type Viewport = {
  width: number;
  height: number;
  docWidth: number;
  docHeight: number;
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Resolve a two-finger gesture: the zoom follows the finger spread, and the
 * document point that started under the finger midpoint stays under it while
 * the midpoint also moves (so pinching and dragging with two fingers work
 * together). Never zooms below the fit view or past `maxZoom`.
 */
export function pinchToZoom(
  start: PinchStart,
  current: { distance: number; midX: number; midY: number },
  viewport: Viewport,
  maxZoom = 6,
): ZoomState {
  const fit = Math.min(
    viewport.width / viewport.docWidth,
    viewport.height / viewport.docHeight,
  );
  const zoom = clamp(
    start.zoom * (current.distance / Math.max(1, start.distance)),
    1,
    maxZoom,
  );

  const startScale = fit * start.zoom;
  const startOriginX =
    (viewport.width - viewport.docWidth * startScale) / 2 + start.panX;
  const startOriginY =
    (viewport.height - viewport.docHeight * startScale) / 2 + start.panY;
  const docX = (start.midX - startOriginX) / startScale;
  const docY = (start.midY - startOriginY) / startScale;

  const scale = fit * zoom;
  return {
    zoom,
    panX: current.midX - docX * scale - (viewport.width - viewport.docWidth * scale) / 2,
    panY: current.midY - docY * scale - (viewport.height - viewport.docHeight * scale) / 2,
  };
}
