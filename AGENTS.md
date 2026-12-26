# AGENTS.md — agent/ contributor ground rules

Full policy lives in [.opencode/rules.md](.opencode/rules.md). Summary:

1. **Do not create or touch `slices/strasbourg-market/index.html` yet.**
2. **No numeric folder prefixes** (`01-`, `02-` … are banned). Folders use
   explicit role names only.
3. **File naming — explicit role suffixes, no monolithic dumps:**
   - TypeScript: `<domain>.<role>.ts` — e.g. `hud.view.ts`, `settings.store.ts`,
     `stream.worker.ts`, `clock.types.ts`, plus plain `style.css`
   - C++: `<domain>.<role>.h/.cpp` — e.g. `sim.sim.cpp`, `stream.sim.h`,
     `collision.sim.cpp`, `portal.types.h`
   - WGSL: `<effect>.<stage>.wgsl` — e.g. `water.surface.wgsl`,
     `snow.particle.wgsl`
   - Schemas: `<name>.schema.json` + `<name>.spec.md` pair in `schemas/`
4. **No React (or any framework) in the render loop.** HUD/settings are
   vanilla TS + CSS. HUD surface = minimap + currency, both toggleable in
   settings. Nothing else on the HUD without a rule change.
5. **Style-lock is law** (atlases, baked AO, weather/water state): assets must
   pass `packages/asset-lint` budgets — texel density, tri budgets, palette/LUT,
   water/snow/rain parameters (`schemas/style-lock.schema.json`).
6. **`data/`, `packs/`, `dist/`, `build/` are gitignored** — never commit
   raw GIS, local packs, or build artifacts.
7. **Simulation lives in C++; the browser shell only renders and streams.**
   No game logic in TS beyond HUD state and input forwarding.
