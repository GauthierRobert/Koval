# Grandma ride: Godot proof of concept

A look at how the home-trainer game's ride could be drawn by Godot 4 instead of the
hand-written WebGPU renderer in `frontend/.../grandma-game/gl/`. Nothing here is wired to the
app: it only draws a ride, to judge the look and the frame rate.

What it shows:

- **Real grass**: every blade is geometry (a `MultiMesh` instance) at a seeded place in the
  world, so the meadow never slides with the rider. The blades bend from the tip under a slow
  breeze and broad gusts rolling across the field (`grass.gdshader`).
- Two-tone (toon) light on the land, trees, hills and riders, a procedural sky, fog for the
  distance, and real sun shadows.
- The road is built in 20 m chunks ahead of the riders and dropped behind them.

It uses the **GL Compatibility** renderer, the one Godot exports to the web (WebGL 2), so what
you see is what a browser build would draw.

## Run

```bash
# Godot 4.8 (winget install GodotEngine.GodotEngine)
godot --path godot-poc                      # open and ride
godot --path godot-poc -- --frames=600      # ride 600 frames, print mean and p95 frame time
godot --path godot-poc -- --frames=300 --shot=ride.png
godot -e --path godot-poc                   # the editor
```

## What a real port would need

- The game's rules (`engine/`), world (`maps/world/`) and sounds are framework-free
  TypeScript: they would be rewritten in GDScript (C# does not export to the web in Godot 4);
  the world's roads and places can be exported to JSON and read as they are.
- The renderer would be rebuilt with Godot nodes: roads from the world's polylines, regions'
  looks as materials, scenery as `MultiMesh`es.
- Bluetooth (FTMS, ERG), the workout and the Angular page stay in the app: the Godot web
  build would run in an iframe or canvas and talk to them through `JavaScriptBridge`.
- A first download of a few tens of MB (the engine's WebAssembly) instead of the current
  JavaScript chunk.
