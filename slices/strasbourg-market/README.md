# slices/strasbourg-market

Content slice: Strasbourg market scene. Clean name, no numeric prefixes.

## Scope (planned)

- Market square: stalls (kit: `stalls`), surrounding timber buildings
  (kits: `timber`, `roofs`), parked cars (kit: `cars`).
- One enterable interior exercising `.frint` portals + audio muffling.
- Water hook demo (Ill river edge) and full weather state coverage.

## Gate

**`index.html` must not be created yet** — protected path per
`.opencode/rules.md` §6. It stays gated until the maintainer explicitly
lifts the gate after the engine/renderer scaffolding lands. Nothing in this
folder should reference an `index.html` until then.

## Inputs / outputs

| Input                       | Source                    |
|-----------------------------|---------------------------|
| Strasbourg OSM extract      | `data/osm/` (local, gitignored) |
| Kits, atlases, style-lock   | `assets/`                 |

| Output                      | Consumer                  |
|-----------------------------|---------------------------|
| Slice packs & tiles         | `packs/` via worldgen     |

## Verification

```
node tools/scripts/validate-schemas.mjs
```

*(Scaffolding pass — content lands in a later step.)*
