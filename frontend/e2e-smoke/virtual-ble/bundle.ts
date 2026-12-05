import { buildSync } from 'esbuild';
import { join } from 'node:path';

let cached: string | null = null;

/**
 * The virtual Bluetooth devices as one script for `page.addInitScript`. Bundled on the fly with
 * the esbuild that ships with the Angular build, from the same sources the unit tests use.
 */
export function virtualBleScript(): string {
  cached ??= buildSync({
    entryPoints: [join(process.cwd(), 'e2e-smoke', 'virtual-ble', 'entry.ts')],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    write: false,
  }).outputFiles[0].text;
  return cached;
}
