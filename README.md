# 雨上がりの路地

Three.js first-person walk through a narrow Japanese residential alley after rain, at magic hour.

## Run

```bash
python3 -m http.server 8080 --bind 127.0.0.1
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080).

Click the view to lock the mouse, then walk with **WASD**. Hold **Shift** to move a little faster.

Screenshot viewpoints (optional):

- `?shot=entrance`
- `?shot=mid`
- `?shot=puddle`
- `?shot=sky`
- `?shot=car`

## What is in the scene

- Curved residential alley with two-storey houses, kawara roofs, mortar and wood walls
- Block and timber fences, gate pillars, pots, AC units, gutters, U-ditches
- Concrete utility poles, transformers, crossing wires and service drops
- Garden trees overhanging the lane, a distant car with headlights
- Procedural wet asphalt, puddles, weathered mortar, wood, kawara, and concrete
- HDR pipeline: PMREM image-based lighting, light probe GI, planar wet-ground reflections, bounce lights, auto exposure, lens distortion, and film grain
