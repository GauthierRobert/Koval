// node check.mjs <frontendDir> <wgslDir>: creates every WGSL module in WebGPU (headed Chromium), reports errors.
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import http from 'node:http';
const req = createRequire(process.argv[2] + '/package.json');
const { chromium } = req('playwright');
const dir = process.argv[3];
const mods = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.wgsl')).map((f) => ['/' + f, readFileSync(dir + '/' + f, 'utf8')]));
const server = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end('<!doctype html>'); }).listen(4792);
const b = await chromium.launch({ headless: false, args: ['--enable-unsafe-webgpu'] });
const p = await b.newPage();
await p.goto('http://localhost:4792/');
const res = await p.evaluate(async (mods) => {
  const ad = await navigator.gpu.requestAdapter();
  const dev = await ad.requestDevice();
  const out = [];
  for (const [n, code] of Object.entries(mods)) {
    const m = dev.createShaderModule({ code: 'diagnostic(off, derivative_uniformity);\n' + code });
    const info = await m.getCompilationInfo();
    const errs = info.messages.filter((x) => x.type === 'error').map((x) => `${x.lineNum}: ${x.message}`);
    out.push((errs.length ? 'FAIL ' : 'OK   ') + n + (errs.length ? '  ' + errs.slice(0, 2).join(' | ') : ''));
  }
  return out;
}, mods);
console.log(res.join('\n'));
await b.close(); server.close();
