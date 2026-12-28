# slices/strasbourg-market

Content slice: Strasbourg market scene. Clean name, no numeric prefixes.

## Scope (planned)

- Market square: stalls (kit: `stalls`), surrounding timber buildings
  (kits: `timber`, `roofs`), parked cars (kit: `cars`).
- One enterable interior exercising `.frint` portals + audio muffling.
- Water hook demo (Ill river edge) and full weather state coverage.

## Gate — LIFTED (smoke test only)

The maintainer lifted the slice gate on 2026-12-28 with the instruction
*"lift slice gate with demo wallet"* (Step 4 follow-up). `index.html` now
exists as a **shell smoke test only**: it hosts the vanilla `apps/web`
bundle and renders the currency widget from a demo wallet
(`2350` minor units, EUR). Nothing else is in scope yet — OSM packs,
WebGPU rendering, final art, and the C++ core all remain future steps, and
the planned scene content below is still unbuilt.

Note: `.opencode/rules.md` §6 still describes this path as gated; updating
it is a separate follow-up (the maintainer's lift instruction above is the
authoritative record for this file).

## Inputs / outputs

| Input                       | Source                    |
|-----------------------------|---------------------------|
| Strasbourg OSM extract      | `data/osm/` (local, gitignored) |
| Kits, atlases, style-lock   | `assets/`                 |

| Output                      | Consumer                  |
|-----------------------------|---------------------------|
| Slice packs & tiles         | `packs/` via worldgen     |

## How to view the smoke test

```
npm run build:web   # bundles apps/web/src/main.ts -> dist/apps-web/main.js (gitignored)
```

Then serve the repo root with any static file server and open
`/slices/strasbourg-market/index.html`. Expect an (otherwise empty) `#app`
element with HUD dataset attributes and a `23.50 EUR` currency widget.

## Verification

```
npm run validate        # schemas + style-lock instance (ajv)
npm run typecheck       # strict tsc over apps/web + packages TS
npm test                # node:test package stubs
npm run check:fixture   # cross-package fixture-pack integration check
```

*(Scene content lands in later steps; index.html is a shell smoke test.)*
