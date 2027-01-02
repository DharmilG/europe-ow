import { BROGLIE_SPAWN, BROGLIE_RAILS, BROGLIE_ROADS, BROGLIE_ORIGIN, BROGLIE_BEARING, BROGLIE_CHALETS } from '../../../packages/worldgen/src/tile/tile.broglie.fixture.mjs';
import { buildBroglieMesh } from '../../../packages/renderer-webgpu/src/buildings/render.broglie-mesh.js';
import { createBroglieMovement } from './shell/player.broglie.js';
import { createDoorSession } from './shell/door.session.js';
import { createWorldPreview } from './shell/world.preview.js';
import { MARKET_WORLD_BLOCKS, MARKET_WORLD_LINKS } from '../../../packages/worldgen/src/tile/tile.world.fixture.mjs';
// Step 4 minimal apps/web entrypoint.
// Vanilla TS only — no React, no framework, nothing per-frame here.
// This file intentionally does NOT reference slices/strasbourg-market/
// index.html (gate closed); it boots against any host page that provides
// an element with id="app" when the slice gate is eventually lifted.
import type { HudToggles, WalletView } from './shell/shell.types.js';
import { probeWebGpu, fallbackMessage } from '../../../packages/renderer-webgpu/src/core/render.device.mjs';
import type { DeviceProbeResult } from '../../../packages/renderer-webgpu/src/core/render.device.mjs';
import {
  CLEAR_PASS_NAME,
  createClearPass,
  drawClearPass,
} from '../../../packages/renderer-webgpu/src/core/render.clear-pass.js';
import { parsePackManifest, zstdDecoderAvailable } from '../../../packages/worldgen/src/pack/pack.read.mjs';
import { fetchPlannedChunks } from '../../../packages/worldgen/src/pack/pack.fetch.mjs';
import type { PackManifestSummary } from '../../../packages/worldgen/src/pack/pack.read.mjs';
import { buildRuntimeStatusRows, renderStatusPanel } from './ui/status.panel.js';
import {
  buildPreviewSaveDelta,
  formatSnapshotReadout,
  validateSaveDeltaShape,
} from './ui/snapshot.preview.js';
import {
  formatMarketPrompt,
  nearestMarketStall,
  BROGLIE_STALLS, MARKET_STALLS,
} from './ui/market.action.js';
import { createStallSession } from './shell/stall.session.js';
import { formatCameraPan, formatPortalStatusLine } from './ui/readout.format.js';
import {
  createMultiTilePreviewState,
  formatMultiTilePreview,
  stepMultiTilePreview,
} from './shell/multitile.preview.js';
import { resolveViewMode } from './shell/view.mode.js';
import type { SliceViewMode } from './shell/view.mode.js';
import { buildMarketCourtyardManifest, MARKET_QUAY, MARKET_SHALLOW_WIDTH, MARKET_ROADS, MARKET_RAILS } from '../../../packages/worldgen/src/tile/tile.market.fixture.mjs';
import { buildCourtyardMinimapMarkers, buildBroglieMinimapMarkers } from './ui/minimap.markers.js';
import {
  buildBuildingMesh,
  withAlsatianCourtyardProps,
  withCobblestonePlaza,
  withPlayerMarker,
  withMarketQuay,
  withMarketStreets,
  withMarketDoors,
} from '../../../packages/renderer-webgpu/src/buildings/render.building-mesh.js';
import type { FrtileManifestJson } from '../../../packages/renderer-webgpu/src/buildings/render.building-mesh.js';
import {
  BUILDING_PASS_NAME,
  createBuildingPass,
  drawBuildingPass,
  updatePlayerMarkerVertices,
} from '../../../packages/renderer-webgpu/src/buildings/render.building-pass.js';
import {
  clearPlayerInput,
  computeGait,
  computePlayerCameraGait,
  playerMotionActive,
  CANAL_COLLIDERS,
  COURTYARD_SPAWN,
  createPlayerState,
  CANAL_WALKABLE_BOUNDS,
  stepPlayer,
} from './shell/player.entity.js';
import { attachBuildingOrbitControls } from '../../../packages/renderer-webgpu/src/camera/render.orbit-controls.js';
import type { OrbitControlsHandle } from '../../../packages/renderer-webgpu/src/camera/render.orbit-controls.js';
import {
  createAtlasTexture,
  createAtlasTextureFromImage,
  createPlaceholderAtlasTexture,
  decodeAtlasImage,
  loadAtlasMetadata,
} from '../../../packages/renderer-webgpu/src/buildings/render.atlas.js';
import type { AtlasImageData, AtlasTextureMode, LoadedAtlas } from '../../../packages/renderer-webgpu/src/buildings/render.atlas.js';
import { STRASBOURG_PORTAL_FIXTURE } from '../../../packages/worldgen/src/interior/interior.fixture.mjs';
import { parsePortalFixture } from '../../../packages/worldgen/src/interior/interior.read.mjs';
import type { PortalFixtureSummary } from '../../../packages/worldgen/src/interior/interior.read.mjs';
import { evaluatePortalState, stepPortalTraversal } from '../../../packages/worldgen/src/interior/interior.traverse.mjs';
import type { PortalDoorState, PortalEvaluationState } from '../../../packages/worldgen/src/interior/interior.traverse.mjs';
import { createPortalAudioController } from './audio/audio.controller.js';
import type { PortalAudioSnapshot } from './audio/audio.controller.js';
import {
  createPortalPreviewState,
  setPortalPreviewDoor,
  traversePortalPreview,
} from './shell/portal.session.js';
import type { PortalPreviewState } from './shell/portal.session.js';

/** Resolve optional toggles to concrete HUD visibility (default: on). */
export function resolveHudToggles(partial: HudToggles = {}): Required<HudToggles> {
  return {
    minimap: partial.minimap ?? true,
    currency: partial.currency ?? true,
  };
}

/** Render integer minor units as "12.34 EUR" (save-delta wallet contract). */
export function formatCurrency(view: WalletView): string {
  return `${(view.balanceMinorUnits / 100).toFixed(2)} ${view.currency}`;
}

