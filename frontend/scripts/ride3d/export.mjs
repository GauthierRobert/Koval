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
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import sharp from 'sharp';
import { findGodot, frontend, project } from './godot.mjs';
import { sourceHash } from './source-hash.mjs';

const out = path.join(frontend, 'public', 'ride3d');

/** The file's bytes, or null when there is none yet. */
function readIfThere(file) {
  try {
    return readFileSync(file);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

const tmp = mkdtempSync(path.join(tmpdir(), 'ride3d-'));
const run = (...args) =>
  execFileSync(findGodot(), ['--headless', '--path', project, ...args], {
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
  if (!readIfThere(target)?.equals(packed)) writeFileSync(target, packed);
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
// And the game's roads as that map paints them (godot/world_ways.gd), without the points a line
// can do without: the picker draws the ways out of a place over the painted roads.
const painted = JSON.parse(readFileSync(path.join(project, 'data', 'painted-ways.json'), 'utf8'));
const lines = Object.entries(painted).map(([id, flat]) => {
  const points = [];
  for (let i = 0; i < flat.length; i += 2) points.push([flat[i], flat[i + 1]]);
  return [id, thin(points, 0.35).map(([x, y]) => `${x} ${y}`).join('L')];
});
writeFileSync(
  path.join(
    frontend,
    'src/app/components/pages/live-session/grandma-game/ui/start-picker/world-map/painted-ways.json',
  ),
  `${JSON.stringify(Object.fromEntries(lines), null, 2)}\n`,
);

/** The points that keep a line within `most` of itself (Douglas-Peucker). */
function thin(points, most) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points.at(-1);
  const long = Math.hypot(bx - ax, by - ay) || 1e-9;
  let far = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [x, y] = points[i];
    const off = Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / long;
    if (off > far) [far, at] = [off, i];
  }
  if (far <= most) return [points[0], points.at(-1)];
  return [...thin(points.slice(0, at + 1), most).slice(0, -1), ...thin(points.slice(at), most)];
}
rmSync(tmp, { recursive: true, force: true });
