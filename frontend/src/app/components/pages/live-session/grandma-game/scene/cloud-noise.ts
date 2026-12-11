/**
 * Cloud noise baked once into a small tileable texture. The sky shader used to compute two
 * five-octave noises for every sky pixel of every frame; it now reads this texture twice.
 * The clouds drift by sliding the texture, which costs nothing.
 */

/** Width of one tile in the sky shader's cloud-plane units. Repeats only in the horizon haze. */
export const CLOUD_PERIOD = 16;
const OCTAVES = 5;
/** Lattice cells per tile in the first octave; doubled every octave, so every octave tiles. */
const BASE_CELLS = CLOUD_PERIOD;

const cache = new Map<number, Uint8Array>();

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/**
 * `size` x `size` bytes of fractal value noise in [0, 255] that tile seamlessly in both
 * directions. Kept for the next rides (about 1 MB at 1024).
 */
export function cloudNoise(size: number): Uint8Array {
  const cached = cache.get(size);
  if (cached) return cached;
  const sum = new Float32Array(size * size);
  let amplitude = 0.5;
  let cells = BASE_CELLS;
  for (let octave = 0; octave < OCTAVES; octave++) {
    // One row of lattice values per octave, wrapped: the tile's right edge meets its left.
    const lattice = new Float32Array(cells * cells);
    for (let i = 0; i < lattice.length; i++)
      lattice[i] = hash(i % cells, Math.floor(i / cells), octave + 1);
    const scale = cells / size;
    for (let y = 0; y < size; y++) {
      const fy = y * scale;
      const y0 = Math.floor(fy);
      const ty = fy - y0;
      const uy = ty * ty * (3 - 2 * ty);
      const row0 = (y0 % cells) * cells;
      const row1 = ((y0 + 1) % cells) * cells;
      for (let x = 0; x < size; x++) {
        const fx = x * scale;
        const x0 = Math.floor(fx);
        const tx = fx - x0;
        const ux = tx * tx * (3 - 2 * tx);
        const xa = x0 % cells;
        const xb = (x0 + 1) % cells;
        const top = lattice[row0 + xa] + (lattice[row0 + xb] - lattice[row0 + xa]) * ux;
        const bottom = lattice[row1 + xa] + (lattice[row1 + xb] - lattice[row1 + xa]) * ux;
        sum[y * size + x] += amplitude * (top + (bottom - top) * uy);
      }
    }
    amplitude *= 0.5;
    cells *= 2;
  }
  const out = new Uint8Array(size * size);
  for (let i = 0; i < out.length; i++) out[i] = Math.round(Math.min(1, sum[i]) * 255);
  cache.set(size, out);
  return out;
}
