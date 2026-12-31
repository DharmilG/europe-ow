import type { CameraOrbit } from '../../../../packages/renderer-webgpu/src/camera/render.camera.js';
import type { PortalFixtureSummary } from '../../../../packages/worldgen/src/interior/interior.read.mjs';
import type { PortalPreviewState } from '../shell/portal.session.js';

export function formatCameraPan(orbit?: Pick<CameraOrbit, 'targetX' | 'targetY'> | null): string {
  const x = Math.round(orbit?.targetX ?? 0);
  const y = Math.round(orbit?.targetY ?? 0);
  return `target (${x}, ${y})`;
}

export function formatPortalStatusLine(
  summary: PortalFixtureSummary,
  state: PortalPreviewState,
): string {
  const graphNote = summary.graphConnected ? '' : ' · graph disconnected';
  const sectorNote = state.allowed
    ? `sector ${state.activeSectorId}`
    : `sector ${state.activeSectorId} · blocked (${state.lastReason})`;
  return `frint ${summary.interiorId} · ${summary.sectorCount} sectors · ${summary.portalCount} portal(s) · ${summary.audioZoneCount} audio zone(s) · ${sectorNote} · muffling ${state.audio.effectiveDb}dB (gain ${state.audio.gain})${graphNote} (traversal/audio pending)`;
}
