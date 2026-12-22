// Writes data/world.json for the map screen from the game's own world (TypeScript). From frontend/:
//   npx esbuild ../godot-poc/data/export-world.ts --bundle --platform=node --outfile=/tmp/w.cjs \
//     --alias:@g=./src/app/components/pages/live-session/grandma-game && node /tmp/w.cjs <out.json>
import { WORLD } from '@g/maps/world/world-map';
import { REGIONS, REGION_IDS } from '@g/maps/world/world-regions';
import { roadTrack } from '@g/maps/world/road-design';
import * as fs from 'node:fs';

const fr = JSON.parse(fs.readFileSync('public/i18n/game/fr.json', 'utf8'));
const say = (key: string) => key.split('.').reduce((o, k) => o?.[k], fr) ?? key;
const km = (m: number) => Math.round(m / 10) / 100;
const regionOf = new Map(WORLD.nodes.map((n) => [n.id, n.region]));

const roads = WORLD.roads.map((r) => {
  const t = roadTrack(r);
  const pts: number[] = [];
  const every = Math.max(1, Math.round(400 / t.step));
  for (let i = 0; i < t.count; i += every) pts.push(km(t.xs[i]), km(t.ys[i]));
  pts.push(km(t.xs[t.count - 1]), km(t.ys[t.count - 1]));
  return { from: r.from, to: r.to, km: km(t.length), climb: !!r.climb, pts };
});
const regions = REGION_IDS.map((id) => {
  const r = REGIONS[id];
  return {
    id,
    name: say(r.nameKey),
    text: say(r.descriptionKey),
    level: r.difficulty,
    dream: !!r.fantastic,
    ground: r.poster.ground,
    km: Math.round(roads.filter((o) => regionOf.get(o.from) === id).reduce((s, o) => s + o.km, 0)),
  };
});
const nodes = WORLD.nodes.map((n) => [n.id, km(n.x), km(n.y), n.z, n.region, n.name]);
fs.writeFileSync(process.argv[2], JSON.stringify({ regions, nodes, roads }));
console.log(regions.map((r) => `${r.name} (${r.km} km): ${r.text}`).join('\n'));
