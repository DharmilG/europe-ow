# packages/asset-lint

CI budget & style-lock checks. The gate every asset and pack must pass.

## Ownership

- Reads `assets/style-lock.json` (schema: `schemas/style-lock.schema.json`).
- Enforces: texel density bounds, tri budgets, palette/LUT whitelist,
  atlas registration (`requireRegisteredAtlas`), baked-AO-in-alpha,
  water/snow/rain parameter usage.
- Validates `.frpak.meta.json` sidecars, `.frtile` hook sanity
  (unit normals, nonzero flow dirs, reserved bits zero).

## Inputs / outputs

| Input                    | Source                  |
|--------------------------|-------------------------|
| Style-lock instance      | `assets/style-lock.json` |
| Schemas                  | `schemas/*.schema.json` |
| Assets & packs           | `assets/`, `packs/`     |

| Output                   | Consumer                |
|--------------------------|-------------------------|
| Lint report + exit code  | CI (`tools/ci/`), pre-commit |

## Non-goals

- No fixing, renaming, or re-packing assets — report only.
- No schema authorship: lint *consumes* `schemas/`, never edits it.

## Verification

```
node tools/scripts/validate-schemas.mjs   # schemas + instance presence
node packages/asset-lint/run.mjs          # once lint sources land
```

*(Scaffolding pass — sources land in a later step.)*
