export type Rgb = [number, number, number];

/** Red, green and blue of any CSS colour (hex, `oklch()`, `color-mix()`…); null when it is none. */
export function cssToRgb(css: string): Rgb | null {
  if (!css) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = css;
  if (/^#[0-9a-f]{6}$/i.test(String(ctx.fillStyle))) {
    const n = parseInt(String(ctx.fillStyle).slice(1), 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
  }
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

/** The same for a colour that may be a variable, such as `var(--series-1)`, as `host` sees it. */
export function hostCssToRgb(css: string, host: Element): Rgb | null {
  const name = /^var\((--[\w-]+)\)$/.exec(css)?.[1];
  return cssToRgb(name ? getComputedStyle(host).getPropertyValue(name).trim() : css);
}
