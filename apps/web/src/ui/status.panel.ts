// Running-vs-Pending summary for the slice smoke page. Static, one-shot,
// vanilla DOM — page content below the canvas, not HUD surface (rules §4)
// and never touched by a render loop.

export type StatusState = 'running' | 'pending';

export interface StatusRow {
  label: string;
  state: StatusState;
  detail: string;
}

export interface RuntimeStatusInput {
  probe: { state: string; adapterInfo?: { vendor?: string } | null } | null;
  pack: { packId: string; chunkCount: number; byteLength: number } | null;
  scene: {
    drew: boolean;
    sceneName?:string;
    buildingCount: number;
    vertexCount: number;
    zstdDecoded: boolean;
    waterMode?: 'textured' | 'palette-fallback' | 'skipped';
  } | null;
  zstdDecoderAvailable: boolean;
  portal: {
    interiorId: string;
    sectorCount: number;
    portalCount: number;
    audioZoneCount: number;
    graphConnected: boolean;
  } | null;
  atlas?: {
    atlasId: string;
    regionCount: number;
    maxSize: number;
    status: string;
    mode?: 'image' | 'placeholder-fallback' | null;
  } | null;
}

export function buildRuntimeStatusRows(input: RuntimeStatusInput): StatusRow[] {
  const gpu = input.probe;
  const rows: StatusRow[] = [
    {
      label: 'webgpu shell',
      state: 'running',
      detail: !gpu
        ? 'not probed'
        : gpu.state === 'ready'
          ? `device ready${gpu.adapterInfo?.vendor ? ` (${gpu.adapterInfo.vendor})` : ''}`
          : `fallback (${gpu.state})`,
    },
    input.pack
      ? {
          label: 'fixture pack',
          state: 'running',
          detail: `${input.pack.packId} · ${input.pack.chunkCount} chunks · ${input.pack.byteLength} B`,
        }
      : { label: 'fixture pack', state: 'pending', detail: 'manifest/binary fetch failed' },
    input.scene?.drew
      ? {
          label: 'building pass',
          state: 'running',
          detail: `${input.scene.sceneName?input.scene.sceneName+' · ':''}${input.scene.buildingCount} buildings · ${input.scene.vertexCount} vertices` + (input.scene.waterMode ? ` · water ${input.scene.waterMode}` : ''),
        }
      : { label: 'building pass', state: 'pending', detail: input.scene?.waterMode === 'skipped' ? 'awaits GPU device + loaded pack; water skipped' : 'awaits GPU device + loaded pack' },
    {
      label: 'zstd decode',
      state: input.zstdDecoderAvailable ? 'running' : 'pending',
      detail: !input.zstdDecoderAvailable
        ? 'decoder not bundled'
        : input.scene?.zstdDecoded
          ? 'decoded pack chunks at runtime'
          : 'decoder bundled, not exercised',
    },
    !input.atlas
      ? { label: 'atlas textures', state: 'pending', detail: 'atlas metadata unavailable' }
      : input.atlas.mode === 'image'
        ? {
            label: 'atlas textures',
            state: 'running' as StatusState,
            detail: `${input.atlas.atlasId} · ${input.atlas.regionCount} regions · bound (sampling active)`,
          }
        : input.atlas.mode === 'placeholder-fallback'
          ? {
              label: 'atlas textures',
              state: 'pending' as StatusState,
              detail: `${input.atlas.atlasId} · ${input.atlas.regionCount} regions · placeholder fallback bound (sampling pending)`,
            }
          : {
              label: 'atlas textures',
              state: 'pending' as StatusState,
              detail: `${input.atlas.atlasId} · ${input.atlas.regionCount} regions · bind pending`,
            },
    { label: 'pbf streaming', state: 'pending', detail: 'real .pbf extract' },
    input.portal
      ? {
          label: 'portal runtime',
          state: 'pending' as StatusState,
          detail: `${input.portal.interiorId} · ${input.portal.sectorCount} sectors · ${input.portal.portalCount} portal(s) · traversal pending`,
        }
      : { label: 'portal runtime', state: 'pending', detail: '.frint fixture unavailable' },
    { label: 'audio', state: 'pending', detail: 'ambience/SFX' },
    { label: 'final art', state: 'pending', detail: 'placeholder LUT/atlas' },
  ];
  return rows;
}

export function renderStatusPanel(root: HTMLElement, rows: StatusRow[]): HTMLElement {
  const panel = document.createElement('section');
  panel.className = 'status-panel';
  const running = rows.filter((row) => row.state === 'running').length;
  panel.dataset.statusRunning = String(running);
  panel.dataset.statusPending = String(rows.length - running);
  const title = document.createElement('p');
  title.className = 'status-title';
  title.textContent = `Status — ${running} running · ${rows.length - running} pending`;
  panel.appendChild(title);
  const list = document.createElement('ul');
  for (const row of rows) {
    const item = document.createElement('li');
    item.className = `status-${row.state}`;
    item.textContent = `${row.state === 'running' ? '●' : '○'} ${row.label} — ${row.detail}`;
    list.appendChild(item);
  }
  panel.appendChild(list);
  root.appendChild(panel);
  return panel;
}
