#!/usr/bin/env node
/**
 * Benchmark of the ride game's picture (the Canvas 2D "pencil sketch" renderer).
 *
 *   node scripts/sketch-bench/run.mjs                 # the table: every region, three screens
 *                                                     (tidies: times the sprite sheet filled up)
 *   node scripts/sketch-bench/run.mjs --profile       # where the time goes, by function
 *   node scripts/sketch-bench/run.mjs --headroom      # how much more scenery fits in a frame
 *   node scripts/sketch-bench/run.mjs --layers        # what each layer of the picture costs
 *   node scripts/sketch-bench/run.mjs --shots=out     # a PNG per region, to compare by eye
 *   node scripts/sketch-bench/run.mjs --regions=polder,alpine --throttle=4 --frames=900
 *   node scripts/sketch-bench/run.mjs --shots=out --speed=40      # farther along the road
 *   node scripts/sketch-bench/run.mjs --ambiance=golden --season=autumn --rain --minutes=120
 *   node scripts/sketch-bench/run.mjs --effort   # painted target, sprint, sweat, wind
 *   node scripts/sketch-bench/run.mjs --riders --out=riders.png  # every pose in every light
 *   node scripts/sketch-bench/run.mjs --art=house,oak --ambiance=dusk --season=autumn
 *   node scripts/sketch-bench/run.mjs --gl              # the WebGL2 prototype (gl/) instead
 *   node scripts/sketch-bench/run.mjs --compare         # both, side by side (table or --shots)
 *   node scripts/sketch-bench/run.mjs --gl --scene=0.7  # prototype scene at 70 % of the pixels
 *   node scripts/sketch-bench/run.mjs --compare --headed   # in a real window: the real GPU
 *   node scripts/sketch-bench/run.mjs --page=bench.html    # one file to open on a phone or laptop
 *   node scripts/sketch-bench/run.mjs --gl --shots=out --goto=city --lead=150  # a city, a bridge
 *   node scripts/sketch-bench/run.mjs --gl --shots=out --goto=flock --lead=60 --film=24  # moving
 *   node scripts/sketch-bench/run.mjs --gl --prepare   # loading: cold, then from the browser cache
 *   node scripts/sketch-bench/run.mjs --gl --prepare --loading-shot=loading.png
 *   node scripts/sketch-bench/run.mjs --shots=out --regions=fjord --feature=tunnel --before=60
 *
 * It bundles bench-entry.ts with esbuild, opens it in headless Chromium and rides real roads
 * of the world. Headless Chromium paints canvases on the CPU: "paint" times are a pessimistic
 * stand-in for a weak GPU, "record" times (the JavaScript of a frame) are what the worker
 * thread really spends. `--throttle=N` slows the CPU N times (4: a mid-range phone).
 * Compare runs on the same machine only.
 */
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? true];
  }),
);
const FRAMES = Number(args.frames ?? 600);
const THROTTLE = Number(args.throttle ?? 1);
const ALL_REGIONS = [
  'polder',
  'fjord',
  'glacier',
  'icefield',
  'ardennes',
  'alpine',
  'clouds',
  'toscana',
  'riviera',
  'reef',
  'mesa',
  'jungle',
  'flanders',
  'nord',
  'lario',
  'highlands',
  'sakura',
  'savanna',
  'dunes',
  'volcano',
  'moon',
];
const REGIONS = args.regions ? String(args.regions).split(',') : ALL_REGIONS;
/** A laptop on the finest tier, a phone lying down and one upright on the middle tier. */
const SCREENS = {
  desktop: { width: 1440, height: 800, dpr: 2, quality: 'high' },
  ultra: { width: 1440, height: 800, dpr: 2, quality: 'ultra' },
  flagship: { width: 844, height: 390, dpr: 3, quality: 'ultra' },
  review: { width: 960, height: 540, dpr: 1, quality: 'ultra' },
  hd: { width: 1920, height: 1080, dpr: 1, quality: 'ultra' },
  landscape: { width: 844, height: 390, dpr: 3, quality: 'medium' },
  portrait: { width: 390, height: 760, dpr: 3, quality: 'medium' },
  low: { width: 1280, height: 720, dpr: 1, quality: 'low' },
};
const SCREEN_NAMES = args.screens ? String(args.screens).split(',') : ['desktop', 'landscape'];

