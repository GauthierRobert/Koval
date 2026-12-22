#!/usr/bin/env node
// Prints the checks a change needs, derived from the files changed against a base ref
// (default origin/main, falling back to HEAD) plus uncommitted and untracked files.
// Commands mirror .github/workflows/ci.yml and native-check.yml. Never fails: the skill
// must load even outside a git repo.
import { execFileSync } from 'node:child_process';

const git = (...args) => {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

const requested = process.argv[2];
const base = [requested, 'origin/main', 'main', 'origin/dev', 'HEAD'].find((ref) => ref && git('rev-parse', '--verify', '--quiet', ref));
const mergeBase = (base && git('merge-base', base, 'HEAD')) || base || 'HEAD';
const files = [
  ...new Set(
    [git('diff', '--name-only', mergeBase), git('ls-files', '--others', '--exclude-standard')]
      .join('\n')
      .split('\n')
      .filter(Boolean),
  ),
].sort();

if (!files.length) {
  console.log(`No changes against ${base ?? 'HEAD'}. Nothing to verify.`);
  process.exit(0);
}

const any = (re) => files.some((f) => re.test(f));
const checks = [];
const add = (speed, name, cmd, why) => {
  const same = checks.find((c) => c.name === name);
  if (!same) return checks.push({ speed, name, cmd, why });
  if (speed === 'fast') same.speed = 'fast';
};

const backendMain = any(/^backend\/src\/main\//) || any(/^backend\/pom\.xml$/);
const backendTest = any(/^backend\/src\/test\//);
if (backendMain || backendTest) {
  add('fast', 'Backend compile', 'cd backend && mvn -q -DskipTests test-compile', 'Java sources or pom changed');
  const testClasses = files
    .filter((f) => /^backend\/src\/test\/.*Test\.java$/.test(f))
    .map((f) => f.split('/').pop().replace('.java', ''));
  if (testClasses.length) {
    add('fast', 'Changed backend tests', `cd backend && mvn test -Dtest='${testClasses.join(',')}'`, 'test classes changed (Docker needed for *IntegrationTest)');
  }
  if (any(/\/mcp\//)) add('fast', 'MCP guard-rail tests', "cd backend && mvn test -Dtest='Mcp*Test,ObservedToolCallbackTest'", 'MCP adapters changed');
  if (any(/prompts\/|\/notation\/|skills\/koval-(workout|plan)-text\//)) add('fast', 'Notation docs test', 'cd backend && mvn test -Dtest=NotationDocsTest', 'notation grammar, prompts or their skill copies changed');
  if (any(/ZoneUtils|default-zones/)) add('fast', 'Default zones sync', 'cd backend && mvn test -Dtest=DefaultZonesSyncTest', 'built-in zones changed');
  add('slow', 'Backend full suite', 'cd backend && mvn -B -ntp -Pcoverage test', 'what CI runs (Docker required)');
}
if (any(/NativeImageHints|META-INF\/native-image|\/mcp\/Mcp\w+Tools\.java|^backend\/Dockerfile$/) || files.some((f) => /^backend\/src\/main\/java\/.*\.java$/.test(f) && !git('ls-files', '--error-unmatch', f))) {
  add('slow', 'Native image', 'gh workflow run native-check.yml --ref "$(git branch --show-current)"  # or: docker build -f backend/Dockerfile --target builder .', 'reflection hints, tool adapters or new Java classes; ~20 min. Also audit with the reflect-config-auditor agent');
}

const frontendSrc = any(/^frontend\/(src|public)\//) || any(/^frontend\/(package\.json|angular\.json|tsconfig.*\.json)$/);
if (frontendSrc) {
  add('fast', 'Frontend deps', 'cd frontend && ([ -d node_modules ] || npm ci)', 'needed by every frontend check');
  add('fast', 'Type-check', 'cd frontend && node scripts/set-env.js && npx tsc -p tsconfig.app.json --noEmit', 'frontend sources changed');
  add('fast', 'ESLint', 'cd frontend && npm run lint', 'TS/HTML lint');
  if (any(/^frontend\/src\/.*\.(s?css)$/)) add('fast', 'Stylelint', 'cd frontend && npm run lint:styles', 'styles changed');
  const specs = files.filter((f) => /^frontend\/src\/.*\.spec\.ts$/.test(f)).map((f) => f.replace(/^frontend\//, ''));
  const touchedDirs = [...new Set(files.filter((f) => /^frontend\/src\/app\/.*\.ts$/.test(f)).map((f) => f.replace(/^frontend\//, '').replace(/\/[^/]+$/, '')))];
  const include = specs.length ? specs : touchedDirs.map((d) => `${d}/**/*.spec.ts`);
  if (include.length && include.length <= 8) {
    add('fast', 'Unit tests (changed areas)', `cd frontend && npx ng test --watch=false ${include.map((g) => `--include="${g}"`).join(' ')}`, 'specs next to the changed code');
    add('slow', 'Unit tests (all)', 'cd frontend && npx ng test --watch=false', 'what CI runs');
  } else if (include.length) {
    add('fast', 'Unit tests (all)', 'cd frontend && npx ng test --watch=false', `${include.length} areas changed: run the whole suite`);
  }
  add('slow', 'Production build + CSP', 'cd frontend && npx ng build --configuration production && node scripts/check-csp.mjs', 'CI build and CSP check');
  if (any(/^frontend\/src\/app\/(components|services|app\.routes)/)) {
    add('slow', 'UI smoke', 'cd frontend && npm run e2e:smoke -- --trace off', 'pages/services changed; add mock-api routes for new endpoints');
  }
}
if (any(/^frontend\/e2e-smoke\//)) add('fast', 'UI smoke', 'cd frontend && npm run e2e:smoke -- --trace off', 'smoke suite or mock API changed');

if (any(/^frontend\/public\/i18n\//)) {
  add('fast', 'i18n parity', `cd frontend && node -e "const f=(o,p='')=>Object.entries(o).flatMap(([k,v])=>typeof v==='object'?f(v,p+k+'.'):[p+k]);const k=l=>new Set(['','game/'].flatMap(d=>f(require('./public/i18n/'+d+l+'.json'))));const e=k('en'),r=k('fr');const d=[...[...e].filter(x=>!r.has(x)),...[...r].filter(x=>!e.has(x))];if(d.length){console.error(d);process.exit(1)}console.log('in sync',e.size)"`, 'locale files changed');
}
if (any(/^skills\//) || any(/\/mcp\/Mcp\w+Tools\.java$/)) add('fast', 'End-user skills lint', 'node skills/lint-skills.mjs', 'skills or MCP tool names changed');
if (any(/^openapi\//)) add('fast', 'OpenAPI lint', 'npx --yes @redocly/cli@2 lint --format=summary openapi/*.yaml', 'specs changed');
if (any(/Controller\.java$/) && !any(/^openapi\//)) add('fast', 'OpenAPI drift (manual)', 'compare the changed controllers with their spec in openapi/ (skill openapi-contract)', 'controllers changed but no spec did');
if (any(/^\.claude\//)) add('fast', 'Claude config', 'node -e "JSON.parse(require(\'fs\').readFileSync(\'.claude/settings.json\',\'utf8\'))" && for f in .claude/hooks/*.mjs; do node --check "$f"; done', '.claude/ changed');

console.log(`Base: ${base ?? 'HEAD'} (merge-base ${mergeBase.slice(0, 10)}) · ${files.length} changed file(s)`);
const shown = files.slice(0, 30);
console.log(shown.map((f) => `  - ${f}`).join('\n') + (files.length > 30 ? `\n  … +${files.length - 30} more` : ''));
console.log('\n| # | Speed | Check | Command | Why |\n|---|---|---|---|---|');
checks.forEach((c, i) => console.log(`| ${i + 1} | ${c.speed} | ${c.name} | \`${c.cmd.replaceAll('|', '\\|')}\` | ${c.why} |`));
if (!checks.length) console.log('| – | – | No automated check maps to these files | – | docs/config only: proofread |');
