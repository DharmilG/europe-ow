# frint spec — portal-sector interior graph (.frint)

Interior visibility & audio graph for enterable buildings. Owned by
`packages/engine-core` (`portal.types.h`, `sim.sim.cpp` traversal), rendered
via portal clipping in `packages/renderer-webgpu`.

## Field semantics

- **`interiorId`** — stable lowercase id (`^[a-z0-9:._-]+$`), e.g.
  `strasbourg:maison-kammerzell`. Referenced by save-delta and streaming.
- **Sectors** — convex-ish rooms/volumes: AABB `bounds` (min/max, world
  meters, floating-origin local frame), `floor` number (0 = ground),
  optional `tileRef` chunk id (geometry in the parent `.frpak`).
- **Portals** — connect exactly two sectors (`fromSector` → `toSector`).
  Geometry: `center` point, unit `normal` (lint fails non-unit vectors),
  2D `halfExtent` `[width/2, height/2]` in the portal plane.
  - `doorState`: `open` (always traversable), `closed` (blocks sightline and
    audio fully), `animated` (sim drives traversal timing).
  - `oneWay: true` is legal but flagged by lint (must be justified in the
    slice notes).
- **`prefetch`** — `radiusMeters` around the camera plane distance;
  `maxSectors` hard cap per interior; `oppositeFacingOnly` skips
  back-facing portals.

## Audio zones

- Zone spans ≥1 sector; `mufflingDb` [0..60] attenuates exterior ambience
  (matches `assets/audio` interior muffling mixes). 0 dB is legal (open
  arcades) — lint warns below 3 dB inside fully enclosed sectors.
- `occlusion`: `none` | `thin` (glass) | `solid` (wall) — maps to the C++
  sim's occlusion query. `reverbPreset` names an entry in `assets/audio`;
  unknown presets fail lint.

## Examples

Two-room shop with a doorway and a window:

```json
{
  "magic": "FRNT", "version": 1,
  "interiorId": "strasbourg:test-shop",
  "sectors": [
    { "id": "front",  "bounds": { "min": [0,0,0],   "max": [6,3,5] }, "floor": 0 },
    { "id": "back",   "bounds": { "min": [6,0,0],   "max": [12,3,5] }, "floor": 0 }
  ],
  "portals": [
    { "id": "door-front", "fromSector": "front", "toSector": "back",
      "plane": { "center": [6,1.5,2.5], "normal": [1,0,0], "halfExtent": [1.0,1.5] },
      "doorState": "animated" }
  ],
  "prefetch": { "radiusMeters": 12, "maxSectors": 8, "oppositeFacingOnly": true },
  "audioZones": [
    { "id": "shop-muffle", "sectorIds": ["front","back"], "mufflingDb": 18,
      "occlusion": "solid", "reverbPreset": "small-room" }
  ]
}
```

## Rules & edge cases

- Portals must reference existing sector ids (validated in CI).
- Sectors form a connected graph per interior; disconnected graphs fail lint.
- Zero-area portals (`halfExtent` of 0 in either axis) fail lint.
- Overlapping sector AABBs sharing a portal are expected (foyers); overlap
  *without* a connecting portal fails lint.
- Exterior world is implicit: interiors connect through a shared exterior
  sector expressed as two portals (`fromSector` on each side). An exterior
  sector is any sector referenced by two interiors' portals.
- Sector count ≤ `maxSectors` must hold at author time; runtime prefetch may
  trim further.