const bundle = await build({
  entryPoints: [path.join(here, 'bench-entry.ts')],
  bundle: true,
  write: false,
  format: 'iife',
  loader: { '.svg': 'text' },
  target: 'es2022',
  keepNames: true,
  logLevel: 'error',
});
const workerBundle = await build({
  entryPoints: [
    path.join(
      here,
      '..',
      '..',
      'src/app/components/pages/live-session/grandma-game/gl/gl-stage-worker.ts',
    ),
  ],
  bundle: true,
  write: false,
  format: 'iife',
  loader: { '.svg': 'text' },
  target: 'es2022',
  logLevel: 'error',
});
// The stage worker's code, for the page to start it from (gl/gl-stage-worker.ts).
const script =
  `globalThis.__glStageWorker = ${JSON.stringify(workerBundle.outputFiles[0].text)};\n` +
  bundle.outputFiles[0].text;

if (args.page) {
  // A page to open on a real device: both renderers on its own GPU (see device-page.mjs).
  const { writeFile } = await import('node:fs/promises');
  const { devicePage } = await import('./device-page.mjs');
  const out = path.resolve(String(args.page === true ? 'sketch-bench.html' : args.page));
  await writeFile(out, devicePage(script));
  console.log(`benchmark page in ${out}`);
  process.exit(0);
}

const WEBGL = !!(args.gl || args.compare);
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  headless: !args.headed,
  // Headless Chromium no longer falls back to software WebGL by itself.
  args: WEBGL && !args.headed ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : [],
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('page error:', e.message));
if (process.env.GL_DEBUG) page.on('console', (m) => console.log('page:', m.text()));
// A real origin (served here, nothing listens on it), so the page has the browser's storage.
const ORIGIN = 'http://localhost:4790/';
await page.route(`${ORIGIN}**`, (r) =>
  r.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0"></body>' }),
);
/** A fresh page (a new JavaScript world; the browser's storage stays). */
const openPage = async () => {
  await page.goto(ORIGIN);
  await page.addScriptTag({ content: script });
};
await openPage();
const cdp = await page.context().newCDPSession(page);
if (THROTTLE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE });

const base = {
  ambiance: String(args.ambiance ?? 'day'),
  season: args.season ? String(args.season) : undefined,
  rain: !!args.rain,
  effort: !!args.effort,
  minutes: Number(args.minutes ?? 0),
  feature: args.feature ? String(args.feature) : undefined,
  before: args.before !== undefined ? Number(args.before) : undefined,
  node: args.node ? String(args.node) : undefined,
  frames: FRAMES,
  warmup: 120,
  speed: Number(args.speed ?? 9),
  fps: 60,
  count: false,
  goto: args.goto ? String(args.goto) : undefined,
  lead: args.lead ? Number(args.lead) : undefined,
  prepare: !!args.prepare,
  style: args.style ? String(args.style) : undefined,
};
const run = (spec) => page.evaluate((s) => globalThis.sketchBench(s), { ...base, ...spec });
const sceneScale = args.scene ? Number(args.scene) : undefined;
const runGl = (spec) =>
  page.evaluate((s) => globalThis.sketchGlBench(s), { ...base, sceneScale, ...spec });
/** The renderers asked for: the Canvas 2D one, the WebGL2 prototype, or both. */
const ENGINES = args.compare ? ['canvas', 'gl'] : args.gl ? ['gl'] : ['canvas'];
const runOn = (engine, spec) => (engine === 'gl' ? runGl(spec) : run(spec));
const pct = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
const stats = (ms) => {
  const s = [...ms].sort((a, b) => a - b);
  return { p50: pct(s, 0.5), p95: pct(s, 0.95), p99: pct(s, 0.99), max: s[s.length - 1] };
};
const f = (n) => n.toFixed(2).padStart(6);

