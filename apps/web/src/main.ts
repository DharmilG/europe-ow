// Step 4 minimal apps/web entrypoint.
// Vanilla TS only — no React, no framework, nothing per-frame here.
// This file intentionally does NOT reference slices/strasbourg-market/
// index.html (gate closed); it boots against any host page that provides
// an element with id="app" when the slice gate is eventually lifted.
import type { HudToggles, WalletView } from './shell.types.js';
import { probeWebGpu, fallbackMessage } from '../../../packages/renderer-webgpu/src/render.device.mjs';
import type { DeviceProbeResult } from '../../../packages/renderer-webgpu/src/render.device.mjs';
import {
  CLEAR_PASS_NAME,
  createClearPass,
  drawClearPass,
} from '../../../packages/renderer-webgpu/src/render.clear-pass.js';
import { parsePackManifest } from '../../../packages/worldgen/src/pack.read.mjs';
import type { PackManifestSummary } from '../../../packages/worldgen/src/pack.read.mjs';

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
  options: { hud?: HudToggles; wallet?: WalletView } = {},
): Required<HudToggles> {
  const hud = resolveHudToggles(options.hud);
  root.dataset.hudMinimap = String(hud.minimap);
  root.dataset.hudCurrency = String(hud.currency);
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

// Auto-boot only in a real browser host page (never under node --test).
if (typeof document !== 'undefined') {
  const host = document.getElementById('app');
  if (host) bootShell(host);
}
