import type { PortalFixtureSummary } from './interior.read.mjs';

export type PortalDoorState = 'open' | 'closed' | 'animated';
export type PortalTransitionReason = 'ok' | 'closed' | 'one-way';

export interface PortalAudioMuffling {
  zoneIds: string[];
  mufflingDb: number;
  effectiveDb: number;
  gain: number;
  occlusion: 'none' | 'thin' | 'solid';
  reverbPreset?: string;
}

export interface PortalTraversalResult {
  allowed: boolean;
  reason: PortalTransitionReason;
  portalId: string;
  fromSectorId: string;
  toSectorId: string;
  doorState: PortalDoorState;
  audio: PortalAudioMuffling;
}

export interface PortalEvaluationState {
  interiorId: string;
  activeSectorId: string;
  audio: PortalAudioMuffling;
  transitions: PortalTraversalResult[];
}

export declare function computeAudioMuffling(
  summary: PortalFixtureSummary,
  sectorId: string,
  options?: { doorState?: PortalDoorState },
): PortalAudioMuffling;

export declare function stepPortalTraversal(
  summary: PortalFixtureSummary,
  options: { fromSectorId: string; portalId: string; doorState?: PortalDoorState },
): PortalTraversalResult;

export declare function evaluatePortalState(
  summary: PortalFixtureSummary,
  options?: { activeSectorId?: string; doorStates?: Record<string, PortalDoorState> },
): PortalEvaluationState;