if (args.art) {
  // Drawings on their own: --art=birch,willow [--px=300] [--out=art.png]
  const { readFile, writeFile } = await import('node:fs/promises');
  const dir = path.join(
    here,
    '../../src/app/components/pages/live-session/grandma-game/sketch/art',
  );
  const svgs = await Promise.all(
    String(args.art)
      .split(',')
      .map((k) => readFile(path.join(dir, `${k}.svg`), 'utf8')),
  );
  const png = await page.evaluate(
    ([s, px, kinds, ambiance, season]) => globalThis.sketchArt(s, px, kinds, ambiance, season),
    [svgs, Number(args.px ?? 300), String(args.art).split(','), base.ambiance, base.season],
  );
  const out = path.resolve(String(args.out ?? 'art.png'));
  await writeFile(out, Buffer.from(png.split(',')[1], 'base64'));
  console.log(`drawings in ${out}`);
} else if (args.riders) {
  // The riders in every pose and light: --riders [--px=200] [--out=riders.png]
  const { writeFile } = await import('node:fs/promises');
  const png = await page.evaluate((px) => globalThis.sketchRiders(px), Number(args.px ?? 200));
  const out = path.resolve(String(args.out ?? 'riders.png'));
  await writeFile(out, Buffer.from(png.split(',')[1], 'base64'));
  console.log(`riders in ${out}`);
} else if (args.profile) {
  const screen = SCREENS[SCREEN_NAMES[0]];
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  await cdp.send('Profiler.start');
  for (const region of REGIONS) await run({ ...screen, region, raster: true, hollow: !args.paint });
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map();
  const dt = profile.timeDeltas;
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  let total = 0;
  profile.samples.forEach((id, i) => {
    const n = byId.get(id);
    const name = n.callFrame.functionName || `(anonymous:${n.callFrame.lineNumber})`;
    self.set(name, (self.get(name) ?? 0) + dt[i]);
    total += dt[i];
  });
  console.log(`self time by function, ${SCREEN_NAMES[0]}, ${REGIONS.length} regions`);
  for (const [name, t] of [...self].sort((a, b) => b[1] - a[1]).slice(0, Number(args.top ?? 40)))
    console.log(`${((t / total) * 100).toFixed(1).padStart(5)} %  ${name}`);
} else if (args.prepare && !args.shots) {
  // Loading as a ride starts: the first time (nothing in the browser's cache), then again on
  // a fresh page (the drawings read back from the cache); then the ride's frames.
  const { writeFile } = await import('node:fs/promises');
  const screen = SCREENS[SCREEN_NAMES[0]];
  const show = (what, r) => {
    const p = r.prepare;
    const steps = Object.entries(p.steps)
      .map(([k, v]) => `${k} ${Math.round(v)}`)
      .join(', ');
    const waited = Object.entries(r.waited ?? {})
      .filter(([k]) => k.includes('waited'))
      .map(([k, v]) => `${k} x${v.length} (max ${Math.round(Math.max(...v))} ms)`);
    const s = stats(r.ms);
    console.log(
      `  ${what.padEnd(5)} ${String(Math.round(p.ms)).padStart(6)} ms  ${p.cached ? 'cache' : 'baked'}  [${steps}]` +
        `${p.deferred ? `, ${p.deferred} horizons left` : ''}\n` +
        `        ride: p50 ${f(s.p50)}  p99 ${f(s.p99)}  max ${f(s.max)} ms; waited: ${waited.join(', ') || 'never'}`,
    );
  };
  console.log(
    `prepare, ${SCREEN_NAMES[0]} ${screen.width}x${screen.height}, ${base.frames} frames at ${base.speed} m/s`,
  );
  for (const region of REGIONS) {
    console.log(region);
    await page.evaluate(() => globalThis.sketchClearCache());
    await openPage();
    const spec = { ...screen, region, raster: true };
    const cold = runGl(spec);
    if (args['loading-shot']) {
      await page.waitForSelector('[role=status]:not(:empty)');
      await page.waitForTimeout(400);
      const out = path.resolve(String(args['loading-shot']));
      await page.screenshot({ path: out });
      console.log(`  loading screen in ${out}`);
    }
    show('cold', await cold);
    await openPage();
    show('warm', await runGl(spec));
  }
  void writeFile;
} else if (args.shots) {
  // The picture after a few hundred metres, a PNG per region and screen: to compare by eye.
  const { mkdir, writeFile } = await import('node:fs/promises');
  const dir = path.resolve(String(args.shots));
  await mkdir(dir, { recursive: true });
  for (const name of SCREEN_NAMES)
    for (const region of REGIONS)
      for (const engine of ENGINES) {
        const spec = { ...SCREENS[name], region, raster: false, shot: true };
        const film = args.film ? Number(args.film) : undefined;
        const { png, film: frames } = await runOn(engine, { ...spec, film });
        const suffix = engine === 'gl' ? '-gl' : '';
        for (const [k, frame] of (frames ?? []).entries())
          await writeFile(
            path.join(dir, `${name}-${region}${suffix}-f${String(k).padStart(3, '0')}.png`),
            Buffer.from(frame.split(',')[1], 'base64'),
          );
        await writeFile(
          path.join(
            dir,
            `${name}-${region}${base.feature ? `-${base.feature}${base.before ?? ''}` : ''}${suffix}.png`,
          ),
          Buffer.from(png.split(',')[1], 'base64'),
        );
      }
  console.log(`pictures in ${dir}`);
} else if (args.layers) {
  // What each layer costs: the frame without it, against the whole frame.
  for (const name of SCREEN_NAMES) {
    const time = async (skip) => {
      const all = [];
      for (const region of REGIONS)
        all.push(...(await run({ ...SCREENS[name], region, raster: true, skip })).ms);
      return stats(all).p50;
    };
    const whole = await time([]);
    console.log(`\n${name}: whole frame ${f(whole)} ms (median, record + paint)`);
    for (const layer of ['sky', 'panorama', 'skyline', 'road', 'items', 'actors', 'paper'])
      console.log(`  ${layer.padEnd(9)} ${f(whole - (await time([layer])))} ms`);
  }
} else if (args.headroom) {
  // The scenery drawn `load` times over: how much more the picture holds before frames are late.
  for (const name of SCREEN_NAMES) {
    console.log(`\n${name}, CPU /${THROTTLE}: frame time as the scenery is multiplied, ms`);
    console.log('load   js p50    p95 | +paint p50    p95    p99 | stamps  sheet: tidies  detail');
    for (const load of args.loads ? String(args.loads).split(',').map(Number) : [1, 2, 4, 8, 16]) {
      const js = [];
      const paint = [];
      let images = 0;
      let tidies = 0;
      let levels = 6;
      for (const region of REGIONS) {
        const spec = { ...SCREENS[name], region, load };
        js.push(...(await run({ ...spec, raster: false, hollow: true })).ms);
        const painted = await run({ ...spec, raster: true });
        paint.push(...painted.ms);
        tidies += painted.sheet.tidies;
        levels = Math.min(levels, painted.sheet.levels);
        const c = await run({ ...spec, raster: false, count: true, frames: 120 });
        images += c.calls.drawImage ?? 0;
      }
      const [j, p] = [stats(js), stats(paint)];
      console.log(
        `${String(load).padStart(3)}x ${f(j.p50)} ${f(j.p95)} |  ${f(p.p50)} ${f(p.p95)} ${f(p.p99)} | ` +
          `${String(Math.round(images / REGIONS.length)).padStart(6)}  ${String(tidies).padStart(13)}  ${String(levels).padStart(6)}`,
      );
    }
  }
} else {
  for (const engine of ENGINES)
    for (const name of SCREEN_NAMES) {
      const screen = SCREENS[name];
      const gl = engine === 'gl';
      const what = gl
        ? `WebGL2 prototype${sceneScale ? `, scene x${sceneScale}` : ''}`
        : 'Canvas 2D';
      console.log(
        `\n${what}: ${name} ${screen.width}x${screen.height} @${screen.dpr} (${screen.quality}), CPU /${THROTTLE}`,
      );
      console.log(
        'region           js p50    p95    p99 |  +paint p50    p95    p99    max |' +
          (gl ? '' : ' calls: image fill stroke rect clip'),
      );
      const worst = { record: 0, paint: 0 };
      for (const region of REGIONS) {
        const rec = stats(
          (await runOn(engine, { ...screen, region, raster: false, hollow: true })).ms,
        );
        const full = stats((await runOn(engine, { ...screen, region, raster: true })).ms);
        let counted = '';
        if (!gl) {
          const { calls } = await run({
            ...screen,
            region,
            raster: false,
            count: true,
            frames: 240,
          });
          counted = ` ${calls.drawImage ?? 0} ${calls.fill ?? 0} ${calls.stroke ?? 0} ${calls.fillRect ?? 0} ${calls.clip ?? 0}`;
        }
        worst.record = Math.max(worst.record, rec.p99);
        worst.paint = Math.max(worst.paint, full.p99);
        console.log(
          `${region.padEnd(12)}     ${f(rec.p50)} ${f(rec.p95)} ${f(rec.p99)} |      ${f(full.p50)} ${f(full.p95)} ${f(full.p99)} ${f(full.max)} |${counted}`,
        );
      }
      console.log(`worst p99: js ${f(worst.record)} ms, js + paint ${f(worst.paint)} ms`);
    }
}
await browser.close();
