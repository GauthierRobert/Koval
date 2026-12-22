/**
 * Builds the 3D ride (the Godot project in /godot) into public/ride3d, where the app loads it
 * from (src/.../grandma-game/ride3d). Run it after changing anything in /godot that the ride
 * uses, and commit the result: CI has no Godot. `check.mjs` (in CI) fails when it is stale.
 *
 *   node scripts/ride3d/export.mjs            # needs Godot 4.8 and its web export template
 *   GODOT=/path/to/godot node scripts/ride3d/export.mjs
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { sourceHash } from './source-hash.mjs';

const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const project = path.resolve(frontend, '..', 'godot');
const out = path.join(frontend, 'public', 'ride3d');

function godot() {
  if (process.env.GODOT) return process.env.GODOT;
  const packages = path.join(homedir(), 'AppData', 'Local', 'Microsoft', 'WinGet', 'Packages');
  if (existsSync(packages)) {
    const folder = readdirSync(packages).find((name) =>
      name.startsWith('GodotEngine.GodotEngine_'),
    );
    const exe =
      folder && readdirSync(path.join(packages, folder)).find((f) => f.endsWith('_console.exe'));
    if (exe) return path.join(packages, folder, exe);
  }
  return 'godot';
}

const tmp = mkdtempSync(path.join(tmpdir(), 'ride3d-'));
const run = (...args) =>
  execFileSync(godot(), ['--headless', '--path', project, ...args], {
    stdio: ['ignore', 'ignore', 'inherit'],
  });
run('--import');
run('--export-release', 'Web', path.join(tmp, 'ride.html'));
if (!existsSync(path.join(tmp, 'ride.pck')))
  throw new Error('Godot exported nothing: is the web template installed?');

mkdirSync(out, { recursive: true });
const sizes = {};
for (const file of ['ride.wasm', 'ride.pck']) {
  const plain = readFileSync(path.join(tmp, file));
  const packed = gzipSync(plain, { level: 9 });
  const target = path.join(out, `${file}.gz`);
  // The engine only changes with Godot's version: leave its file alone when it is the same.
  if (!existsSync(target) || !readFileSync(target).equals(packed)) writeFileSync(target, packed);
  sizes[file] = plain.length;
  console.log(
    `${file}: ${(plain.length / 1e6).toFixed(1)} MB, ${(packed.length / 1e6).toFixed(1)} MB gzipped`,
  );
}
copyFileSync(path.join(tmp, 'ride.js'), path.join(out, 'ride.js'));
for (const file of ['index.html', 'ride.css', 'bridge.js'])
  copyFileSync(path.join(project, 'web', file), path.join(out, file));
writeFileSync(
  path.join(out, 'build.json'),
  `${JSON.stringify({ source: sourceHash(project), sizes }, null, 2)}\n`,
);
// The start picker's map: the diorama (godot -- --bake=world), its colours held back a little.
await sharp(path.join(project, 'baked', 'world.bin'))
  .resize(2560)
  .modulate({ saturation: 0.8, brightness: 0.95 })
  .webp({ quality: 80 })
  .toFile(path.join(out, 'world.webp'));
rmSync(tmp, { recursive: true, force: true });
