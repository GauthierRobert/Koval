# Sketch scenery

One SVG file per drawing along the sketch road. The files hold clean shapes; the hand-drawn
wobble, the doubled pen lines and the hatching are added when a drawing is baked
(`../sketch-art.ts`). Edit a file, reload, and the game shows the new drawing. A new kind of
drawing also needs a line in `../sketch-sprites.ts` and a place on the road: `../sketch-route.ts` for scenery and landmarks, `../sketch-events.ts` for what an event brings.

## Frame

- `viewBox`: the drawing's box. The origin (0, 0) is its foot on the ground, y goes up
  negative, and **100 units are the drawing's height**.
- `data-height-m` on `<svg>`: the real height of those 100 units, in metres.
- The light comes from the upper left: shade and shadows fall to the right.

## What is read

Elements are inked in file order; a later shape hides what is under its fill.

| Element | Drawn as |
| --- | --- |
| `line`, `polyline`, `polygon` | wobbly pen lines |
| `ellipse`, `circle` | a wobbly loop |
| `path` | its fill only, exact (curved colour areas); ink its outline with a `polyline` |
| `text` | plain text (`x`, `y`, `font-size`, `font-weight`, `text-anchor="middle"`) |
| `g` | its children |

Attributes:

- `stroke-width`: `2` is a normal line, `1` a thin one. The real width follows the size on screen.
- `stroke`: a colour, or `none` for a flat fill without a pen line. Default: ink.
- `fill`: a colour, `#f6f1e6` for paper (hides what is behind), `currentColor` for the colour
  given by the game (the flag takes the climb's zone colour). Default: none.
- `data-double="false"`: one pen pass instead of two (fine details).
- `data-rough`: `0` ruler-straight to `1` loose (default).
- `transform="rotate(deg cx cy)"`: on an `ellipse` only (its fill and its pen line turn).

There is no inheritance: set the attributes on each element. The ones on `<svg>` are only there
so the file looks right in a viewer.

## Shade and shadows

- `data-hatch-gap="3"` on a `polygon` or `ellipse`: hatch its inside. `data-hatch-from="x"`
  starts the shade at that x (everything to the right is in shade); `data-hatch-angle`
  (radians, default 1.1) and `data-hatch-weight` (default 0.55) tune the lines.
- `<ellipse data-role="shadow" cx rx>`: the hatched shadow on the ground.
- `<g data-role="blob" data-hatch-from="x">` around `circle`s: one mass (a crown, a cloud)
  with a single outline, shaded from x.

## Colour

- `data-wash="true"` with a `fill`: the shape is painted in watercolour (a wash a little off
  the line, pigment pooled at the edge) over paper, instead of flat colour. Works on
  polygons, ellipses and `<g data-role="blob">`.
- `data-smooth="true"` on a polygon or polyline: the points guide a rounded line instead of
  being joined by straight strokes.
