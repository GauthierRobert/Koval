/**
 * Koval icon language: a single 24×24 grid where each glyph is drawn in three
 * layers so every icon reads as "line + soft tint":
 *
 * - `tint`   filled shapes at low opacity (the glow behind the line work)
 * - `stroke` the line work, drawn with `currentColor`
 * - `solid`  small fully-filled accents (a head, a dot, a spark)
 *
 * Everything inherits `currentColor`, so icons follow the text color or the
 * sport color without per-icon styling.
 */
export interface IconShape {
  stroke: readonly string[];
  tint?: readonly string[];
  solid?: readonly string[];
}

/** SVG path for a full circle, so circles can live in the same `d` lists as paths. */
export function circle(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0Z`;
}

/** Opacity of the `tint` layer. */
export const ICON_TINT_OPACITY = 0.22;
