# europe-retro-world — repo rules

Canonical policy for humans and agents. `AGENTS.md` mirrors this summary.

## 0. Sign-off decisions (audit pass — binding, do not relitigate)

1. `frpak.schema.json` validates `<pack>.frpak.meta.json` **sidecars only**;
   the binary header/chunk-table layout is documented in
   `schemas/frpak.spec.md`.
2. Money = integer minor units + ISO 4217 currency code, default `EUR`;
   save-delta `reason` enum is closed.
3. HUD surface = minimap + currency only, both toggleable in settings
   (`hudToggles` uses `additionalProperties: false`).
4. `mat_flags` bitmasks 0–7 and the floating-origin rebasing math in
   `schemas/frtile.spec.md` are normative.
5. `data/` is gitignored but kept present in clones by a committed
   `data/README.md` — `.gitkeep` workflow retired.
6. The single style-lock instance path is `assets/style-lock.json`
   (committed starter exists; creation gate in `schemas/style-lock.spec.md`).
7. `slices/strasbourg-market/index.html` was gated until the maintainer
   lifted the gate (2026-12-28, *"lift slice gate with demo wallet"*) as a
   **smoke-test host page only**. Stage 7 (2026-12-30, maintainer
   instruction) additionally approves: frpak manifest/payload fetch of the
   emitted fixture pack and the `building.surface.wgsl` footprint draw on
   that page. Stage 9 (2026-12-31) adds guarded orbit input (drag/wheel/
   reset, redraw-on-input only) and a read-only frint portal summary there.
   Stage 10 (2026-12-31) adds the bounded multi-tile range-planning
   contract (worldgen-side) and atlas-metadata status on that page.
   Stage 11 (2026-12-31) additionally approves wiring that planner into
   the page's pack fetch (validated 206 ranges, safe 200 fallback).
   Stage 12 (2026-12-31) approves binding the validated atlas metadata
   into the building pass on that page (explicit placeholder fallback;
   no real texture sampling until final art). Stage 13 (2026-12-31)
   exercises multi-chunk 206 range fetches end-to-end via the dev server
   (slice boot itself unchanged). Stage 14 (2026-12-31) replaces the 1x1
   placeholder with region-aware sampling of the committed procedural
   atlas texture on that page (final art still gated). Stages 15–19
   (2026-12-31) add the deterministic multi-tile pack helper, pure frint
   traversal/muffling evaluator, gesture-gated Web Audio muffling hook
   with one-shot door/portal preview controls below the canvas (HUD
   untouched), eviction budget planner, streaming session step helper,
   and save-delta snapshot validation test. Stage 20 (2026-12-31) groups
   source files into domain subfolders and moves unit tests into mirrored
   `tests/` folders across packages. Stage 21 (2026-12-31) adds a
   real-HTTP 206 multi-tile session integration test and aligns layout
   docs with Stage 20. Stage 22 (2026-12-31) adds a deterministic
   multi-tile manifest session helper, an opt-in save-delta snapshot
   preview control below the canvas (default `strasbourg-fix` boot and
   HUD untouched), and a non-blocking release-readiness check. Stage 23
   (2026-12-31) extracts stateful portal traversal/audio sync, adds
   bounded WASD/Arrow camera target panning (RAF-coalesced, no loop),
   and adds a deterministic market-stall purchase action reflected in
   the opt-in save-delta snapshot preview (default boot/HUD unchanged).
   Stage 24 (2026-12-31) syncs live portal and camera-pan readouts into
   existing status lines, adds a browser-safe opt-in multi-tile session
   step preview below the canvas, and adds save-delta transition tests
   across purchase, portal traversal, and overdraft rejection. Default
   slice load opens in full-viewport game mode (minimap + currency HUD
   and compact corner action bar); diagnostic readouts and the Status
   panel show under `?debug=1` (or `?view=debug`), with camera-relative
   WASD/Arrow panning. Stage 25 (2026-12-31) makes default game mode
   diegetic: removes the visible action bar in `mode-game`, moves the
   minimap to bottom-left, adds an `Esc` pause/menu overlay and
   `[E]`/`[F]` buy/eat bretzel prompts, binds WASD/Arrow keys on `window`
   with a typing guard, and adds an 8-building market courtyard fixture
   alongside `strasbourg-fix`. Stage 26 (2026-12-31) wires that 8-building
   courtyard mesh and a subtle plaza ground quad into the default WebGPU
   pass (preserving the `strasbourg-fix` HTTP 206 fetch) and renders
   courtyard stall/player markers inside the bottom-left minimap.
   Stage 27 (2026-12-31) diversifies courtyard building heights (1–5
   levels) with a warm-stone plaza quad, adds a deterministic player
   entity with circle-vs-AABB collision and avatar marker, gates
   `[E]`/`[F]`/`[Q]` buy/eat/sell prompts to stall proximity, and adds
   gesture-gated one-shot Web Audio cues. Stage 28 (2027-01-01) boots
   courtyard mode in grounded player POV with a typing-guarded `C`-key
   toggle to overview, and wires live in-place player avatar buffer
   updates plus `stepPlayer` sync on every movement redraw. Stage 29
   (2027-01-01) tunes `POV_ORBIT` framing and tightens the ortho near
   plane, adds deterministic sinusoidal walk bob while moving in `pov`
   mode, and adds subtle ambient lift plus twilight depth haze in
   `building.surface.wgsl`. Stage 30 (2027-01-01) upgrades `pov` mode
   to a true perspective street-level eye-height camera
   (`viewProjForMode`), adds a 4×4 cobblestone plaza grid with pitched
   terracotta roofs, stall awnings, and a central lantern pedestal, and
   adds flat-shaded sun/hemisphere lighting with twilight horizon fog.
   Stage 31 (2027-01-01) aligns all courtyard roofs and stall awnings to
   audited building bounds, expands `retro-base` with Alsatian regions
   (`plaster-cream`, `roof-terracotta`, `plaza-cobble`,
   `awning-striped`), guards transparent atlas texels in
   `building.surface.wgsl`, and moves POV spawn to `(4, -5)` facing
   azimuth `-145` down the open plaza lane.
   Stage 32 (2027-01-01) validates the preferred west-lane spawn
   `(-42, -16)` against all eight exact decoded AABBs and courtyard
   bounds, maps minimap markers in world coordinates, synchronizes
   collision-resolved camera targets, adds clamped pointer pitch and
   four-frame input-only yaw/pitch settling (Q/E outside stall reach,
   J/L also available), excludes the avatar from POV draws, and caps
   the central kiosk with a procedural terracotta roof.
   Stage 32 visual smoke check used headless Edge SwiftShader because
   the connected browser access host was unavailable. Stage 31 and
   Stage 32 captures show the clear west lane and roofed central kiosk;
   E/W/C input changed the camera target and view, with HTTP 206 and
   the 5-running / 4-pending status retained. GPU fallback reports
   3-running / 6-pending. No final art or runtime milestone is approved.
   Stage 33 (2027-01-01) adds held WASD/Arrow camera-relative velocity
   acceleration and damping, AABB sliding, speed-scaled walk bob,
   blur/visibility clearing and automatic idle RAF shutdown. Procedural
   lane-facing Alsatian facades and registered atlas signage distinguish
   Bretzel, Bakery, and Wine. The proximity-based preview trade session
   routes E/F/Q to item-specific stock, prices and feedback in the
   existing prompt and save-delta preview. Headless Edge verified both
   game/debug modes with HTTP 206, 479 mesh vertices, nine atlas regions,
   GPU status 5 running / 4 pending and fallback 3 running / 6 pending;
   a held-key walk followed by bakery purchase and sale kept the
   collision-resolved target synchronized and the save delta valid.
   Stage 34 (2027-01-01) adds Shift sprint (8 m/s versus 5 m/s walk),
   release/blur clearing, rapid idle settling and distance-driven heel
   compression, recovery, lateral sway and sprint FOV/pitch kick in POV.
   The synthetic Strasbourg-style 60 x 48 m square assumes 4 x 3 m
   stalls, minimum 4 m interior pedestrian lanes and 3.2 m storeys
   (3 to 5 storeys at the perimeter). Shared decoded centered building
   bounds drive collision, trade reach, minimap and roof placement.
   Registered procedural shutters, repeated timber/plaster bays,
   projecting stall counters, a kiosk lantern and denser cobbles supply
   street-scale depth; the overview avatar is human-height. The
   original strasbourg-fix HTTP 206 contract and HUD remain intact.
   Edge headless game/debug checks report 3183 vertices, 10 atlas
   regions, 5 running / 4 pending on SwiftShader and 3 running / 6
   pending on fallback. Live walk/sprint and C toggles retain HTTP
   206 and stop redraws after release.
   Stage 35 (2027-01-02) keeps the eight-building market fixture and
   adds an independently quantized three-building adjacent block across
   a synthetic 14 m canal. A 4 m near-quay paving strip, 6 m opposite
   quay and masonry retaining faces share the original ground datum.
   The optional depth-tested `world.surface.wgsl` canal entry points
   upload the four registered `water-retro` LUT colours. Flat triangles
   and static world-space tint bands suggest calm sky reflection;
   no geometric waves, clock input or autonomous redraws are added.
   The existing player preview uses radius-inset bounds on the shared
   near-land rectangle, preserves bank sliding and syncs the water and
   quay areas into the existing minimap. Both game/debug Edge dumps
   report HTTP 206, 11 buildings, 3957 mesh vertices, 10 atlas regions,
   5 running / 4 pending on SwiftShader and 3 running / 6 pending on
   fallback. A live held sprint reached the bank at x=39.6 m, slid
   along it and settled at redraw 162 after release; C toggles retained
   the same target and pass. The two HUD toggles and binding-free clear
   entry points are preserved.
   Stage 36 (2027-01-02) replaces the hard bank boundary with three-metre
   shallow shelves (0.38 m maximum water depth), sloped entry, 45%
   wading movement, resolved ground-height and water-state flags. Swept
   circle collision keeps the player out of the deep channel, with a
   four-metre-wide flush south bridge connecting both quays. The
   registered `water-ripple` region uses the four `water-retro` LUT
   colours for two tiled input-scrolled samples and shallow depth tint;
   flat water, placeholder fallback and idle RAF shutdown remain intact.
   Three shared street rectangles, curbs, sleepers and 1.435 m gauge
   twin tram rails connect the plaza and quays; facade bays, dark
   colombage, doors, shutters and subdivided roofs articulate all
   perimeter and adjacent buildings. The synthetic 60 x 48 m market and
   14 m canal retain their decoded footprints and the preferred spawn
   (-15, 2) has a six-metre unobstructed forward lane. The minimap uses
   the same metre bounds and a uniform north-up transform for 24
   scene areas and four markers including the wading player. Existing
   building status reports water texture mode without adding HUD toggles
   or changing counts. All four headless Edge game/debug dumps report
   HTTP 206, 11 buildings, 13403 mesh vertices, 11 atlas regions,
   SwiftShader 5 running / 4 pending and fallback 3 running / 6 pending.
   Live sprint reached the deep-channel limit (42.6, -13.6) wading,
   settled at redraw 167, and C toggled overview and POV. The player
   then crossed dry from (39.0, -27.1) to (57.0, -28.1); redraws
   settled at 361 with HTTP 206 and the same status counts.
   Stage 37 (2027-01-02) recesses the canal waterline 0.9 m below
   plaza grade, with vertical stone retaining walls, two 1.8 m
   sloped access bays, 2.05 m water depth over the shelves and
   3.2 m deep-channel water depth. The south bridge remains dry.
   The player preview derives submerged state from the resolved floor
   and 1.75 m eye height, preserves 45% movement drag, and shares
   actual eye position between projection and LUT-based submerged clear,
   surface underside tint and distance fog. Overview stays above water.
   Building/stall AABBs pad the decoded footprints by 0.22 m facade
   projection and 0.20 m near-plane clearance before the player radius;
   swept contact normals preserve tangential travel at corners. POV
   uses a 0.08 m near plane, 0.035 m maximum sway, 0.12 m maximum bob
   and a 110-degree horizontal FOV limit. Varied decoded roof bays,
   ridge axes/heights, eaves, closed gables, fascia, cornices, shopfront
   frames and stone sills reuse registered atlas materials within tile
   budgets. The existing minimap adds the two exact access rectangles
   to the shared transform (26 areas and four markers).
   All four Edge game/debug dumps report HTTP 206, 11 buildings,
   18229 mesh vertices, 11 atlas regions, SwiftShader 5 running /
   4 pending and fallback 3 running / 6 pending. Live wall contact
   held x=-19.2 while y advanced 3.2 to 3.8, settling at redraw 50;
   after reset, sprint reached submerged (42.6, -13.4) and idled
   at redraw 213. C toggled above-water overview and submerged POV at
   the same target. The two HUD toggles and input-only redraw contract
   are preserved.
   Stage 38 (2027-01-02) uses an unwrapped distance cadence with
   continuous periodic heel and recovery curves, speed damping on
   release, and no airborne gait. Space queues one dry jump edge with
   0.10 s coyote grace, 0.12 s jump buffer, 4.8 m/s impulse and
   14 m/s^2 gravity; resolved terrain/elevation drives water state,
   landing compression decays, and RAF only continues until settled.
   Roof soffits and fascia return to decoded walls, ridge caps conform
   to slopes, projecting cornices, door frames and sills have closed
   returns, and road, curb, sleeper and rail faces reach support grade.
   All registered atlas strips have an extruded one-texel inner gutter;
   decoded and procedural UVs and water sample guarded interior centers.
   The anti-peek padding and tile index/triangle budgets remain intact.
   A second north footbridge, independently quantized two-building
   secondary square, seated tram stop/shelter and extended rails bring
   the synthetic world to three linked blocks and 13 buildings. The
   shared map covers 31 areas and four markers. A proximity-gated
   secondary-hall hook evaluates the existing frint portal without
   moving the player. Three NPC schedule tables and two lane samples
   use a deterministic preview minute, advancing only on the opt-in
   debug step (15 minutes per click); no live actor runtime is approved.
   All four headless Edge game/debug dumps report HTTP 206, 40863 mesh
   vertices, 13 buildings, 11 atlas regions, SwiftShader 5 running /
   4 pending and fallback 3 running / 6 pending. Live jump traced
   peak 0.71 m and settled at redraw 23 after landing; a separate
   sprint reached submerged (42.6, -13.9), elevation -2.95 m, and
   stopped at redraw 188. C toggles kept the same target. Debug world
   step advanced minute 480 to 495 with redraw count zero. Existing
   minimap/currency toggles and input-only redraws remain intact.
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
   Still gated: em++ WASM sim loop, final art/LUT approval, live
   multi-tile .osm.pbf streaming, player rig, live NPC schedules/traffic
   and live portal traversal/audio runtime (see section 6).

