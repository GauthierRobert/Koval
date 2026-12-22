import { cssToRgb, Rgb } from '../../../../utils/css-rgb.util';

/** What the canvases draw with: the page's own colours, read again for each drawing. */
export interface ThemeColors {
  accentRgb: Rgb;
  accentHex: string;
  hr: string;
  speed: string;
  cadence: string;
  elevation: string;
  /** Lane titles. */
  titleText: string;
  /** Tick labels and units. */
  axisText: string;
  gridStrong: string;
  grid: string;
  /** A faint band behind the data. */
  band: string;
  crosshair: string;
  dotStroke: string;
}

/** `host` is an element of the chart: the metric colours are set on the page around it. */
export function resolveThemeColors(host: Element = document.documentElement): ThemeColors {
  const s = getComputedStyle(host);
  const read = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
  const accentRgb = cssToRgb(read('--accent-line', '#ff9d00')) ?? [255, 157, 0];
  return {
    accentRgb,
    accentHex: `rgb(${accentRgb.join(',')})`,
    hr: read('--an-hr', '#e74c3c'),
    speed: read('--an-speed', '#22d3ee'),
    cadence: read('--an-cadence', '#a78bfa'),
    elevation: read('--an-elevation', '#9ca3af'),
    titleText: read('--text-color', '#888'),
    axisText: read('--text-muted', '#888'),
    gridStrong: read('--overlay-20', 'rgba(128,128,128,0.25)'),
    grid: read('--overlay-10', 'rgba(128,128,128,0.15)'),
    band: read('--overlay-5', 'rgba(128,128,128,0.08)'),
    crosshair: read('--text-dim', '#888'),
    dotStroke: read('--surface-color', '#fff'),
  };
}

export function withAlpha(rgb: Rgb, alpha: number): string {
  return `rgba(${rgb.join(',')},${alpha})`;
}
