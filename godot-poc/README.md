# Grandma ride: Godot proof of concept

How the home-trainer game's ride could look if Godot 4 drew it instead of the hand-written
WebGPU renderer in `frontend/.../grandma-game/gl/`. Nothing here is wired to the app: the
riders, the numbers and the race are simulated.

The look aims at hand-painted animated films in the Miyazaki tradition: gouache-like skies with
sculpted cumulus, few and muted greens, warm light and blue shade, brushed foliage, crisp
outlined figures over painted land. Characters, places and buildings are our own.

## The ride

A closed lap of 2 km around a lake: poppy meadow, cherry avenue, village, lakeside poplars,
bluebell wood, wheat with windmills and the great tree, lavender. Three small isles drift over
the lake. Keys: `C` changes camera, `H` hides the numbers, `Esc` quits.

## Why a frame always costs the same

- Nothing is created, loaded or freed during the ride: the valley is built at load.
- What is dear to compute is painted once by `--bake` into `baked/` (about 9 s): the clouds
  (thousands of lit puffs), the brushwork (a Kuwahara filter), the land's colours, and the sun's
  shadows (scenery laid flat along the sun, seen from above).
- One pass per surface: no Godot lights, no shadow maps, no post-processing. All materials share
  the light in `shaders/paint.gdshaderinc`.
- The grass is a fixed set of tufts that the vertex shader wraps around the camera; each tuft
  keeps its place in the world and takes the colour of the land under it.
- The whole lap is shown once behind the title, so no material is met for the first time later.

## Run

```bash
# Godot 4.8 (winget install GodotEngine.GodotEngine)
godot --path godot-poc                                        # ride
godot --path godot-poc -- --at=0.47 --cam=side                # start by the lake
godot --path godot-poc -- --shots=C:/tmp/tour                 # pictures of the whole lap
godot --path godot-poc -- --bake                              # paint baked/ again
godot --path godot-poc --disable-vsync -- --free --lap --frames=4000   # cost of a lap
```

After a change to `course.gd`, to the scenery's places or to a `bake_*` shader, run `--bake`.

## Files

`course.gd` the lane and the land; `scenery.gd` everything that stands still; `rider.gd` the two
riders; `builder.gd` small mesh kit; `paint.gd` baked maps and materials; `bake.gd` the bakes;
`main.gd` ride, cameras, measures; `hud.gd`, `title.gd` the interface.

`shaders/space.gdshaderinc` matters: the Compatibility renderer does not convert colours for
unshaded materials, the others do.

## What a real port would need

- The game's rules (`engine/`), world (`maps/world/`) and sounds are framework-free TypeScript:
  they would be rewritten in GDScript (C# does not export to the web in Godot 4); the world's
  roads and places can be exported to JSON. This lap is one valley, the game has 21 regions.
- Bluetooth (FTMS, ERG), the workout and the Angular page stay in the app: the Godot web build
  would run in an iframe or canvas and talk to them through `JavaScriptBridge`.
- A web export has not been tried: its frame rate and download size are still to be measured.