## 1. Architecture

- C++ (Emscripten/WASM) simulation core owns: tick loop, schedules, portals,
  collision, streaming, OPFS persistence.
- The browser shell (`apps/web`) is a **thin** TypeScript + WebGPU layer:
  input forwarding, HUD, settings, draw submission. No simulation logic.
- **No React in the render loop.** No framework reconcilers inside per-frame
  code paths. HUD/settings are vanilla TS + CSS. A framework may only wrap
  the shell if it never touches per-frame state (currently: not used).

## 2. Folder layout (no numeric prefixes — ever)

```
.opencode/                Rules & agent config
apps/web/                 Vanilla TS + CSS shell
packages/engine-core/     C++ sim, portals, schedules, OPFS
packages/renderer-webgpu/ WGSL passes, water, weather, VAT crowds, HLOD
packages/worldgen/        GIS/OSM -> parametric kits, atlases, packager
packages/asset-lint/      CI budget & style-lock checks
slices/strasbourg-market/ Content slice (clean name, no numbers)
assets/kits/              Modular meshes/recipes (timber, roofs, stalls, cars)
assets/textures/          Atlases, trim sheets, weather masks
assets/audio/             Ambience, interior muffling, SFX
assets/style-lock.json    The single style-lock instance (see §5)
schemas/                  .schema.json + .spec.md pairs
tools/ci/  tools/scripts/ CI pipelines & dev scripts
data/                     Gitignored raw GIS & local packs (README committed)
```

