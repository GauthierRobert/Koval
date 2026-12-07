/** A point already projected to map pixels at the current zoom. */
export interface ProjectedPoint<T> {
  item: T;
  x: number;
  y: number;
}

/** One marker to draw: a single item, or several overlapping items grouped as a counted bubble. */
export interface PinCluster<T> {
  items: T[];
  /** Mean pixel position of the members. */
  x: number;
  y: number;
}

/** Sports the map colours and filters; anything else falls under OTHER. */
export const MAP_SPORTS = ['RUNNING', 'CYCLING', 'TRIATHLON', 'SWIMMING', 'OTHER'] as const;
export type MapSport = (typeof MAP_SPORTS)[number];

/** Normalised sport of a race, used for its colour and the map's sport filter. */
export function mapSport(sport?: string | null): MapSport {
  const s = sport?.toUpperCase();
  return (MAP_SPORTS as readonly string[]).includes(s ?? '') ? (s as MapSport) : 'OTHER';
}

/** Pixel radius of a single race dot. */
export const DOT_RADIUS = 6;
/** Pixels kept free between two markers before they are grouped. */
const MARKER_GAP = 2;

/** Pixel radius of a cluster bubble: grows slowly with the count so big groups read as big. */
export function clusterRadius(count: number): number {
  if (count <= 1) return DOT_RADIUS;
  return count < 10 ? 11 : count < 50 ? 13 : count < 200 ? 15 : 18;
}

/**
 * Groups markers only where they would overlap on screen: every race keeps its own dot while it
 * has room, and dots (or bubbles) that touch merge into a counted bubble. Merging grows the
 * bubble, so passes repeat until nothing overlaps. A pixel grid keeps each pass close to O(n).
 */
export function clusterPoints<T>(
  points: ProjectedPoint<T>[],
  radius: (count: number) => number = clusterRadius,
  gap = MARKER_GAP,
): PinCluster<T>[] {
  type Node = { items: T[]; sx: number; sy: number; alive: boolean };
  let nodes: Node[] = points.map((p) => ({ items: [p.item], sx: p.x, sy: p.y, alive: true }));
  if (nodes.length < 2) return nodes.map(toCluster);

  const cx = (n: Node) => n.sx / n.items.length;
  const cy = (n: Node) => n.sy / n.items.length;

  for (let pass = 0; pass < 12; pass++) {
    const cell = 2 * radius(Math.max(...nodes.map((n) => n.items.length))) + gap;
    const grid = new Map<string, Node[]>();
    const key = (x: number, y: number) => `${Math.floor(x / cell)}:${Math.floor(y / cell)}`;
    for (const n of nodes) {
      const k = key(cx(n), cy(n));
      const bucket = grid.get(k);
      if (bucket) bucket.push(n);
      else grid.set(k, [n]);
    }
    // Biggest first, so large bubbles absorb their neighbours instead of chaining small ones.
    const order = [...nodes].sort((a, b) => b.items.length - a.items.length);
    let merged = false;
    for (const a of order) {
      if (!a.alive) continue;
      const ax = cx(a);
      const ay = cy(a);
      const gx = Math.floor(ax / cell);
      const gy = Math.floor(ay / cell);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const b of grid.get(`${gx + dx}:${gy + dy}`) ?? []) {
            if (b === a || !b.alive) continue;
            const reach = radius(a.items.length) + radius(b.items.length) + gap;
            if (Math.hypot(cx(b) - ax, cy(b) - ay) >= reach) continue;
            a.items.push(...b.items);
            a.sx += b.sx;
            a.sy += b.sy;
            b.alive = false;
            merged = true;
          }
        }
      }
    }
    nodes = nodes.filter((n) => n.alive);
    if (!merged) break;
  }
  return nodes.map(toCluster);

  function toCluster(n: { items: T[]; sx: number; sy: number }): PinCluster<T> {
    return { items: n.items, x: n.sx / n.items.length, y: n.sy / n.items.length };
  }
}

/** Short count for a bubble: 7, 86, 1.2k. */
export function compactCount(count: number): string {
  if (count < 1000) return String(count);
  const k = count / 1000;
  return `${k < 10 ? Math.round(k * 10) / 10 : Math.round(k)}k`;
}

/** Share of each sport in a group, in {@link MAP_SPORTS} order, as cumulative percentages. */
export function sportSegments(sports: MapSport[]): { sport: MapSport; from: number; to: number }[] {
  const counts = new Map<MapSport, number>();
  for (const s of sports) counts.set(s, (counts.get(s) ?? 0) + 1);
  const segments: { sport: MapSport; from: number; to: number }[] = [];
  let at = 0;
  for (const sport of MAP_SPORTS) {
    const n = counts.get(sport);
    if (!n) continue;
    const to = at + (n / sports.length) * 100;
    segments.push({ sport, from: at, to });
    at = to;
  }
  return segments;
}

/** Escapes text inserted into Leaflet's HTML icons and tooltips. */
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
