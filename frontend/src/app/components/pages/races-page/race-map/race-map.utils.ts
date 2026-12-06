/** A point already projected to map pixels at the current zoom. */
export interface ProjectedPoint<T> {
  item: T;
  x: number;
  y: number;
}

/** One marker to draw: a single item, or several close items grouped as a counted bubble. */
export interface PinCluster<T> {
  items: T[];
  /** Mean pixel position of the members. */
  x: number;
  y: number;
}

/**
 * Groups points that fall in the same `cellSize` pixel cell. A grid pass is O(n) and stable while
 * panning (cells are anchored to the projected origin, not to the viewport), which is plenty for a
 * catalog of a few thousand races and avoids pulling a clustering plugin into the bundle.
 */
export function clusterPoints<T>(points: ProjectedPoint<T>[], cellSize: number): PinCluster<T>[] {
  if (cellSize <= 0) return points.map((p) => ({ items: [p.item], x: p.x, y: p.y }));
  const cells = new Map<string, { items: T[]; sx: number; sy: number }>();
  for (const p of points) {
    const key = `${Math.floor(p.x / cellSize)}:${Math.floor(p.y / cellSize)}`;
    const cell = cells.get(key);
    if (cell) {
      cell.items.push(p.item);
      cell.sx += p.x;
      cell.sy += p.y;
    } else {
      cells.set(key, { items: [p.item], sx: p.x, sy: p.y });
    }
  }
  return [...cells.values()].map((c) => ({
    items: c.items,
    x: c.sx / c.items.length,
    y: c.sy / c.items.length,
  }));
}

/** Bubble size class for a cluster count, so big groups read as big at a glance. */
export function clusterSize(count: number): 'sm' | 'md' | 'lg' {
  return count < 10 ? 'sm' : count < 50 ? 'md' : 'lg';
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
