// Fails when the production index.html holds markup the enforced Content-Security-Policy in
// firebase.json would block: inline <script> bodies (unless their sha256 is listed in script-src)
// and inline event handlers (onload=…). Angular's critical-CSS inlining, for instance, emits an
// inline script that swaps the stylesheet from media="print" to "all": blocked, the app renders
// unstyled. Run after `ng build --configuration production`.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const firebase = JSON.parse(readFileSync(resolve(root, 'firebase.json'), 'utf8'));
const indexHtml = readFileSync(resolve(root, firebase.hosting.public, 'index.html'), 'utf8');

const headers = firebase.hosting.headers.flatMap((h) => h.headers);
const csp = headers.find((h) => h.key === 'Content-Security-Policy')?.value;
const problems = [];
if (!csp) problems.push('firebase.json has no enforced Content-Security-Policy header');

const directive = (name) =>
  (csp ?? '')
    .split(';')
    .map((d) => d.trim().split(/\s+/))
    .find(([n]) => n === name)
    ?.slice(1) ?? [];
const scriptSrc = directive('script-src');
const allowsInline = scriptSrc.includes("'unsafe-inline'");

if (!allowsInline) {
  for (const [, attrs, body] of indexHtml.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\bsrc\s*=/i.test(attrs) || !body.trim()) continue;
    const hash = `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
    if (!scriptSrc.includes(hash)) {
      problems.push(`inline <script> not allowed by script-src (${hash}): ${body.slice(0, 80)}…`);
    }
  }
  for (const [handler] of indexHtml.matchAll(/<[^>]+\son[a-z]+\s*=\s*["'][^"']*["']/gi)) {
    problems.push(`inline event handler blocked by script-src: ${handler.slice(0, 120)}`);
  }
}

if (problems.length) {
  console.error('CSP check failed:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log('CSP check passed: index.html has no inline script the policy would block.');
