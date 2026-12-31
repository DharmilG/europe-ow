import type { PortalFixtureSummary } from '../../../../packages/worldgen/src/interior/interior.read.mjs';
import {
  evaluatePortalState,
  stepPortalTraversal,
} from '../../../../packages/worldgen/src/interior/interior.traverse.mjs';
import type {
  PortalAudioMuffling,
  PortalDoorState,
  PortalTransitionReason,
} from '../../../../packages/worldgen/src/interior/interior.traverse.mjs';

export interface PortalPreviewState {
  interiorId: string;
  activeSectorId: string;
  portalId: string | null;
  doorState: PortalDoorState;
  allowed: boolean;
  lastReason: PortalTransitionReason;
  audio: PortalAudioMuffling;
}

export function createPortalPreviewState(summary: PortalFixtureSummary): PortalPreviewState {
  const evaluated = evaluatePortalState(summary);
  const firstPortal = summary.portals[0] ?? null;
  return {
    interiorId: summary.interiorId,
    activeSectorId: evaluated.activeSectorId,
    portalId: firstPortal?.id ?? null,
    doorState: firstPortal?.doorState ?? 'open',
    allowed: true,
    lastReason: 'ok',
    audio: evaluated.audio,
  };
}

export function setPortalPreviewDoor(
  summary: PortalFixtureSummary,
  state: PortalPreviewState,
  doorState: PortalDoorState,
): PortalPreviewState {
  if (!state.portalId) return { ...state, doorState };
  const result = stepPortalTraversal(summary, {
    fromSectorId: state.activeSectorId,
    portalId: state.portalId,
    doorState,
  });
  return {
    ...state,
    doorState,
    allowed: result.allowed,
    lastReason: result.reason,
    audio: result.audio,
  };
}

export function traversePortalPreview(
  summary: PortalFixtureSummary,
  state: PortalPreviewState,
): PortalPreviewState {
  if (!state.portalId) return state;
  const result = stepPortalTraversal(summary, {
    fromSectorId: state.activeSectorId,
    portalId: state.portalId,
    doorState: state.doorState,
  });
  return {
    ...state,
    activeSectorId: result.allowed ? result.toSectorId : state.activeSectorId,
    allowed: result.allowed,
    lastReason: result.reason,
    audio: result.audio,
  };
}
