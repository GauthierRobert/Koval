const DARK = '#111114';
const LIGHT = '#ffffff';

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(full.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: number, b: number): number {
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

/** Near-black or white, whichever reads better on the given hex background. */
export function readableTextOn(backgroundHex: string): string {
  if (!/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(backgroundHex)) return LIGHT;
  const bg = luminance(backgroundHex);
  return contrast(bg, luminance(DARK)) >= contrast(bg, luminance(LIGHT)) ? DARK : LIGHT;
}
