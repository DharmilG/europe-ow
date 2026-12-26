# frint spec — portal-sector interior graph (.frint)

Interior visibility & audio graph for enterable buildings. Owned by
`packages/engine-core` (`portal.types.h`, `sim.sim.cpp` traversal), rendered
via portal clipping in `packages/renderer-webgpu`.

## Graph model

- **Sectors** are convex-ish rooms/volumes: AABB `bounds` + `floor` number +
  optional `tileRef` (geometry chunk in the parent `.frpak`).
- **Portals** connect exactly two sectors (`fromSector` → `toSector`);
  geometry is a center point + normal + 2D half-extents. `doorState` gates
  traversal; `oneWay` portals are legal but flagged by lint.

## Prefetch

- `radiusMeters` — stream sectors whose portal plane is within this radius
  of the camera.
- `maxSectors` — hard cap per interior to bound memory.
- `oppositeFacingOnly` — skip back-facing portals when prefetching.

## Audio zones

- Zone spans one or more sectors; `mufflingDb` attenuates exterior ambience
  (matches `assets/audio` interior muffling mixes).
- `occlusion`: `none` | `thin` (glass) | `solid` (wall) — maps to the C++
  sim's occlusion query. `reverbPreset` names an entry in `assets/audio`.

## Rules

- Portals must reference existing sector ids (validated in CI).
- Sectors form a connected graph per interior; disconnected graphs fail lint.
- Exterior world is implicit: a portal with `toSector` on another interior is
  expressed as two portals through a shared exterior sector.
