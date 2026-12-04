import type { CSSProperties } from "react";
import type { PatternId } from "../format/types";
import { PATTERN_TILE_SIZE, patternTileUrl } from "../render/paint";

/**
 * Swatch style for a pattern. It reuses the canvas tile itself (same geometry,
 * same colors, same 24 px scale), so the preview and the painted result match.
 */
export function patternCss(
  pattern: PatternId,
  ink: string,
  base = "#ffffff",
): CSSProperties {
  return {
    backgroundColor: base,
    backgroundImage: `url(${patternTileUrl(pattern, [ink, base])})`,
    backgroundRepeat: "repeat",
    backgroundSize: `${PATTERN_TILE_SIZE}px ${PATTERN_TILE_SIZE}px`,
  };
}
