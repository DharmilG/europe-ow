# style-lock spec — asset budget & look constraints

Config file for `packages/asset-lint` (CI gate) and the renderer's state
systems.

**Sign-off (audit pass):** the single target instance path is
**`assets/style-lock.json`**. A minimal valid starter now exists there;
it is version-controlled and every budget change goes through review.

## Instance creation gate

`assets/style-lock.json` must exist and validate against
`style-lock.schema.json` before:

- any asset lands in `assets/kits|textures|audio`,
- `packages/asset-lint` runs in CI,
- `packages/worldgen` emits tiles or atlases.

Creation rules: bump `version` only when field semantics change (not when
budget values change); never delete `stateParams` keys — set them to inert
values (e.g. `maxAccum: 0`) instead. LUT ids referenced here must exist in
`assets/textures/` (starter references `retro-base` / `water-retro`, which
land with the first texture pass).

## Field semantics

- **texelDensity** — texels-per-meter bounds per surface class;
  `trimSheets` has its own density target. Lint fails assets outside
  [min, max] — no "one-off exceptions" without a schema change.
- **triBudgets** — hard caps per asset class (`building`, `prop`, `vehicle`,
  `crowdVat`) and per-tile LOD (`tileLod0/1/2`). Counts are per instance,
  not per scene.
- **palette** — whitelisted LUT ids (files in `assets/textures`),
  `maxColorsPerAtlas` for the retro look, optional Bayer dither pattern
  (`none|bayer4|bayer8`).
- **stateParams** — the *only* permitted knobs for weather/water state:
  - `water`: `opacity` [0..1], `waveAmplitudeMaxMeters` ≥ 0,
    `flowSpeedMax` ≥ 0, optional `lutId`.
  - `snow`: `accumulationRate` ≥ 0 (units/second of game time),
    `maxAccum` [0..1], `coverageBoost` [0..1] added to snow-affected
    (`mat_flags` bit 4) surfaces.
  - `rain`: `rateMax` ≥ 0, `wetnessGain` [0..1] applied to
    wetness-affected (`mat_flags` bit 3) surfaces, `particleBudget`
    GPU particle cap.
- **atlasRules** — `requireRegisteredAtlas` (no standalone albedos),
  `bakedAoInAlpha` (AO never computed at runtime), `maxAtlasSize`
  (power of two).

## Example

See `assets/style-lock.json` (committed starter, validated against the
schema). It pins: 8–64 texels/m, 32-color atlases, bayer4 dither, moderate
snow/rain budgets — a deliberate retro baseline, not a target.

## Rules

- Renderer shaders (`water.surface.wgsl`, `weather.particle.wgsl`) read these
  constants from a uniform buffer generated from `assets/style-lock.json` —
  no per-asset weather/water overrides anywhere.
- CI runs `packages/asset-lint` with this file; violations block merge.
- Changing budget numbers requires updating the paired spec and re-linting
  all assets in the same commit.
