// Fails when public/ride3d was not built from the Godot project as it is now (CI has no Godot:
// the build is committed). Run `node scripts/ride3d/export.mjs` and commit what it writes.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceHash } from './source-hash.mjs';

const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const built = JSON.parse(
  readFileSync(path.join(frontend, 'public', 'ride3d', 'build.json'), 'utf8'),
);
if (built.source !== sourceHash(path.resolve(frontend, '..', 'godot'))) {
  console.error(
    'public/ride3d is stale: run `node scripts/ride3d/export.mjs` and commit the result.',
  );
  process.exit(1);
}
console.log('public/ride3d is up to date.');