- Adding a folder requires a rules.md edit in the same commit.
- Ban list: `01-*`, `v2-*`, `new-*`, `final-*`, `copy of …`.

## 3. Naming conventions (explicit role suffixes, no dump files)

| Kind   | Pattern                | Examples                                   |
|--------|------------------------|--------------------------------------------|
| TS     | `<domain>.<role>.ts`   | `hud.view.ts`, `wallet.store.ts`, `stream.worker.ts`, `clock.types.ts` |
| CSS    | `style.css` (per app/ slice) | `apps/web/style.css`                |
| C++    | `<domain>.<role>.h/.cpp` | `sim.sim.cpp`, `stream.stream.h`, `collision.sim.cpp`, `portal.types.h` |
| WGSL   | `<effect>.<stage>.wgsl`  | `water.surface.wgsl`, `weather.particle.wgsl` |
| Schema | `<name>.schema.json` + `<name>.spec.md` | `frpak.schema.json`, `frpak.spec.md` |

Forbidden: `utils.ts`, `helpers.cpp`, `misc.wgsl`, `everything.json`,
`temp*`, `backup*`. One role per file; split instead of dumping.
Full suffix→owner map: `schemas/naming-and-layout.spec.md`.

## 4. HUD rules

- HUD surface is exactly: **minimap + currency**, nothing else
  (sign-off #3).
- Both are **toggleable in settings**; state persists in the save delta
  (`schemas/save-delta.schema.json` → `hudToggles`,
  `additionalProperties: false`; absent keys default `true`).
- No dialogs, toasts, or overlays in the render loop; they mount on demand.

## 5. Style-lock rules

Assets must satisfy `assets/style-lock.json` (schema:
`schemas/style-lock.schema.json`) and pass `packages/asset-lint`:

- **Atlases:** textures belong to a registered atlas; no standalone albedo
  textures. Trim sheets share UV conventions.
- **Baked AO:** AO is baked into `color_ao.a` in tiles; no runtime AO maps.
- **Weather/water state:** driven only by `stateParams` (wetness, snow
  accumulation, rain rate); no per-asset weather hacks.
- Budgets: texel density bounds, tri budgets, palette/LUT constraints.
- `assets/style-lock.json` must exist before any asset, lint run, or
  worldgen output (creation gate: `schemas/style-lock.spec.md`).

## 6. Protected paths

- `slices/strasbourg-market/index.html` — gate **lifted as smoke-test host
  page only** (sign-off #7 addendum), extended by Stage 7 (2026-12-30) to
  the fixture-pack fetch + `building.surface.wgsl` footprint draw, and by
  Stage 9 (2026-12-31) to guarded orbit input + read-only frint summary,
  and Stage 10 (2026-12-31) to atlas-metadata status (no texture sampling).
  Stage 41 authorizes the Place Broglie/Grande Île modeling and procedural
  atlas work above. Final art, live traversal/audio runtime, C++-driven
  state and live .pbf streaming remain gated.
- `schemas/*.schema.json` — changes require updating the paired `.spec.md`
  and running `tools/scripts/validate-schemas.mjs`.
- Sign-off decisions in §0 change only with maintainer approval.

## 7. Ignored paths

`data/`, `packs/`, `dist/`, `build/` never enter git (exception: the
committed `data/README.md` placeholder per sign-off #5). Worldgen reads raw
GIS from `data/`, writes packs to `packs/`.

## 8. Before every commit

```
node tools/scripts/validate-schemas.mjs
```
