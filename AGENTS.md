# AGENTS.md — agent/ contributor ground rules

Full policy lives in [.opencode/rules.md](.opencode/rules.md). Summary:

1. **`slices/strasbourg-market/index.html` gate is LIFTED as a smoke-test
   host page only** (sign-off #7 addendum, maintainer 2026-12-28), extended
   by Stage 7 (maintainer 2026-12-30): fixture-pack manifest/payload fetch +
   `building.surface.wgsl` footprint draw; Stage 9 (maintainer
   2026-12-31): guarded orbit input + read-only frint portal summary; and
   Stage 10 (maintainer 2026-12-31): bounded multi-tile range-planning
   contract + atlas-metadata status (no texture sampling yet); Stage 11
   (maintainer 2026-12-31): that planner wired into the page's pack fetch
   (validated 206 ranges / safe 200 fallback); and Stage 12 (maintainer
   2026-12-31): validated atlas bound into the building pass with an
   explicit placeholder fallback (no real sampling until final art);
   Stage 13 (maintainer 2026-12-31): multi-chunk 206 range fetches
   exercised end-to-end via the dev server (slice boot unchanged);
   and Stage 14 (maintainer 2026-12-31): region-aware sampling of the
   committed procedural atlas texture replaces the 1x1 placeholder on
   that page (final art still gated); Stages 15–19 (2026-12-31):
   deterministic multi-tile pack helper, pure frint traversal/muffling
   evaluator, gesture-gated Web Audio preview + one-shot door/portal
   preview controls below the canvas (HUD untouched), eviction budget
   planner, streaming session step helper, and save-delta snapshot test;
   Stage 20 (2026-12-31): source grouped into domain subfolders and tests
   moved into mirrored `tests/` folders across packages; Stage 21
   (2026-12-31): real-HTTP 206 multi-tile session integration test and
   layout doc sync; Stage 22 (2026-12-31): deterministic multi-tile
   manifest session helper, opt-in save-delta snapshot preview control
   (default boot/HUD unchanged), and non-blocking release-readiness
   check; Stage 23 (2026-12-31): stateful portal preview session synced
   with Web Audio gain/cutoff, bounded WASD/Arrow camera target pan, and
   deterministic market-stall purchase wired to the opt-in save-delta
   snapshot preview (default boot/HUD unchanged); Stage 24 (2026-12-31):
   live portal/pan status line readouts, browser-safe opt-in multi-tile
   session step preview, and save-delta transition validation tests
   (default boot/HUD unchanged); default slice load now opens in
   full-viewport game mode with minimap + currency HUD and a compact
   corner action bar, while diagnostics and the Status panel show under
   `?debug=1` (or `?view=debug`), with camera-relative WASD/Arrow pan;
   Stage 25 (2026-12-31): diegetic game mode removes the visible action
   bar, moves minimap to bottom-left, adds an Esc menu overlay and
   `[E]`/`[F]` buy/eat bretzel prompts, binds WASD/Arrow keys on window
   with a typing guard, and adds an 8-building market courtyard fixture
   while preserving `strasbourg-fix`; Stage 26 (2026-12-31): wires the
   8-building courtyard mesh + plaza ground quad into the default
   WebGPU pass (`strasbourg-fix` still fetched over HTTP 206) and adds
   courtyard stall/player markers on the bottom-left minimap; Stage 27
   (2026-12-31): distinct 1–5 level courtyard heights and warm-stone
   plaza quad, deterministic player entity with circle-vs-AABB collision
   and pyramid avatar marker, proximity-gated `[E]`/`[F]`/`[Q]` buy/eat/
   sell prompts, and gesture-gated one-shot Web Audio cues; Stage 28
   (2027-01-01): grounded player POV default with `C`-key toggle to
   elevated overview (typing-guarded), and live in-place player avatar
   buffer updates + `stepPlayer` sync on movement; Stage 29 (2027-01-01):
   tuned `POV_ORBIT` framing + closer ortho near plane, sinusoidal walk
   bob while moving in `pov` mode, and subtle ambient lift + twilight
   depth haze in `building.surface.wgsl`; Stage 30 (2027-01-01): true
   perspective street-level `pov` camera (`viewProjForMode`, 1.75 m eye
   height), 4×4 cobblestone plaza grid, pitched terracotta roofs +
   colored stall awnings + central lantern pedestal, and flat-shaded
   sun/hemisphere lighting with twilight horizon fog in
   `building.surface.wgsl`; Stage 31 (2027-01-01): audited courtyard
   bounds with aligned roofs/awnings, Alsatian procedural atlas regions
   (`plaster-cream`, `roof-terracotta`, `plaza-cobble`,
   `awning-striped`), transparent-texel alpha guard in WGSL, and open
   market-lane POV spawn `(4, -5)` at azimuth `-145`; Stage 32
   (2027-01-01): validates the preferred west-lane spawn `(-42, -16)`
   against all eight exact decoded AABBs and courtyard bounds, maps
   minimap markers in world coordinates, synchronizes collision-resolved
   camera targets, adds clamped pointer pitch and four-frame input-only
   yaw/pitch settling (Q/E outside stall reach, J/L also available),
   excludes the avatar from POV draws, and caps the central kiosk with
   a procedural terracotta roof; Stage 33 (2027-01-01): held WASD/Arrow
   input accelerates and damps camera-relative velocity, slides against
   fixture AABBs, scales walk bob by resolved speed, and stops RAF at
   idle (clears on blur/visibility change). Procedural Alsatian stall
   facades and registered atlas signage distinguish Bretzel, Bakery,
   and Wine; a proximity-based preview session routes E/F/Q trades
   through item-specific stock, prices and feedback in the existing
   prompt and save-delta preview. Stage 34 (2027-01-01): Shift sprint
   targets 8 m/s (walk 5 m/s), with collision-resolved distance-driven
   heel dips, asymmetric recovery, alternating lateral sway, sprint
   FOV/pitch kick and rapid idle RAF shutdown. The synthetic 60 x 48 m
   market uses 4 x 3 m stalls, minimum 4 m interior lanes, 3.2 m storeys,
   and shared decoded bounds for collisions, trade reach, minimap and
   roofs. Procedural window shutters, timber/plaster bays, projecting
   counters, a kiosk lantern, denser cobbles and human-scale avatar
   improve street sightlines. Stage 35 (2027-01-02): the smoke scene
   keeps the eight market buildings and adds a three-building adjacent
   block across a 14 m canal, stone banks, a 4 m near-quay paving strip
   and 6 m opposite quay. The planar water path in
   `world.surface.wgsl` uploads the registered `water-retro` LUT and
   shares camera/depth with the building pass; static tint bands
   suggest calm sky reflection with no displacement or idle redraws.
   Player-circle bounds use the shared dry near-land rectangle and
   slide along the bank; the existing minimap projects water, both
   quays and bank proximity. HTTP 206, the two HUD toggles and
   non-looping idle behavior are preserved. Stage 36 (2027-01-02):
   three-metre wadeable shelves with sloped entry and speed damping,
   deep-channel circle collision, water-state and floor-height sync,
   and a flush south bridge permit dry crossing. The registered
   `water-ripple` atlas region uses `water-retro` colours for tiled,
   input-scrolled calm shading and shallow depth tint without displacement.
   Three street lanes, curbs, 1.435 m standard-gauge twin tram rails and
   sleepers connect market and quays. All perimeter and opposite-block
   facades use varied plaster, dark colombage, shutters and subdivided
   pitched roofs; the preferred spawn has a six-metre clear sightline.
   One north-up metre transform projects 24 scene areas (land, water,
   shelves, quays, roads, crossing, rail and 11 building footprints)
   and four markers on the existing minimap. HTTP 206, the two HUD
   toggles and input-only redraws remain intact. Stage 37 (2027-01-02):
   the canal is recessed 0.9 m below plaza grade with vertical masonry
   walls, two sloped access bays, 2.05 m submerged shelf depth and a
   deeper channel. The south crossing remains dry. The player and POV
   track submerged state; the shared eye calculation keeps bob on the
   correct side of the waterline and applies deep LUT tint/distance fog
   and a muted surface underside without geometric waves. Radius-expanded
   building/stall bounds reserve facade projection and near-plane
   clearance, swept contact normals preserve sliding, and bounded
   sway/bob/FOV prevent wall and corner peek-through. Alternating roof
   ridges, eaves, fascia, cornices and framed shopfronts strengthen
   the Strasbourg-style silhouettes; two access rectangles join the
   same minimap world transform (26 areas, four markers). HTTP 206,
   existing HUD toggles and non-looping idle behavior remain intact.
   Stage 38 (2027-01-02): unwrapped distance cadence, smooth periodic
   heel strikes and damped gait speed eliminate phase-reset hitches.
   Space is a dry-ground jump edge (0.10 s coyote grace, 0.12 s buffer,
   4.8 m/s impulse, 14 m/s^2 gravity); airborne gait is suppressed,
   landing compression decays and RAF stops when settled. Roof soffits,
   ridge caps, cornices, doors and sleepers have seated return faces;
   registered atlas regions extrude a one-texel gutter and sample
   guarded interior texel centers, including water. A north footbridge,
   two secondary houses and a tram platform/shelter extend the shared
   world frame to three connected blocks, 13 buildings and 31 minimap
   areas. A read-only proximity-gated frint hook and three NPC schedules
   plus two traffic/tram lane samples use an opt-in 15-minute debug
   preview step, with no autonomous clock, actor runtime or HUD toggle.
   Stage 39 (2027-01-02): held sprint intent and resolved travel speed
   drive damped lens and pitch across takeoff and landing, alternating
   strides soften gait, and idle animation settles to zero. Tests cover
   sprint/walk jumps, water entry, buffered Space, blur and visibility
   input clearing. Canonical flat face normals, world-distance fog and
   guarded atlas footprint taps stabilize facade shading. Two 2.6 m
   clear-width, 2.9 m deep entrance vestibules share padded collision,
   selected leaf draw ranges and exact map bounds; G toggles a door in
   reach when its swing envelope is clear. Optional save-delta door
   states preserve earlier snapshots. Stall spacing remains synthetic
   street-scale geometry; 33 minimap areas, four markers and the two
   HUD toggles remain in the shared world frame. The solid rear walls
   preserve the gated interior boundary and live traversal remains gated.
   Stage 40 (2027-01-02): all sampled atlas PNGs must have a registered
   isolated aligned 64-texel cell per region, two extruded gutter texels,
   and a two-texel source feature grid. Asset-lint checks every manifest
   and actual PNG pixel gutter/grid; runtime validates and uploads seven
   independently aligned box-filtered levels (0 through 6). Facade and
   water shaders use continuous explicit LOD blending with per-level
   texel-center clamps. Mixed-material frtile triangles cannot sample
   across cells; water detail is world anchored. Opposing tile edges
   agree for cobbles/ripples. Use strict depth testing, zero pipeline
   bias and physical 16 mm seating separation for projecting layers.
   Shared jamb, lintel and cap anchors penetrate their support planes;
   sealed plaster corners, partitioned roof returns and continuous plaza
   rows preserve the decoded plan, two G-key doors, optional snapshots,
   33 minimap areas, four markers and HTTP 206. G and Space require a
   fresh key edge; blur/visibility/reset clears held inputs and buffers.
   Tests cover variable-rate sprint/walk jumps, landing, both bank exits,
   submerged bridge-side barriers, ramp returns, overlapping boxes,
   both obstructed/clear door transitions and maximum-FOV near corners.
   Verification: 218 passed, zero failed, one em++-gated skip (219 tests).
   Four Edge default/debug fallback/SwiftShader dumps retain the Stage 39
   root attributes and 3/6 fallback, 5/4 SwiftShader status counts; mesh
   vertices change 41151 to 40911. Live sprint-jump reaches 0.71 m, with
   lens +5.48 degrees at takeoff, +7 at landing, and redraws settle at 33.
   West door opens at revision 1, refuses closure inside the vestibule,
   and closes after retreat at revision 2. Overview retains the strafe
   target. A live bank-edge jump enters submerged at (42.6, -14.4),
   elevation -2.95 m, then retreats to (39.3, -13.5) dry at grade.
   Player, camera and minimap water states agree. Final art review and
   perceptual testing on additional GPU hardware are part of the
   permanent-chat handoff.
   Stage 41 maintainer addendum (2027-01-03): freeze the synthetic
   `tile.market.fixture.mjs` and `strasbourg-fix` as regression/HTTP 206
   fixtures. Progressive real Grande Île modeling, beginning with Place
   Broglie, and authentic Strasbourg procedural atlas upgrades are now
   approved in the slice. The em++ WASM sim loop, live multi-tile .osm.pbf
   streaming, final external art/LUT sign-off, player rig, live NPC/traffic
   actors and live portal/audio runtime remain gated.
   Verified Stage 41 baseline: fixed WGS84 origin 48.585088 N, 7.750421 E,
   north-up ENU X east/Y north/Z elevation, 57-degree axis, 275 x 50 m
   square, 24 m promenade, 1.435 m tram gauge, 15 landmark/frontage
   proxies and 48 chalet shells. The offline local PBF check clipped and
   projected 118 building rings. The authored scene is a 1:1 reference
   model; GIS footprints are kept in gitignored offline reports.
   78627 static mesh vertices, 38203 triangles including both door leaf
   alternatives (38163 static triangles), 78765 canonical upload vertices;
   one static draw and two selected leaf draws, 23 atlas cells, 73 map
   areas and four markers. 232 passed, zero failed, one em++-gated skip
   (233 tests). Four Edge dumps: HTTP 206, fallback 3 running/6 pending,
   SwiftShader 5 running/4 pending, initial redraws zero. Live sprint,
   jump, release and overview preserve finite input-driven redraws.
   Beyond that, real slice content stays gated until separately approved:
   em++ WASM sim loop, final art/LUT approval, live multi-tile .osm.pbf
   streaming, player rig, live NPC/traffic and live portal/audio runtime.
2. **No numeric folder prefixes** (`01-`, `02-` … are banned). Folders use
   explicit role names only.
3. **File naming — explicit role suffixes, no monolithic dumps:**
   - TypeScript: `<domain>.<role>.ts` — e.g. `hud.view.ts`, `settings.store.ts`,
     `stream.worker.ts`, `clock.types.ts`, plus plain `style.css`
   - C++: `<domain>.<role>.h/.cpp` — e.g. `sim.sim.cpp`, `stream.stream.h`,
     `collision.sim.cpp`, `portal.types.h`
   - WGSL: `<effect>.<stage>.wgsl` — e.g. `water.surface.wgsl`,
     `snow.particle.wgsl`
   - Schemas: `<name>.schema.json` + `<name>.spec.md` pair in `schemas/`
4. **No React (or any framework) in the render loop.** HUD/settings are
   vanilla TS + CSS. HUD surface = minimap + currency, both toggleable in
   settings. Nothing else on the HUD without a rule change
   (sign-off decision #3).
5. **Style-lock is law** (atlases, baked AO, weather/water state): assets
   must pass `packages/asset-lint` budgets. Single instance:
   `assets/style-lock.json`, validated by `schemas/style-lock.schema.json`
   (sign-off decision #6).
6. **`data/`, `packs/`, `dist/`, `build/` are gitignored** — never commit
   raw GIS, local packs, or build artifacts. `data/` stays present in
   clones via its committed `README.md` (sign-off decision #5).
7. **Simulation lives in C++; the browser shell only renders and streams.**
   No game logic in TS beyond HUD state and input forwarding.
8. **Money is integer minor units + ISO 4217 (`EUR` default); closed
   `reason` enum** in save-delta (sign-off decision #2).
9. **frpak JSON Schemas validate sidecars only**; binary layout is
   documented in `schemas/frpak.spec.md` (sign-off decision #1).
10. **frtile bitmasks & rebasing math are normative** in
    `schemas/frtile.spec.md` (sign-off decision #4).

## Repo state (audit pass)

- Scaffolding complete: all dirs, rules, schemas, specs, validator in place.
- `node tools/scripts/validate-schemas.mjs` must pass before any commit.
- Git repo on `main`; latest scaffolding work may be uncommitted — check
  `git status` before assuming a clean tree.
- Engine, renderer and worldgen previews are implemented through Stage 41; runtime gates above remain binding.