/**
 * Boot the shell chrome against a host element: records HUD visibility on
 * dataset attributes and, when a wallet is supplied, mounts the single
 * currency widget. No loop, no listeners — Step 5+ adds input/streaming.
 */
export function bootShell(
  root: HTMLElement,
  options: { hud?: HudToggles; wallet?: WalletView; useBroglie?:boolean } = {},
): Required<HudToggles> {
  const hud = resolveHudToggles(options.hud);
  root.dataset.hudMinimap = String(hud.minimap);
  root.dataset.hudCurrency = String(hud.currency);
  if (hud.minimap && !root.querySelector('.minimap-widget')) {
    const minimap = document.createElement('div');
    minimap.className = 'minimap-widget';
    minimap.setAttribute('aria-label', 'Minimap');
    renderMinimapMarkers(minimap, options.useBroglie?BROGLIE_SPAWN.x:0, options.useBroglie?BROGLIE_SPAWN.y:0, 'dry', options.useBroglie);
    root.appendChild(minimap);
  }
  if(hud.minimap && options.useBroglie){const minimap=root.querySelector<HTMLElement>('.minimap-widget');if(minimap)renderMinimapMarkers(minimap,BROGLIE_SPAWN.x,BROGLIE_SPAWN.y,'dry',true,BROGLIE_SPAWN.azimuthDeg);}
  if (hud.currency && options.wallet) {
    const widget = document.createElement('output');
    widget.className = 'currency-widget';
    widget.textContent = formatCurrency(options.wallet);
    root.appendChild(widget);
  }
  return hud;
}

/**
 * Step 5 (Option A): opt-in WebGPU probe. Host pages call this explicitly
 * (auto-boot below stays probe-free). Records the state on
 * `data-webgpu-state` and appends exactly one status line: the fallback
 * message when WebGPU is unavailable, or a ready note when it is.
 * Never throws — probeWebGpu reports failures as result state.
 */
export async function bootShellWithWebGpu(
  root: HTMLElement,
  options: { canvas?: HTMLCanvasElement | null } = {},
): Promise<DeviceProbeResult> {
  const gpu = (globalThis.navigator as unknown as { gpu?: GPU } | undefined)?.gpu;
  const result = await probeWebGpu(gpu);
  root.dataset.webgpuState = result.state;
  const fallback = fallbackMessage(result);
  const status = document.createElement('p');
  status.className = fallback ? 'webgpu-fallback' : 'webgpu-ready';
  status.textContent = fallback ?? 'WebGPU ready.';
  root.appendChild(status);
  if (!fallback && result.device) {
    const canvas = options.canvas ?? root.querySelector<HTMLCanvasElement>('canvas');
    if (canvas && gpu) {
      try {
        const context = canvas.getContext('webgpu');
        if (!context) throw new Error('webgpu canvas context unavailable');
        const format = gpu.getPreferredCanvasFormat();
        context.configure({ device: result.device, format, alphaMode: 'opaque' });
        drawClearPass(result.device, context, createClearPass(result.device, format));
        root.dataset.webgpuPass = CLEAR_PASS_NAME;
      } catch (error) {
        root.dataset.webgpuPass = 'failed';
        const message = error instanceof Error ? error.message : String(error);
        status.textContent += ` Clear pass failed: ${message}`;
      }
    }
  }
  return result;
}

