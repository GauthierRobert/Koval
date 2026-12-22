# The grandma game's ride, in Godot

Godot 4.8 (GL Compatibility, the renderer it exports to the web) draws the home trainer's ride.
The app (`frontend/.../grandma-game`) keeps the road, the race, the workout and every number, and
hands them over; nothing of the game's rules is here.

The look aims at hand-painted animated films in the Miyazaki tradition: nature alive and everywhere,
muted greens told apart by warmth, warm light over cool shade, light through leaves, mist in the low
ground, wind, birds. Characters, places and buildings are our own.

## `live/`: what ships

| File | What it does |
| --- | --- |
| `live.gd` | Messages with the app, riders, camera, events, speech, banners, holding the frame rate |
| `scene.gd` | The country around the rider: road parts, woods by cells, meadows, water, sky, hours, shade |
| `road.gd` | The app's stretch of road laid on the ground, and the regions it crosses |
| `land.gd` | Heights around the road on a grid that slides with the ride, a little work a frame |
| `country.gd` | The 21 regions: colours, grass, relief, what grows |
| `flora.gd`, `props.gd` | Trees with limbs and crowns; animals, houses, stones, everything by the road |
| `shaders/country.gdshaderinc` | One land, one light, one film for all materials |

`builder.gd`, `paint.gd`, `rider.gd`, `ui.gd` and `shaders/` are shared with the valley. `web/` is the
page around the export (`bridge.js`: messages, unpacking the gzipped engine).

```bash
# Ride a recorded stretch without the app (a Course as JSON)
godot --path godot res://live/live.tscn -- --course=C:/tmp/alpine.json --hour=golden
godot --path godot res://live/live.tscn -- --course=… --shots=C:/tmp/shots --stops=200,900
godot --path godot res://live/live.tscn -- --course=… --free --frames=2000   # frame times
godot --path godot res://live/live.tscn -- --course=… --shots=… --stops=200 --near=50 --her --outfits=7   # a rider up close

# Build it into the app, from frontend/ (then commit public/ride3d)
node scripts/ride3d/export.mjs
```

The web export template: Editor > Manage Export Templates, or only `web_nothreads_release.zip` of the
official archive in `export_templates/4.8.stable`.

### Why frames cost the same

One pass a surface, no Godot lights. Meadows are fixed sets of tufts wrapped around the camera in the
vertex shader. Land, road and woods come a little each frame within a time budget. Shade is one
picture from above, taken again every 14 m. Everything a ride will meet is drawn once behind the
loading screen. If frames still run late, the picture shrinks a little, then the meadows thin.

Nothing cut out of a picture may be finer than a pixel, or it blinks as you ride: leaves and boughs are
baked pictures with mipmaps, drawn solid (`leaves`, `bough`) and then their outline alone, blended
(`*_edge`, `edge.gdshaderinc`). Alpha to coverage does nothing in the Compatibility renderer.

`shaders/space.gdshaderinc` matters: the Compatibility renderer does not convert colours for unshaded
materials, the others do.

## The valley: the first study

`main.tscn` is a closed 3 km lap with its own menus and maps, not part of the app. It also bakes what
`live/` reads (sky, leaves, noise) and the world's diorama for the start picker.

```bash
godot --path godot                      # ride it
godot --path godot -- --bake            # paint baked/ again (--bake=world; --bake=leaf4: leaves and boughs)
godot --path godot -- --try             # play its interface with real events
```

`data/world.json` comes from the TypeScript world (`data/export-world.ts`). Type: Averia Serif and Sans
Libre (SIL Open Font License, `fonts/OFL.txt`).
