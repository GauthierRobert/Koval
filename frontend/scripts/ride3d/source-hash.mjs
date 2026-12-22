import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/** Text whatever the checkout's line endings; bytes for what is not text. */
const TEXT = /\.(gd|gdshader|gdshaderinc|tscn|godot|cfg|html|css|js|json|txt|md)$/;
/** What the exported ride is made of, inside the Godot project. */
const PARTS = [
  'live',
  'shaders',
  'web',
  'fonts',
  'baked',
  'project.godot',
  'export_presets.cfg',
  'builder.gd',
  'paint.gd',
  'rider.gd',
  'ui.gd',
];
const BAKED = new Set([
  'noise.bin',
  'leaf4.bin',
  'bough.bin',
  'figures.bin',
  'sky.bin',
  'world.bin',
]);

function files(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : [full];
  });
}

/** One hash over every file the exported ride depends on. */
export function sourceHash(project) {
  const hash = createHash('sha256');
  const all = PARTS.flatMap((part) =>
    path.extname(part) ? [path.join(project, part)] : files(path.join(project, part)),
  )
    .filter((file) => !file.endsWith('.uid') && !file.endsWith('.import'))
    .filter(
      (file) => path.basename(path.dirname(file)) !== 'baked' || BAKED.has(path.basename(file)),
    )
    .map((file) => [path.relative(project, file).split(path.sep).join('/'), file])
    .sort(([a], [b]) => (a < b ? -1 : 1));
  for (const [name, file] of all) {
    const bytes = readFileSync(file);
    hash
      .update(name)
      .update(TEXT.test(name) ? bytes.toString('utf8').replace(/\r\n/g, '\n') : bytes);
  }
  return hash.digest('hex').slice(0, 24);
}
