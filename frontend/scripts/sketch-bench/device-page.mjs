/**
 * A benchmark page to open on a real device (`run.mjs --page=bench.html`): the bundle inlined
 * in one HTML file, no server needed. It rides the same roads with the Canvas 2D renderer and
 * the WebGL2 prototype at the window's own size and pixel ratio, waits for each frame to be
 * painted (a one-pixel read), and shows the frame times and the last picture of each.
 * Headless Chromium paints both on the CPU; this page measures them on the device's GPU.
 */
export function devicePage(script) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sketch renderer benchmark</title>
<style>
  body { margin: 0; font: 14px/1.4 system-ui, sans-serif; background: #f6f1e6; color: #2a2622; }
  #ui { padding: 16px; max-width: 900px; }
  button, select { font: inherit; padding: 6px 12px; margin: 4px 4px 4px 0; }
  table { border-collapse: collapse; margin: 12px 0; }
  td, th { padding: 4px 10px; text-align: right; border-bottom: 1px solid #d8d0c0; }
  th:first-child, td:first-child { text-align: left; }
  img { width: 100%; max-width: 440px; margin: 4px 4px 0 0; border: 1px solid #d8d0c0; }
  #stage { position: fixed; inset: 0; z-index: 1; background: #fff; }
  #stage:empty { display: none; }
</style>
</head>
<body>
<div id="ui">
  <h1>Sketch renderer: Canvas 2D vs WebGL2 prototype</h1>
  <p>Rides the same roads with both renderers at this window's size, waiting for every frame to
  be painted. Keep the screen on and the page in front while it runs (a few minutes).</p>
  <label>Quality <select id="quality">
    <option>high</option><option selected>medium</option><option>ultra</option><option>low</option>
  </select></label>
  <label>Prototype scene <select id="scene">
    <option value="1">100 %</option><option value="0.7">70 %</option><option value="0.5">50 %</option>
  </select></label>
  <label>Frames <select id="frames">
    <option>120</option><option selected>300</option><option>600</option>
  </select></label>
  <br><button id="go">Run</button>
  <div id="out"></div>
</div>
<div id="stage"></div>
<script>${script.replace(/<\/script/gi, '<\\/script')}</script>
<script>
const REGIONS = ['polder', 'alpine', 'toscana'];
const pct = (s, p) => s[Math.min(s.length - 1, Math.floor(s.length * p))];
const stats = (ms) => { const s = [...ms].sort((a, b) => a - b); return [pct(s, .5), pct(s, .95), pct(s, .99)]; };
const pause = () => new Promise((r) => setTimeout(r, 50));
document.getElementById('go').onclick = async () => {
  const out = document.getElementById('out');
  const stage = document.getElementById('stage');
  const quality = document.getElementById('quality').value;
  const sceneScale = Number(document.getElementById('scene').value);
  const frames = Number(document.getElementById('frames').value);
  const base = {
    width: innerWidth, height: innerHeight, dpr: devicePixelRatio, quality, ambiance: 'day',
    frames, warmup: 60, speed: 9, fps: 60, raster: true, count: false, minutes: 0,
  };
  const rows = [];
  const shots = [];
  out.innerHTML = '<p>Running…</p>';
  for (const region of REGIONS)
    for (const engine of ['canvas', 'gl']) {
      await pause();
      const spec = { ...base, region, shot: true };
      // The bench draws into document.body: give it the stage, then put the page back.
      const ui = document.getElementById('ui');
      ui.remove();
      let res;
      try {
        res = engine === 'gl'
          ? await globalThis.sketchGlBench({ ...spec, sceneScale })
          : globalThis.sketchBench(spec);
      } catch (e) {
        res = { ms: [NaN], error: String(e) };
      }
      document.body.replaceChildren(ui, stage);
      const [p50, p95, p99] = stats(res.ms);
      rows.push({ region, engine, p50, p95, p99, pixels: res.pixels, error: res.error });
      if (res.png) shots.push({ region, engine, png: res.png });
      out.innerHTML = '<p>Running… ' + rows.length + ' / ' + REGIONS.length * 2 + '</p>';
    }
  const f = (n) => Number.isFinite(n) ? n.toFixed(1) : '–';
  out.innerHTML =
    '<p>' + innerWidth + '×' + innerHeight + ' @' + devicePixelRatio + ', quality ' + quality +
    ', prototype scene ' + sceneScale * 100 + ' %. Milliseconds per painted frame.</p>' +
    '<table><tr><th>region</th><th>renderer</th><th>p50</th><th>p95</th><th>p99</th><th>pixels</th></tr>' +
    rows.map((r) => '<tr><td>' + r.region + '</td><td>' + (r.engine === 'gl' ? 'WebGL2' : 'Canvas 2D') +
      '</td><td>' + f(r.p50) + '</td><td>' + f(r.p95) + '</td><td>' + f(r.p99) + '</td><td>' +
      (r.pixels ?? '') + (r.error ? ' ' + r.error : '') + '</td></tr>').join('') +
    '</table>' + shots.map((s) => '<img alt="' + s.engine + ' ' + s.region + '" src="' + s.png + '">').join('');
};
</script>
</body>
</html>
`;
}
