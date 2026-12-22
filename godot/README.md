# The grandma game's ride, in Godot

Godot 4.8 (GL Compatibility, the renderer it exports to the web) draws the home trainer's ride.
The app (`frontend/.../grandma-game`) keeps the road, the race, the workout and every number, and
hands them over; nothing of the game's rules is here.

The look aims at hand-painted animated films in the Miyazaki tradition: nature alive and everywhere,
muted greens told apart by warmth, warm light over cool shade, light through leaves, mist in the low
ground, wind, birds. Characters, places and buildings are our own.

What makes that feeling, and where it lives here:

| Source of it | In the ride |
| --- | --- |
| *Ma*: room between two actions | Every minute or two, when nothing happens, the camera rises and leaves the riders small in the land (`_breathe` and `_camera` in `live.gd`) |
| Wind that moves everything | Gusts comb the grass, lift scarf and skirt, send leaves by; the app hears them too (`gust` message) |
| Gestures nobody asked for | Grandma puts her head down into a gust, looks back to see if you follow, waves you on; her cat looks about; birds fly up from the grass |
| Wonder, never explained | Islands in the sky, a colossus asleep by the road, a tree with lamps in it, small people who carry lights; an airship, whales, lantern fish or the moon hare pass by when nothing else happens (`wonders.gd`). They are of our own making |
| Lived-in places | Washing on the line, smoke, geraniums, a baker's awning, ivy (`town.gd`) |
| Characters drawn, not rendered | Two flat tones with a clean edge, the shade falling where the folds say (`shaders/figure`) |
| Nature in front of the music | In the app: `grandma-game/audio/ambience.ts`, a few bars of piano between long silences |

## `live/`: what ships

| File | What it does |
| --- | --- |
| `live.gd` | Messages with the app, riders, camera, events, speech, banners, holding the frame rate |
| `scene.gd` | The country around the rider: road parts, woods by cells, meadows, water, sky, hours, shade |
| `road.gd` | The app's stretch of road laid on the ground, and the regions it crosses |
| `land.gd` | Heights around the road on a grid that slides with the ride, a little work a frame |
| `country.gd` | The 21 regions: colours, grass, relief, what grows |
| `flora.gd`, `props.gd` | Trees with limbs and crowns; animals, stones, everything by the road |
| `wonders.gd`, `wonder_shapes.gd` | The eight wonders (and rings of carved stones): where they stand along the road (the same each time), who passes and when; their models. The app is told the first time each is met on a ride (`wonder` message) and keeps the rider's book of them |
| `town.gd` | The villages: five ways of building, near and far meshes, all made behind the loading screen |
| `shaders/country.gdshaderinc` | One land, one light, one film for all materials |

Before a ride `_prepare` (`live.gd`) makes every shape of the whole world, then the country around
the start, then draws each thing once, a little between two frames, and tells the app how far it is
(`progress`: `world`, `road`, `light`). A further stretch of the same road only adds its far end
(`Road.goes_on`); nothing already standing is built again.

`rider.gd` moves the two riders: they are sculpted offline by `sculpt/` (Node: soft volumes melted
together, skinned, with the shade of their own folds and their bones) into `baked/figures.bin`.

`builder.gd`, `paint.gd`, `rider.gd`, `ui.gd` and `shaders/` are shared with the valley. `web/` is the
page around the export (`bridge.js`: messages, unpacking the gzipped engine).

```bash
# Ride a recorded stretch without the app (a Course as JSON; data/export-courses.ts records them)
godot --path godot res://live/live.tscn -- --course=C:/tmp/alpine.json --hour=golden
godot --path godot res://live/live.tscn -- --course=… --shots=C:/tmp/shots --stops=200,900
godot --path godot res://live/live.tscn -- --course=… --free --frames=2000   # frame times
godot --path godot res://live/live.tscn -- --course=… --shots=… --stops=200 --near=50 --her --outfits=7   # a rider up close

# Things that come by themselves, at once: --gust --wave --dare --boost --calm --birds --stand
# The wonders: --slots says where they stand; --wonder=airship --age=12 --side=1 calls a visitor;
# --look=6,30 looks at the nearest one, at a height of 6 m from 30 m
godot --path godot res://live/live.tscn -- --course=… --shots=… --stops=2917 --look=0.75,3.4 --hour=dusk

# Model the riders again after changing sculpt/ (a minute)
node godot/sculpt/run.mjs

# Build it into the app, from frontend/ (then commit public/ride3d)
node scripts/ride3d/export.mjs

# Take the pictures of the ride's page again (public/assets/ride: start page, regions, wonders)
node scripts/ride3d/pictures.mjs            # or only some: pictures.mjs moon whales
```

The web export template: Editor > Manage Export Templates, or only `web_nothreads_release.zip` of the
official archive in `export_templates/4.8.stable`.

### Why frames cost the same

One pass a surface, no Godot lights. Meadows are fixed sets of tufts wrapped around the camera in the
vertex shader. Land, road and woods come a little each frame within a time budget. Shade is one
picture from above, taken again every 14 m. Everything a ride will meet is drawn once behind the
loading screen. If frames still run late, edges go from 8 samples to 4, then the picture shrinks a
little, then the meadows thin.

Nothing cut out of a picture may be finer than a pixel, or it blinks as you ride: far flowers grow, spokes
turn into a haze at speed, far crowns and meadows become one mass. To measure it, film a stretch with
`--write-movie x.png --fixed-fps 60` and again with `--ssaa=2`, and compare the two frame by frame
(a scale between 1 and 2 makes it worse, not better). Leaves and boughs are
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
