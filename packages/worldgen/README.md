# packages/worldgen

GIS/OSM → parametric kits, texture atlases, and the `.frpak` packager.

## Ownership

- OSM/GIS parsing and filtering into kit instances.
- Parametric kit recipes (`assets/kits/*.recipe.json`): timber, roofs,
  stalls, cars.
- Atlas packing into `assets/textures/` (respecting style-lock texel
  density & palette).
- Packager: emits `.frpak` archives + `<pack>.frpak.meta.json` sidecars,
  `.frtile` tiles (quantization, rebasing origin), `.frint` graphs.

## Inputs / outputs

| Input                    | Source                  |
|--------------------------|-------------------------|
| Raw OSM/GIS extracts     | `data/` (gitignored; see `data/README.md`) |
| Style-lock budgets       | `assets/style-lock.json` |

| Output                   | Consumer                |
|--------------------------|-------------------------|
| `.frpak` + sidecars      | `packs/` → engine-core streaming |
| `.frtile` tiles          | engine-core / renderer-webgpu |
| `.frint` interiors       | engine-core sim         |
| Kit recipes & atlases    | `assets/` (committed)   |

## Non-goals

- No network fetches at build time without a documented script in
  `tools/scripts/` (offline-capable repo).
- No runtime world editing; worldgen is build-time only.
- Never commits anything under `data/` or `packs/`.

## Verification

```
node tools/scripts/validate-schemas.mjs   # emitted sidecars/tiles/interiors
node packages/worldgen/lint-output.mjs    # once packager lands
```

*(Scaffolding pass — sources land in a later step.)*
