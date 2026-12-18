import type { LabelBox, Point } from '../../map-geometry';

/** Names written on the world map: where each goes so that none hides a place or another name. */

export interface MapLabel {
  id: string;
  lines: string[];
  /** The anchor of the text and the baseline of its first line, map units. */
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
}

export interface Named {
  id: string;
  name: string;
  at: Point;
}

export interface MapBounds {
  width: number;
  height: number;
}

/** A letter is about this wide, and a line this high, for a font size of 1. */
const LETTER = 0.6;
const LINE = 1.12;
/** A name longer than this is written on two lines. */
const ONE_LINE = 11;

/** A name on one line, or cut at the space that makes its two lines most alike. */
export function splitName(name: string, oneLine = ONE_LINE): string[] {
  if (name.length <= oneLine) return [name];
  let best: string[] = [name];
  let bestWidth = name.length;
  for (let i = name.indexOf(' '); i > 0; i = name.indexOf(' ', i + 1)) {
    const lines = [name.slice(0, i), name.slice(i + 1)];
    const width = Math.max(lines[0].length, lines[1].length);
    if (width < bestWidth) [best, bestWidth] = [lines, width];
  }
  return best;
}

export function boxOf(label: MapLabel, size: number): LabelBox {
  const width = Math.max(...label.lines.map((l) => l.length)) * LETTER * size;
  const left =
    label.anchor === 'start'
      ? label.x
      : label.anchor === 'end'
        ? label.x - width
        : label.x - width / 2;
  return {
    left,
    right: left + width,
    top: label.y - size * 0.85,
    bottom: label.y + (label.lines.length - 1) * LINE * size + size * 0.25,
  };
}

function overlap(a: LabelBox, b: LabelBox): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function inside(box: LabelBox, bounds: MapBounds, edge: number): boolean {
  return (
    box.left >= edge &&
    box.top >= edge &&
    box.right <= bounds.width - edge &&
    box.bottom <= bounds.height - edge
  );
}

function holds(box: LabelBox, p: Point, reach: number): boolean {
  return (
    p.x > box.left - reach &&
    p.x < box.right + reach &&
    p.y > box.top - reach &&
    p.y < box.bottom + reach
  );
}

/**
 * The names of the regions, each near the middle of its places: moved a little when it
 * would cover another region's name, and to where it hides the fewest places.
 */
export function regionLabels(
  regions: readonly Named[],
  dots: readonly Point[],
  size: number,
  bounds: MapBounds,
): MapLabel[] {
  const taken: LabelBox[] = [];
  const dotReach = size * 0.3;
  return regions.map((region) => {
    const lines = splitName(region.name);
    const width = Math.max(...lines.map((l) => l.length)) * LETTER * size;
    const step = LINE * size;
    let best: MapLabel | null = null;
    let bestCost = Infinity;
    for (const row of [0, -1, 1, -2, 2, -3, 3]) {
      for (const column of [0, -0.5, 0.5]) {
        const label: MapLabel = {
          id: region.id,
          lines,
          x: region.at.x + column * width,
          y: region.at.y + row * step - ((lines.length - 1) * step) / 2,
          anchor: 'middle',
        };
        const box = boxOf(label, size);
        const cost =
          (inside(box, bounds, size * 0.3) ? 0 : 100) +
          taken.filter((other) => overlap(box, other)).length * 100 +
          dots.filter((dot) => holds(box, dot, dotReach)).length +
          (Math.abs(row) + Math.abs(column)) * 0.2;
        if (cost < bestCost) [best, bestCost] = [label, cost];
      }
    }
    taken.push(boxOf(best!, size));
    return best!;
  });
}

/**
 * The names of the places, in the order given (the first ones are served first): beside,
 * over or under its dot, wherever no other name or place is; a name with no room is left out.
 */
export function placeLabels(
  places: readonly Named[],
  dots: readonly Point[],
  taken: readonly LabelBox[],
  size: number,
  dotRadius: number,
  bounds: MapBounds,
): MapLabel[] {
  const boxes = [...taken];
  const gap = dotRadius + size * 0.35;
  const labels: MapLabel[] = [];
  for (const place of places) {
    const { x, y } = place.at;
    const lines = [place.name];
    const spots: MapLabel[] = [
      { id: place.id, lines, x: x + gap, y: y + size * 0.35, anchor: 'start' },
      { id: place.id, lines, x: x - gap, y: y + size * 0.35, anchor: 'end' },
      { id: place.id, lines, x, y: y - gap - size * 0.2, anchor: 'middle' },
      { id: place.id, lines, x, y: y + gap + size * 0.8, anchor: 'middle' },
    ];
    const free = spots.find((label) => {
      const box = boxOf(label, size);
      return (
        inside(box, bounds, size * 0.2) &&
        !boxes.some((other) => overlap(box, other)) &&
        !dots.some((dot) => dot !== place.at && holds(box, dot, dotRadius))
      );
    });
    if (!free) continue;
    boxes.push(boxOf(free, size));
    labels.push(free);
  }
  return labels;
}
