/** Core PDT (PandaDraw Template) document types. Coordinates are in document space. */

export type Point = { x: number; y: number };

/**
 * A closed, fillable shape of the line art.
 * `fillable: false` marks locked detail (eyes, highlights) that the bucket
 * must not paint over.
 */
export type Region = {
  id: string;
  name?: string;
  fillable: boolean;
  /** SVG path data in document coordinates. */
  path: string;
};

/** Line art drawn above all paint. */
export type Outline = {
  path: string;
  stroke: string;
  width: number;
  /** Treated as solid ink and filled (even-odd) instead of stroked. */
  fill?: string;
};

export type DrawingDocument = {
  version: 1;
  width: number;
  height: number;
  background: string;
  /** Painted bottom-up: later regions sit on top of earlier ones. */
  regions: Region[];
  /** Drawn last, always above paint. */
  outlines: Outline[];
};

export type PatternId =
  | "dots"
  | "stripes"
  | "checker"
  | "waves"
  | "grid"
  | "zigzag"
  | "confetti"
  | "bubbles";

export type FillPaint =
  | { kind: "solid"; color: string }
  | { kind: "pattern"; pattern: PatternId; colors: [string, string] };

/**
 * Undoable paint operations. Replaying the whole list reproduces the paint
 * layer exactly, which keeps undo/redo trivial and correct.
 */
export type PaintCommand =
  | { kind: "fill"; regionId: string; paint: FillPaint }
  /** Paints the empty paper outside any template region. */
  | { kind: "canvasFill"; paint: FillPaint }
  | { kind: "stroke"; color: string; width: number; points: Point[] }
  | { kind: "patternStroke"; pattern: PatternId; colors: [string, string]; width: number; points: Point[] }
  | { kind: "erase"; width: number; points: Point[] }
  /** Recolors all of the template's line art; the last one wins. */
  | { kind: "lineColor"; color: string }
  /** Recolors one outline (tap a line with the fill bucket). */
  | { kind: "outlineColor"; index: number; color: string };

export type Artwork = {
  document: DrawingDocument;
  commands: PaintCommand[];
};
