// Records a stretch of road from the start of each region (a Course as JSON), to look at the live
// ride without the app (see --course in live/live.gd). Used by frontend/scripts/ride3d/pictures.mjs.
// From frontend/:
//   npx esbuild ../godot/data/export-courses.ts --bundle --platform=node --outfile=/tmp/c.cjs \
//     --alias:@g=./src/app/components/pages/live-session/grandma-game && node /tmp/c.cjs <out dir>
import { GameSession } from "@g/engine/game-session";
import { REGION_STARTS } from "@g/maps/world/world-starts";
import { RideCourse } from "@g/ride-course";
import * as fs from "node:fs";

const out = process.argv[2];
fs.mkdirSync(out, { recursive: true });
for (const [region, node] of Object.entries(REGION_STARTS)) {
  const session = new GameSession({ node, road: null }, 75, undefined, 3);
  const course = new RideCourse(() => ({ start: "DÉPART", lang: "fr" })).start(
    session,
  );
  const plain = JSON.stringify(course, (_, v) =>
    ArrayBuffer.isView(v) ? Array.from(v as never) : v,
  );
  fs.writeFileSync(`${out}/${region}.json`, plain);
}