/** Fetch + parse a .frpak.meta.json sidecar (read-only; throws on HTTP/parse errors). */
export async function loadPackManifest(url: string): Promise<PackManifestSummary> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${url}`);
  return parsePackManifest((await response.json()) as unknown);
}

/** Append a one-shot, read-only debug readout of a pack manifest. No loop. */
export function renderPackDebugStatus(
  root: HTMLElement,
  summary: PackManifestSummary,
): HTMLPreElement {
  const pre = document.createElement('pre');
  pre.className = 'pack-debug';
  const lines = [
    `pack: ${summary.packId} · chunks: ${summary.chunkCount} · bytes: ${summary.byteLength} · index@ ${summary.indexOffset}`,
    ...summary.chunks.map((c) => `  ${c.id} @${c.offset} (${c.sizeRaw}B, ${c.codec})`),
  ];
  pre.textContent = lines.join('\n');
  root.appendChild(pre);
  return pre;
}

/**
 * Boot the pack debug readout: fetch manifestUrl, render its summary, and
 * record data-pack-manifest. Failures degrade to a one-line note (never
 * throws) so the smoke page still explains itself when packs/ is absent.
 */
export async function bootPackDebug(
  root: HTMLElement,
  manifestUrl: string,
): Promise<PackManifestSummary | null> {
  try {
    const summary = await loadPackManifest(manifestUrl);
    renderPackDebugStatus(root, summary);
    root.dataset.packManifest = summary.packId;
    return summary;
  } catch (error) {
    const note = document.createElement('p');
    note.className = 'pack-debug-error';
    const message = error instanceof Error ? error.message : String(error);
    note.textContent = `Pack manifest unavailable (${message}) — run: npm run check:fixture`;
    root.appendChild(note);
    return null;
  }
}

const TILE_MANIFEST_CHUNK_ID = 'strasbourg:tile-manifest';

export interface PackSceneResult {
  packId: string;
  sceneName?:string;
  buildingCount: number;
  vertexCount: number;
  drew: boolean;
  zstdDecoded: boolean;
  orbitControls: OrbitControlsHandle | null;
  rangeCount: number;
  rangeStatus: string;
  atlasMode: AtlasTextureMode | null;
  waterMode?: 'textured' | 'palette-fallback' | 'skipped';
}

/** Fetch the .frpak binary and verify it matches the sidecar byteLength. */
export async function loadPackBinary(url: string, expectedBytes: number): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${url}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength !== expectedBytes) {
    throw new Error(`pack binary size mismatch: ${bytes.byteLength} != sidecar byteLength ${expectedBytes}`);
  }
  return bytes;
}

/**
 * Stage 7 smoke path: sidecar + binary -> tile-manifest chunk -> building
 * pass. Records data-pack-scene (ready|failed) and data-webgpu-pass
 * (building.surface.wgsl|failed). Never throws; every failure appends
 * exactly one explanatory line so the host page stays self-describing.
 */
function renderMinimapMarkers(container: HTMLElement, targetX: number, targetY: number, waterState: 'dry' | 'wading' | 'submerged' = 'dry', broglie=false, azimuthDeg=213): void {
  const snapshot = broglie ? buildBroglieMinimapMarkers(targetX,targetY,azimuthDeg) : buildCourtyardMinimapMarkers(targetX, targetY);
  // The static map is mounted once. Only the avatar dot changes on movement.
  const map=broglie?'broglie':'courtyard';
  if(container.dataset.map===map){
    const player=snapshot.markers.find(m=>m.kind==='player');const dot=container.querySelector<HTMLElement>('.minimap-dot-player');
    if(player&&dot){dot.style.left=`${player.nx*100}%`;dot.style.top=`${player.ny*100}%`;if(player.heading!==undefined)dot.style.setProperty('--heading',`${player.heading}deg`);}
    container.dataset.nearWaterBank=String(snapshot.nearWaterBank);container.dataset.playerWater=waterState;container.dataset.nearStall=String(snapshot.nearBretzelStall);return;
  }
  container.dataset.map=map;container.replaceChildren();
  for (const area of snapshot.areas) {
    const region = document.createElement('span');
    region.className = 'minimap-area minimap-area-' + area.kind;
    region.title = area.label;
    region.style.left = `${area.left * 100}%`;
    region.style.top = `${area.top * 100}%`;
    region.style.width = `${area.width * 100}%`;
    region.style.height = `${area.height * 100}%`;
    if(area.clipPath)region.style.clipPath=area.clipPath;
    container.appendChild(region);
  }
  container.dataset.nearWaterBank = String(snapshot.nearWaterBank);
  container.dataset.playerWater = waterState;
  for (const marker of snapshot.markers) {
    const dot = document.createElement('span');
    dot.className = `minimap-dot minimap-dot-${marker.kind}`;
    dot.title = marker.label;
    dot.style.left = `${marker.nx * 100}%`;
    dot.style.top = `${marker.ny * 100}%`;
    if(marker.heading!==undefined)dot.style.setProperty('--heading',`${marker.heading}deg`);
    container.appendChild(dot);
  }
  container.dataset.nearStall = String(snapshot.nearBretzelStall);
}

export async function bootPackScene(
  root: HTMLElement,
  options: {
    canvas?: HTMLCanvasElement | null;
    manifestUrl: string;
    binaryUrl: string;
    probe?: DeviceProbeResult | null;
    atlas?: LoadedAtlas | null;
    useCourtyard?: boolean;
    useBroglie?: boolean;
  },
): Promise<PackSceneResult | null> {
  const canvas = options.canvas ?? root.querySelector<HTMLCanvasElement>('canvas');
  try {
    const summary = await loadPackManifest(options.manifestUrl);
    const manifestChunk = summary.chunks.find((c) => c.id === TILE_MANIFEST_CHUNK_ID);
    if (!manifestChunk) {
      throw new Error(`pack has no ${TILE_MANIFEST_CHUNK_ID} chunk`);
    }
    const fetched = await fetchPlannedChunks({
      url: options.binaryUrl,
      summary,
      chunkIds: [TILE_MANIFEST_CHUNK_ID],
    });
    const manifestPayload = fetched.chunks.get(TILE_MANIFEST_CHUNK_ID);
    if (!manifestPayload) throw new Error('range fetch returned no tile-manifest payload');
    const rangeStatus = fetched.requests.map((r) => r.status).join(',');
    root.dataset.packRanges = String(fetched.plan.ranges.length);
    root.dataset.packRangeStatus = rangeStatus;
    const rangeSummary = `${fetched.plan.ranges.length} bounded range request(s) (HTTP ${rangeStatus})`;
    const manifest = JSON.parse(
      new TextDecoder().decode(manifestPayload),
    ) as FrtileManifestJson;
    const zstdDecoded = manifestChunk.codec === 'zstd';
    const broglie=options.useBroglie===true, playable=broglie||options.useCourtyard;
    const stalls=broglie?BROGLIE_STALLS:MARKET_STALLS;
    const sceneManifest = options.useCourtyard
      ? (buildMarketCourtyardManifest() as unknown as FrtileManifestJson)
      : manifest;
    root.dataset.sceneSource = broglie ? 'place-broglie-enu' : options.useCourtyard ? 'courtyard-8-quay-3-secondary-2' : 'strasbourg-fix';
    const spawnX = broglie?BROGLIE_SPAWN.x:options.useCourtyard ? COURTYARD_SPAWN.x : 0;
    const spawnY = broglie?BROGLIE_SPAWN.y:options.useCourtyard ? COURTYARD_SPAWN.y : 0;
    const spawnAz = broglie?BROGLIE_SPAWN.azimuthDeg:options.useCourtyard ? COURTYARD_SPAWN.azimuthDeg : -54;
    const publishStall = (x: number, y: number) => {
      const id = nearestMarketStall(x, y,stalls)?.id ?? '';
      if (root.dataset.activeStall === id) return;
      root.dataset.activeStall = id;
      root.dispatchEvent(new Event('stall-proximity'));
    };
    publishStall(spawnX, spawnY);
    const spawnMinimap = root.querySelector<HTMLElement>('.minimap-widget');
    if (spawnMinimap) renderMinimapMarkers(spawnMinimap, spawnX, spawnY,'dry',broglie,spawnAz);
    const rawMesh = buildBuildingMesh(sceneManifest, options.atlas?.summary);
    const baseWithPlaza = broglie?buildBroglieMesh():options.useCourtyard
      ? withMarketDoors(withMarketStreets(withMarketQuay(withAlsatianCourtyardProps(withCobblestonePlaza(rawMesh, 6, 12)), options.atlas?.summary)))
      : rawMesh;
    const avatarBaseVertex = baseWithPlaza.vertexCount;
    const mesh = playable
      ? withPlayerMarker(baseWithPlaza, spawnX, spawnY)
      : baseWithPlaza;
    root.dataset.packScene = 'ready';
    if(broglie){root.dataset.sceneVertices=String(baseWithPlaza.vertexCount);root.dataset.sceneTriangles=String(baseWithPlaza.indexCount/3);root.dataset.staticBatches='1';root.dataset.staticDraws='0';root.dataset.staticTriangles=String((baseWithPlaza.staticIndexCount??0)/3);root.dataset.doorDraws='0';root.dataset.broglieOrigin=`${BROGLIE_ORIGIN.lat},${BROGLIE_ORIGIN.lon}`;root.dataset.broglieBearing=String(BROGLIE_BEARING);root.dataset.chalets=String(BROGLIE_CHALETS.length);root.dataset.tramTracks=String(BROGLIE_RAILS.length);root.dataset.roadLanes=String(BROGLIE_ROADS.length);root.dataset.playerWater=root.dataset.cameraWater='dry';root.dataset.playerGrounded='true';root.dataset.playerElevation='0.12';root.dataset.sprintFov='0.00';}
    if (options.useCourtyard) {
      root.dataset.waterBank = String(MARKET_QUAY.water.minX);
      root.dataset.waterSurface = 'skipped';
      root.dataset.waterTexture = 'skipped';
      root.dataset.waterLut = 'water-retro';
      root.dataset.playerWater = 'dry';
      root.dataset.cameraWater = 'dry';
      root.dataset.playerGrounded = 'true';
      root.dataset.playerElevation = '0.00';
      root.dataset.sprintFov = '0.00';
      root.dataset.tramTracks = String(MARKET_RAILS.length);
      root.dataset.roadLanes = String(MARKET_ROADS.length);
    }

    const doors = playable ? createDoorSession(broglie) : null;
    const broglieMotion=broglie?createBroglieMovement(doors?.rawColliders()):null;
    const publishDoors = (x: number, y: number) => {
      if (!doors) return;
      if(root.dataset.doorRevision!==String(doors.revision)){
        const states=doors.snapshot();root.dataset.doorStates=JSON.stringify(states);root.dataset.doorCount=String(Object.keys(states).length);root.dataset.doorRevision=String(doors.revision);
      }
      const near = doors.nearest(x, y)?.id ?? '';
      if (root.dataset.nearDoor !== near) {
        root.dataset.nearDoor = near;
        root.dispatchEvent(new Event('door-proximity'));
      }
    };
    publishDoors(spawnX, spawnY);
    const worldPreview = options.useCourtyard ? createWorldPreview() : null;
    let worldX = spawnX, worldY = spawnY;
    let worldReadout: HTMLElement | null = null;
    const publishWorld = (x: number, y: number) => {
      if (!worldPreview || !worldReadout) return;
      worldX = x; worldY = y;
      const door = root.dataset.portalDoorState;
      const doorState = door === 'open' || door === 'closed' || door === 'animated' ? door : undefined;
      const frame = worldPreview.snapshot(x, y, doorState);
      root.dataset.worldBlocks = String(MARKET_WORLD_BLOCKS.length);
      root.dataset.worldLinks = String(MARKET_WORLD_LINKS.length);
      root.dataset.worldMinute = String(frame.minute);
      root.dataset.npcSchedules = String(frame.actors.length);
      root.dataset.trafficLanes = String(frame.lanes.length);
      root.dataset.worldInteriorHook = frame.hook.id;
      root.dataset.worldInteriorNear = String(frame.near);
      root.dataset.worldInteriorAllowed = String(frame.near && frame.transition.allowed);
      const text = `World preview ${frame.minute} min: ${frame.actors.map(actor => actor.id + ' ' + actor.activity).join(', ')}. ` +
        `${frame.lanes.map(lane => lane.id + ' ' + lane.at.x.toFixed(1) + ',' + lane.at.y.toFixed(1)).join('; ')}. ` +
        `Interior ${frame.hook.id} ${frame.near ? 'in reach' : 'out of reach'} (${frame.transition.reason}).`;
      if (worldReadout.textContent !== text) worldReadout.textContent = text;
    };
    if (worldPreview) {
      worldReadout = document.createElement('p');
      worldReadout.className = 'world-preview-readout';
      root.appendChild(worldReadout);
      const advance = document.createElement('button');
      advance.type = 'button';
      advance.className = 'world-preview-step';
      advance.textContent = 'Step world preview (15 min)';
      advance.addEventListener('click', () => { worldPreview.step(); publishWorld(worldX, worldY); });
      (root.querySelector('.action-bar') ?? root).appendChild(advance);
      publishWorld(spawnX, spawnY);
    }

    const gpu = (globalThis.navigator as unknown as { gpu?: GPU } | undefined)?.gpu;
    // Reuse the host page's probe when given — a second adapter request can
    // fail or race its timeout budget in headless/GPU-less environments.
    const probe = options.probe ?? (await probeWebGpu(gpu));
    if (!probe.device || fallbackMessage(probe)) {
      const status = document.createElement('p');
      status.className = 'pack-scene pack-scene-skipped';
      status.textContent =
        `Pack loaded (${broglie?'Place Broglie · ':''}${mesh.buildingCount} buildings, ${mesh.vertexCount} vertices) via ${rangeSummary} — GPU unavailable, footprint draw skipped.`;
      root.appendChild(status);
      return {
        packId: summary.packId,
        sceneName: broglie?'Place Broglie':undefined,
        buildingCount: mesh.buildingCount,
        vertexCount: mesh.vertexCount,
        drew: false,
        zstdDecoded,
        orbitControls: null,
        rangeCount: fetched.plan.ranges.length,
        rangeStatus,
        atlasMode: null,
        waterMode: options.useCourtyard ? 'skipped' : undefined,
      };
    }

    const device = probe.device;
    const format = gpu!.getPreferredCanvasFormat();
    const context = canvas?.getContext('webgpu');
    if (!context) throw new Error('webgpu canvas context unavailable');
    context.configure({ device, format, alphaMode: 'opaque' });
    const atlasBinding = options.atlas?.image
      ? createAtlasTextureFromImage(device, options.atlas.summary, options.atlas.image)
      : options.atlas
        ? createAtlasTexture(device, options.atlas.summary)
        : createPlaceholderAtlasTexture(device);
    root.dataset.atlasMode = atlasBinding.mode;
    const waterSurface = options.useCourtyard
      ? { ...MARKET_QUAY.water, shallowWidth: MARKET_SHALLOW_WIDTH, z: -mesh.halfExtentMeters[2] - MARKET_QUAY.water.dropMeters }
      : undefined;
    const pass = createBuildingPass(device, format, mesh, atlasBinding, waterSurface);
    const initialViewMode = playable ? 'pov' : 'overview';
    drawBuildingPass(
      device,
      context,
      pass,
      playable ? { azimuthDeg: spawnAz, targetX: spawnX, targetY: spawnY, groundOffset:broglie?.12:0 } : null,
      initialViewMode,
    );
    root.dataset.webgpuPass = BUILDING_PASS_NAME;
    if(broglie){root.dataset.staticDraws='1';root.dataset.doorDraws=String(baseWithPlaza.doorRanges?.length??0);}
    if (waterSurface) root.dataset.waterSurface = 'calm';
    if (waterSurface) root.dataset.waterTexture = atlasBinding.mode === 'image' ? 'water-ripple' : 'palette-fallback';
    root.dataset.cameraMode = initialViewMode;

    const status = document.createElement('p');
    status.className = 'pack-scene pack-scene-ready';
    const scenePrefix = `${broglie?'Place Broglie · ':''}${mesh.buildingCount} buildings · ${mesh.vertexCount} vertices drawn via ${BUILDING_PASS_NAME} (pack ${summary.packId}, ${rangeSummary}; atlas ${atlasBinding.mode}).${waterSurface ? ' Calm canal (water-retro).' : ''}`;
    const sceneHint = 'Drag to orbit · wheel to zoom · WASD/Arrows move \u00b7 Shift sprint · Space jump · C toggle POV/overview · double-click or R resets.';
    const renderSceneStatus = (panText: string, mode = 'overview') => {
      status.textContent = `${scenePrefix} ${panText} · view ${mode}. ${sceneHint}`;
    };
    renderSceneStatus(formatCameraPan({ targetX: spawnX, targetY: spawnY }), initialViewMode);

    const spawnPlayer=()=>{const p=createPlayerState(spawnX,spawnY);if(broglie)p.elevation=p.groundOffset=.12;return p;};
    let player = spawnPlayer();
    let orbitControls: OrbitControlsHandle | null = null;
    if (canvas) {
      orbitControls = attachBuildingOrbitControls(canvas, (orbit, viewMode, dt, jumpPressed, sprintIntent) => {
        try {
          let gait = computeGait(0, 0, viewMode);
          if (playable) {
            if(broglieMotion)broglieMotion.step(player,(orbit.targetX??0)-player.x,(orbit.targetY??0)-player.y,dt,jumpPressed,sprintIntent);
            else {const moved = stepPlayer(player, {
              dx: (orbit.targetX ?? 0) - player.x,
              dy: (orbit.targetY ?? 0) - player.y,
              bounds: CANAL_WALKABLE_BOUNDS,
              canal: true,
              colliders: [...CANAL_COLLIDERS, ...(doors?.colliders() ?? [])],
              dt, jumpPressed, sprintIntent,
            });
            player = moved.state;}
            root.dataset.playerWater = player.submerged ? 'submerged' : player.inWater ? 'wading' : 'dry';
            root.dataset.cameraWater = viewMode === 'pov' ? root.dataset.playerWater : 'dry';
            root.dataset.playerGrounded = String(player.grounded);
            root.dataset.playerElevation = player.elevation.toFixed(2);
            gait = computePlayerCameraGait(player, viewMode);
            root.dataset.sprintFov = gait.sprintFovDeg.toFixed(2);
            updatePlayerMarkerVertices(
              device,
              pass,
              avatarBaseVertex,
              player.x,
              player.y,
              -mesh.halfExtentMeters[2] + 0.05 + player.elevation,
            );
          }
          const resolvedOrbit = playable ? { ...orbit, targetX: player.x, targetY: player.y, groundOffset: player.elevation, waterlineOffset: player.inWater ? -MARKET_QUAY.water.dropMeters : undefined, ...gait } : orbit;
          drawBuildingPass(device, context, pass, resolvedOrbit, viewMode);
          root.dataset.orbitRedraws = String(orbitControls?.redrawCount ?? 0);
          root.dataset.orbitTarget = `${player.x.toFixed(1)},${player.y.toFixed(1)}`;
          root.dataset.cameraMode = viewMode;
          const minimap = root.querySelector<HTMLElement>('.minimap-widget');
          if (minimap) renderMinimapMarkers(minimap, player.x, player.y, player.submerged ? 'submerged' : player.inWater ? 'wading' : 'dry',broglie,orbit.azimuthDeg);
          publishStall(player.x, player.y);
          publishDoors(player.x, player.y);
          publishWorld(player.x, player.y);
          renderSceneStatus(formatCameraPan({ targetX: player.x, targetY: player.y }), viewMode);
          if (playable) return { targetX: player.x, targetY: player.y, continueAnimation: playerMotionActive(player) };
        } catch {
          root.dataset.webgpuPass = 'failed';
        }
      }, {
        initialViewMode,
        initialOrbit: playable ? { azimuthDeg: spawnAz, targetX: spawnX, targetY: spawnY, groundOffset:broglie?.12:0 } : null,
        canYawWithTradeKeys: () => !nearestMarketStall(player.x, player.y,stalls),
        onClearInput: () => { player = clearPlayerInput(player); },
        onReset: () => { player = spawnPlayer(); },
        onDoorToggle: () => {
          if (root.dataset.menuOpen === 'true' || !doors || !player.grounded || !doors.toggle(player.x, player.y, player.radius)) return;
          broglieMotion?.setDoors(doors.rawColliders());
          pass.openDoors = new Set(Object.entries(doors.snapshot()).filter(([, state]) => state === 'open').map(([id]) => id));
          publishDoors(player.x, player.y);
          root.dispatchEvent(new Event('door-change'));
          orbitControls?.pan(0, 0);
        },
      });
      root.dataset.orbitRedraws = '0';
      root.dataset.orbitTarget = `${spawnX},${spawnY}`;
      const minimapInit = root.querySelector<HTMLElement>('.minimap-widget');
      if (minimapInit) renderMinimapMarkers(minimapInit, spawnX, spawnY,'dry',broglie,spawnAz);
    }

    root.appendChild(status);
    return {
      packId: summary.packId,
      sceneName: broglie?'Place Broglie':undefined,
      buildingCount: mesh.buildingCount,
      vertexCount: mesh.vertexCount,
      drew: true,
      zstdDecoded,
      orbitControls,
      rangeCount: fetched.plan.ranges.length,
      rangeStatus,
      atlasMode: atlasBinding.mode,
      waterMode: waterSurface ? (atlasBinding.mode === 'image' ? 'textured' : 'palette-fallback') : undefined,
    };
  } catch (error) {
    root.dataset.packScene = 'failed';
    const note = document.createElement('p');
    note.className = 'pack-scene pack-scene-error';
    const message = error instanceof Error ? error.message : String(error);
    note.textContent = `Pack scene unavailable (${message}) — run: npm run check:fixture`;
    root.appendChild(note);
    return null;
  }
}

export function loadPortalFixtureSummary(): PortalFixtureSummary {
  return parsePortalFixture(STRASBOURG_PORTAL_FIXTURE);
}

/** One-shot read-only frint summary line; never throws. */
export function bootPortalDebug(root: HTMLElement): PortalFixtureSummary | null {
  try {
    const summary = loadPortalFixtureSummary();
    const state = evaluatePortalState(summary);
    root.dataset.portalInterior = summary.interiorId;
    root.dataset.portalSector = state.activeSectorId;
    root.dataset.portalMufflingDb = String(state.audio.effectiveDb);
    root.dataset.portalGain = String(state.audio.gain);
    const note = document.createElement('p');
    note.className = 'portal-debug';
    note.textContent = `frint ${summary.interiorId} · ${summary.sectorCount} sectors · ${summary.portalCount} portal(s) · ${summary.audioZoneCount} audio zone(s) · sector ${state.activeSectorId} · muffling ${state.audio.effectiveDb}dB (gain ${state.audio.gain})${summary.graphConnected ? '' : ' · graph disconnected'} (traversal/audio pending)`;
    root.appendChild(note);
    return summary;
  } catch (error) {
    const note = document.createElement('p');
    note.className = 'portal-debug-error';
    const message = error instanceof Error ? error.message : String(error);
    note.textContent = `Portal fixture unavailable (${message})`;
    root.appendChild(note);
    return null;
  }
}

function writeAudioAttributes(root: HTMLElement, snapshot: PortalAudioSnapshot): void {
  root.dataset.audioState = snapshot.state;
  root.dataset.audioMuted = String(snapshot.muted);
  root.dataset.audioGain = String(snapshot.gain);
  root.dataset.audioCutoffHz = String(snapshot.cutoffHz);
}

function formatAudioSummary(snapshot: PortalAudioSnapshot): string {
  const mode = snapshot.state === 'idle'
    ? 'idle · muted (user gesture required)'
    : snapshot.state === 'ready'
      ? `ready · ${snapshot.muted ? 'muted' : 'active'}`
      : 'unavailable';
  return `audio ${mode} · gain ${snapshot.gain} · cutoff ${snapshot.cutoffHz}Hz`;
}

export function bootPortalAudio(
  root: HTMLElement,
  portalSummary: PortalFixtureSummary | null,
): PortalAudioSnapshot | null {
  if (!portalSummary) return null;
  let portalState: PortalPreviewState = createPortalPreviewState(portalSummary);
  const controller = createPortalAudioController(portalState.audio);
  const initial = controller.getState();
  writeAudioAttributes(root, initial);
  root.dataset.portalDoorState = portalState.doorState;

  let lastStatus = portalState.portalId
    ? `sector ${portalState.activeSectorId} · door ${portalState.doorState}`
    : `sector ${portalState.activeSectorId}`;
  const line = document.createElement('p');
  line.className = 'audio-debug';
  const renderLine = (snapshot: PortalAudioSnapshot) => {
    line.textContent = `${formatAudioSummary(snapshot)} · ${lastStatus}`;
  };
  renderLine(initial);

  const controls = document.createElement('div');
  controls.className = 'portal-audio-preview';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'audio-unlock';
  button.textContent = 'Enable audio';
  button.addEventListener('click', () => {
    void controller.unlock().then((next) => {
      writeAudioAttributes(root, next);
      renderLine(next);
      button.disabled = next.state === 'ready' || next.state === 'unavailable';
    });
  });
  controls.appendChild(button);

  if (portalState.portalId) {
    const syncPreview = (nextState: PortalPreviewState) => {
      portalState = nextState;
      const next = controller.applyMuffling(portalState.audio);
      writeAudioAttributes(root, next);
      root.dataset.portalSector = portalState.activeSectorId;
      root.dataset.portalDoorState = portalState.doorState;
      root.dataset.portalMufflingDb = String(portalState.audio.effectiveDb);
      root.dataset.portalGain = String(portalState.audio.gain);
      const status = portalState.allowed
        ? `sector ${portalState.activeSectorId}`
        : `blocked (${portalState.lastReason})`;
      lastStatus = `${status} · door ${portalState.doorState}`;
      const portalLine = root.querySelector<HTMLElement>('.portal-debug');
      if (portalLine) portalLine.textContent = formatPortalStatusLine(portalSummary, portalState);
      renderLine(next);
    };

    const doorSelect = document.createElement('select');
    doorSelect.className = 'portal-door-select';
    doorSelect.setAttribute('aria-label', 'Door state preview');
    for (const value of ['open', 'animated', 'closed'] as const) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      option.selected = value === portalState.doorState;
      doorSelect.appendChild(option);
    }
    doorSelect.addEventListener('change', () => {
      syncPreview(setPortalPreviewDoor(portalSummary, portalState, doorSelect.value as PortalDoorState));
    });

    const stepButton = document.createElement('button');
    stepButton.type = 'button';
    stepButton.className = 'portal-step-button';
    stepButton.textContent = 'Traverse portal';
    stepButton.addEventListener('click', () => {
      syncPreview(traversePortalPreview(portalSummary, portalState));
    });

    controls.appendChild(doorSelect);
    controls.appendChild(stepButton);
  }

  const actionBar = root.querySelector<HTMLElement>('.action-bar') ?? root;
  root.appendChild(line);
  actionBar.appendChild(controls);
  return initial;
}

export function bootSnapshotPreview(
  root: HTMLElement,
  options: {
    packSummary: PackManifestSummary | null;
    portalSummary: PortalFixtureSummary | null;
    initialBalanceMinorUnits?: number;
    currency?: string;
    autoInspect?: boolean;
    useBroglie?:boolean;
  },
): void {
  const session = createStallSession(
    options.initialBalanceMinorUnits ?? 2350,
    options.currency ?? 'EUR',
    options.useBroglie?BROGLIE_STALLS:MARKET_STALLS,
  );
  let market = session.market;

  const line = document.createElement('p');
  line.className = 'snapshot-debug';
  line.textContent = 'snapshot idle (opt-in)';
  root.dataset.snapshotState = 'idle';
  root.dataset.marketLastReason = market.lastReason;
  root.dataset.marketInventory = String(market.inventoryCount);

  session.setActiveStall(root.dataset.activeStall ?? '');
  const activeStall = session.activeStall;
  const prompt = document.createElement('p');
  prompt.className = 'stall-prompt';
  const syncPrompt = () => {
    const stall = activeStall();
    const door = root.dataset.nearDoor;
    const text = stall ? `${stall.label} · ${formatMarketPrompt(market, stall.item)}${session.feedback ? ` · ${session.feedback}` : ''}` : door ? '[G] Toggle ' + door.replaceAll('-', ' ') : '';
    prompt.textContent = text;
    prompt.hidden = text === '';
  };
  syncPrompt();

  const controls = document.createElement('div');
  controls.className = 'snapshot-preview-controls';

  const buyButton = document.createElement('button');
  buyButton.type = 'button';
  buyButton.className = 'market-buy-button';
  const syncBuyButton = () => {
    const stall = activeStall();
    buyButton.disabled = !stall;
    buyButton.textContent = stall ? `Buy ${stall.item.label} (${formatCurrency({ balanceMinorUnits: stall.item.priceMinorUnits, currency: market.currency })})` : 'Approach a stall';
  };
  syncBuyButton();
  root.addEventListener('stall-proximity', () => { session.setActiveStall(root.dataset.activeStall ?? ''); syncPrompt(); syncBuyButton(); });

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'snapshot-preview-button';
  button.textContent = 'Inspect snapshot';

  const inspect = () => {
    const packId = options.packSummary?.packId ?? 'strasbourg-fix';
    const snapshot = buildPreviewSaveDelta({
      packId,
      deltaIndex: Math.max(1, session.deltaIndex + Number(root.dataset.doorRevision ?? 0)),
      doorStates: root.dataset.doorStates ? JSON.parse(root.dataset.doorStates) : undefined,
      interiorId: options.portalSummary?.interiorId ?? null,
      sectorId: root.dataset.portalSector ?? options.portalSummary?.sectors[0]?.id ?? null,
      balanceMinorUnits: market.balanceMinorUnits,
      currency: market.currency,
      transactions: market.transactions,
    });
    const validation = validateSaveDeltaShape(snapshot);
    root.dataset.snapshotState = validation.valid ? 'valid' : 'invalid';
    root.dataset.snapshotPack = packId;
    if (snapshot.doorStates) root.dataset.snapshotDoorStates = JSON.stringify(snapshot.doorStates);
    const reasonNote = market.lastReason !== 'none' ? ` · wallet ${market.lastReason}` : '';
    line.textContent = `${formatSnapshotReadout(snapshot, validation)}${reasonNote}${session.feedback ? ` · ${session.feedback}` : ''}`;
    const menuStatus = root.querySelector<HTMLElement>('.esc-menu-status');
    if (menuStatus) menuStatus.textContent = line.textContent;
  };

  const syncMarketUi = () => {
    root.dataset.marketLastReason = market.lastReason;
    root.dataset.marketInventory = String(market.inventoryCount);
    syncPrompt();
    const currencyWidget = root.querySelector<HTMLElement>('.currency-widget');
    if (currencyWidget) {
      currencyWidget.textContent = formatCurrency({
        balanceMinorUnits: market.balanceMinorUnits,
        currency: market.currency,
      });
    }
    inspect();
  };

  const trade = (action: 'buy' | 'consume' | 'sell') => {
    const stall = activeStall();
    if (!stall) return;
    session.trade(action);
    market = session.market;
    syncMarketUi();
  };

  buyButton.addEventListener('click', () => trade('buy'));
  button.addEventListener('click', inspect);
  root.addEventListener('door-change', inspect);
  root.addEventListener('door-proximity', syncPrompt);

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.repeat || !activeStall()) return;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      if (event.key === 'e' || event.key === 'E') {
        event.preventDefault();
        trade('buy');
      } else if (event.key === 'f' || event.key === 'F') {
        event.preventDefault();
        trade('consume');
      } else if (event.key === 'q' || event.key === 'Q') {
        event.preventDefault();
        trade('sell');
      }
    });
  }

  const actionBar = root.querySelector<HTMLElement>('.action-bar') ?? root;
  root.appendChild(prompt);
  root.appendChild(line);
  actionBar.appendChild(controls);
  controls.appendChild(buyButton);
  controls.appendChild(button);
  if (options.autoInspect) inspect();
}

export function bootEscMenu(
  root: HTMLElement,
  options: { orbitControls?: OrbitControlsHandle | null } = {},
): void {
  const menu = document.createElement('div');
  menu.className = 'esc-menu';
  menu.hidden = true;
  root.dataset.menuOpen = 'false';

  const card = document.createElement('div');
  card.className = 'esc-menu-card';
  const title = document.createElement('p');
  title.className = 'esc-menu-title';
  title.textContent = 'Strasbourg Market';

  const resume = document.createElement('button');
  resume.type = 'button';
  resume.textContent = 'Resume';

  const resetView = document.createElement('button');
  resetView.type = 'button';
  resetView.textContent = 'Reset View';

  const toggleAudio = document.createElement('button');
  toggleAudio.type = 'button';
  toggleAudio.textContent = 'Toggle Audio';

  const debugLink = document.createElement('a');
  debugLink.href = '?debug=1';
  debugLink.textContent = 'Open Debug View';

  const status = document.createElement('p');
  status.className = 'esc-menu-status';
  status.textContent = root.querySelector('.snapshot-debug')?.textContent ?? 'snapshot idle (opt-in)';

  const setOpen = (open: boolean) => {
    menu.hidden = !open;
    root.dataset.menuOpen = String(open);
    if (open) {
      status.textContent = root.querySelector('.snapshot-debug')?.textContent ?? 'snapshot idle (opt-in)';
    }
  };

  resume.addEventListener('click', () => setOpen(false));
  resetView.addEventListener('click', () => {
    options.orbitControls?.reset();
    setOpen(false);
  });
  toggleAudio.addEventListener('click', () => {
    root.querySelector<HTMLButtonElement>('.audio-unlock')?.click();
  });

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(menu.hidden);
      }
    });
  }

  card.appendChild(title);
  card.appendChild(resume);
  card.appendChild(resetView);
  card.appendChild(toggleAudio);
  card.appendChild(debugLink);
  card.appendChild(status);
  menu.appendChild(card);
  root.appendChild(menu);
}

export function bootMultiTilePreview(root: HTMLElement): void {
  let state = createMultiTilePreviewState(3);
  const line = document.createElement('p');
  line.className = 'multitile-debug';
  line.textContent = formatMultiTilePreview(state);
  root.dataset.multitileSteps = '0';

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'multitile-step-button';
  button.textContent = 'Step multi-tile';
  button.addEventListener('click', () => {
    state = stepMultiTilePreview(state);
    line.textContent = formatMultiTilePreview(state);
    root.dataset.multitileSteps = String(state.stepIndex);
    root.dataset.multitileFetched = String(state.totalFetched);
    root.dataset.multitileResident = String(state.resident.length);
    root.dataset.multitileEvicted = String(state.totalEvicted);
  });

  const actionBar = root.querySelector<HTMLElement>('.action-bar') ?? root;
  root.appendChild(line);
  actionBar.appendChild(button);
}

export async function bootAtlasDebug(
  root: HTMLElement,
  urls: { metadataUrl: string; imageUrl: string },
): Promise<LoadedAtlas | null> {
  try {
    const summary = await loadAtlasMetadata(urls.metadataUrl);
    root.dataset.atlasId = summary.atlasId;
    let image: AtlasImageData | null = null;
    try {
      image = await decodeAtlasImage(urls.imageUrl);
    } catch {
      image = null; // Scene binding falls back to the placeholder texture.
    }
    root.dataset.atlasImage = image ? 'decoded' : 'unavailable';
    const note = document.createElement('p');
    note.className = 'atlas-debug';
    note.textContent = `atlas ${summary.atlasId} · ${summary.maxSize}px · ${summary.regionCount} regions · ${summary.status} · ${image ? 'image decoded' : 'image unavailable (fallback)'}`;
    root.appendChild(note);
    return { summary, image };
  } catch (error) {
    const note = document.createElement('p');
    note.className = 'atlas-debug-error';
    const message = error instanceof Error ? error.message : String(error);
    note.textContent = `Atlas metadata unavailable (${message})`;
    root.appendChild(note);
    return null;
  }
}

// Auto-boot only in a real browser host page (never under node --test).
if (typeof document !== 'undefined') {
  const host = document.getElementById('app');
  if (host) bootShell(host);
}

export { buildRuntimeStatusRows, renderStatusPanel } from './ui/status.panel.js';
export type { RuntimeStatusInput, StatusRow, StatusState } from './ui/status.panel.js';
export { zstdDecoderAvailable } from '../../../packages/worldgen/src/pack/pack.read.mjs';
export type { PortalFixtureSummary } from '../../../packages/worldgen/src/interior/interior.read.mjs';
export { evaluatePortalState, stepPortalTraversal } from '../../../packages/worldgen/src/interior/interior.traverse.mjs';
export type { PortalEvaluationState } from '../../../packages/worldgen/src/interior/interior.traverse.mjs';
export { createPortalAudioController } from './audio/audio.controller.js';
export type { PortalAudioSnapshot } from './audio/audio.controller.js';
export { buildPreviewSaveDelta, formatSnapshotReadout, validateSaveDeltaShape } from './ui/snapshot.preview.js';
export { buyMarketItem, createMarketState, MARKET_STALL_ITEM } from './ui/market.action.js';
export { createMultiTilePreviewState, formatMultiTilePreview, stepMultiTilePreview } from './shell/multitile.preview.js';
export { resolveViewMode } from './shell/view.mode.js';
export type { SliceViewMode } from './shell/view.mode.js';
export { loadAtlasMetadata, parseAtlasMetadata, decodeAtlasImage } from '../../../packages/renderer-webgpu/src/buildings/render.atlas.js';
export type { AtlasMetadataSummary, LoadedAtlas } from '../../../packages/renderer-webgpu/src/buildings/render.atlas.js';
