/** Where the Godot project is, and the engine that builds it (GODOT, winget's, or the PATH's). */
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const frontend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const project = path.resolve(frontend, '..', 'godot');

export function findGodot() {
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
