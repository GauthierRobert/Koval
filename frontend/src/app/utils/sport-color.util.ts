const SPORT_VARS: Record<string, string> = {
  CYCLING: '--sport-cycling',
  RUNNING: '--sport-running',
  SWIMMING: '--sport-swimming',
  BRICK: '--sport-triathlon',
  TRIATHLON: '--sport-triathlon',
  GYM: '--sport-gym',
};

/** The colour of a sport, the same on every page, as a CSS value: `var(--sport-running)`. */
export function sportColor(sport: string | null | undefined): string {
  const name = SPORT_VARS[sport ?? ''];
  return name ? `var(${name})` : 'var(--text-muted)';
}

/** The same colour for a canvas, which cannot read CSS variables; follows the current theme. */
export function sportCanvasColor(sport: string | null | undefined): string {
  const name = SPORT_VARS[sport ?? ''] ?? '--text-muted';
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
}
