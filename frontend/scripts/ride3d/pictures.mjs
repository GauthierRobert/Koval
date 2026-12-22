/**
 * Takes the pictures the ride's page shows (public/assets/ride): the start page, a view of each
 * region for the loading screen and the start picker, and the plates of the book of wonders. They
 * are frames of the 3D ride itself: run it again when its look changes, look at them, commit them.
 *
 *   node scripts/ride3d/pictures.mjs            # all of them
 *   node scripts/ride3d/pictures.mjs isles moon # only these
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import esbuild from 'esbuild';
import sharp from 'sharp';
import { findGodot, frontend, project } from './godot.mjs';

const out = path.join(frontend, 'public', 'assets', 'ride');

/** Region: [metres into its first road, hour]. */
const REGIONS = {
  polder: [1330, 'day'],
  fjord: [3120, 'day'],
  glacier: [2210, 'day'],
  icefield: [1330, 'day'],
  ardennes: [640, 'day'],
  alpine: [640, 'day'],
  clouds: [2210, 'day'],
  toscana: [1330, 'golden'],
  riviera: [1330, 'golden'],
  reef: [3000, 'morning'],
  mesa: [2210, 'golden'],
  jungle: [3120, 'morning'],
  flanders: [3120, 'golden'],
  nord: [1330, 'golden'],
  lario: [1330, 'morning'],
  highlands: [1330, 'morning'],
  sakura: [2210, 'morning'],
  savanna: [1330, 'golden'],
  dunes: [1330, 'golden'],
  volcano: [1330, 'morning'],
  moon: [2600, 'day'],
};
/** Wonder: [region, metres, hour, what else the ride is asked, cut (share of the frame)]. */
const WONDERS = {
  isles: ['toscana', 200, 'day', ['--look=6,120']],
  folk: ['alpine', 2917, 'dusk', ['--look=0.75,3.4'], 0.8],
  greatTree: ['toscana', 1230, 'golden', ['--look=13,46']],
  colossus: ['flanders', 1072, 'morning', ['--look=7,27']],
  airship: ['alpine', 1420, 'golden', ['--wonder=airship', '--age=20', '--look=-3,50']],
  whales: ['clouds', 700, 'morning', ['--wonder=whales', '--age=30', '--look=2,85']],
  lanternFish: ['highlands', 700, 'dusk', ['--wonder=lanternFish', '--age=14'], 0.7],
  moonHare: ['alpine', 1100, 'dusk', ['--wonder=moonHare', '--age=9', '--look=2.2,10'], 0.8],
};
const HOME = ['toscana', 1500, 'morning', ['--wonder=airship', '--age=24', '--side=1']];

const tmp = mkdtempSync(path.join(tmpdir(), 'ride-pictures-'));
const bundle = path.join(tmp, 'courses.cjs');
esbuild.buildSync({
  entryPoints: [path.join(project, 'data', 'export-courses.ts')],
  bundle: true,
  platform: 'node',
  outfile: bundle,
  alias: { '@g': path.join(frontend, 'src/app/components/pages/live-session/grandma-game') },
  logLevel: 'error',
});
execFileSync(process.execPath, [bundle, path.join(tmp, 'courses')]);

function shoot([region, at, hour, more = []]) {
  execFileSync(
    findGodot(),
    [
      ...['--path', project, '--resolution', '1920x1080', 'res://live/live.tscn', '--'],
      `--course=${path.join(tmp, 'courses', `${region}.json`)}`,
      ...[`--shots=${tmp}`, `--stops=${at}`, `--hour=${hour}`, ...more],
    ],
    { stdio: 'ignore', timeout: 120_000 },
  );
  return path.join(tmp, `${region}-${at}.png`);
}
const save = (picture, name, quality) => {
  const file = path.join(out, `${name}.webp`);
  mkdirSync(path.dirname(file), { recursive: true });
  return picture.webp({ quality }).toFile(file);
};

const only = process.argv.slice(2);
const wanted = (name) => !only.length || only.includes(name);
if (wanted('home')) await save(sharp(shoot(HOME)), 'home', 80);
for (const [region, [at, hour]] of Object.entries(REGIONS)) {
  if (!wanted(region)) continue;
  const shot = shoot([region, at, hour]);
  await save(sharp(shot).resize(1600), `regions/${region}`, 74);
  await save(sharp(shot).resize(480), `regions/${region}-card`, 76);
}
for (const [wonder, [region, at, hour, more, cut = 0.9]] of Object.entries(WONDERS)) {
  if (!wanted(wonder)) continue;
  const height = Math.round(1080 * cut);
  const width = Math.round((height * 8) / 5);
  const middle = {
    left: Math.round((1920 - width) / 2),
    top: Math.round((1080 - height) * (wonder === 'lanternFish' ? 0.25 : 0.5)),
  };
  const shot = shoot([region, at, hour, more]);
  await save(
    sharp(shot)
      .extract({ ...middle, width, height })
      .resize(640),
    `wonders/${wonder}`,
    78,
  );
}
rmSync(tmp, { recursive: true, force: true });
