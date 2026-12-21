# Grandma game: solarpunk look (proof of concept)

A third look for the ride game's WebGL renderer, after a solarpunk illustration: bold ink
outlines on everything (ligne claire), crisp cel shadows in teal, lush sunlit greens, warm
limewashed walls, and the towns grown over: solar panel arrays or green roofs on the houses,
vines hanging from the eaves and climbing from the foot of the walls, with flowers in them.

![Today vs solarpunk](comparison.jpg)

## Try it

- In the game: add `?style=solarpunk` to the ride page, e.g. `/active-session?demo=1&style=solarpunk`.
- In the bench: `npm run bench:sketch -- --style=solarpunk --shots=out --screens=review --regions=toscana --goto=town --lead=40`.

The default look is unchanged.

## How it is built

- `GlDetail.style` gains `'solarpunk'`: the painted (anime) pipeline plus a `uPunk` uniform.
- Style pass (`ANIME_STYLE_FS`, `uPunk` branches): broader pen, outlines from object breaks,
  depth folds and colour edges (Sobel), heavy near and light far; hard teal cast shadows; the
  greens pushed to yellow-green and emerald; a clearer, cyan sky.
- Solid shader (`SOLID_FS`, house ids only): roofs get 1 x 1.6 m panels with alloy frames,
  white cell grid and sky sheen (70 %) or a flowered green roof; walls get a cream/ochre wash,
  lichen blotches and vine curtains in world space, so nothing swims as the camera moves.
- `gl-places.ts`: roof faces now carry their width (negative on a hip's trapezoid) so the
  panels sit inside them.

## Not done (if we go further)

- Real geometry: panels standing proud of the roof, rooftop gardens and planters, wind
  turbines, water towers, greenhouses; more climbers decided per house in `gl-places.ts`.
- Trees and far scenery are only re-inked, not repainted in the illustration's leafy style.
- Riders, HUD and loading screen are untouched; performance not measured on phones.
