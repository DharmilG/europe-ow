import type { PortalAudioMuffling } from '../../../../packages/worldgen/src/interior/interior.traverse.mjs';

export type AudioControllerState = 'idle' | 'ready' | 'unavailable';

export interface AudioParamLike {
  value: number;
}

export interface GainNodeLike {
  gain: AudioParamLike;
  connect(target: unknown): unknown;
}

export interface BiquadFilterNodeLike {
  type: BiquadFilterType;
  frequency: AudioParamLike;
  connect(target: unknown): unknown;
}

export type AudioCueKind = 'step' | 'near-stall' | 'buy' | 'sell' | 'eat';

const CUE_FREQ_HZ: Readonly<Record<AudioCueKind, number>> = {
  step: 140,
  'near-stall': 520,
  buy: 660,
  sell: 780,
  eat: 440,
};

export interface AudioContextLike {
  state: string;
  currentTime?: number;
  destination: unknown;
  createGain(): GainNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createOscillator?: () => {
    type: OscillatorType;
    frequency: AudioParamLike;
    connect(target: unknown): unknown;
    start(when?: number): void;
    stop(when?: number): void;
  };
  resume(): Promise<void>;
}

export interface PortalAudioSnapshot {
  state: AudioControllerState;
  muted: boolean;
  gain: number;
  effectiveDb: number;
  cutoffHz: number;
  occlusion: PortalAudioMuffling['occlusion'];
}

const MIN_CUTOFF_HZ = 350;
const MAX_CUTOFF_HZ = 20000;
const MAX_MUFFLING_DB = 60;

export function clampGain(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, Number(value.toFixed(4))));
}

export function mufflingDbToCutoffHz(effectiveDb: number): number {
  const db = Number.isFinite(effectiveDb) ? Math.max(0, Math.min(MAX_MUFFLING_DB, effectiveDb)) : 0;
  const ratio = db / MAX_MUFFLING_DB;
  // Exponential mapping keeps small dB changes perceptually even.
  return Math.round(MAX_CUTOFF_HZ * (MIN_CUTOFF_HZ / MAX_CUTOFF_HZ) ** ratio);
}

function defaultCreateContext(): AudioContextLike | null {
  const Ctor = (globalThis as { AudioContext?: new () => AudioContextLike; webkitAudioContext?: new () => AudioContextLike })
    .AudioContext
    ?? (globalThis as { webkitAudioContext?: new () => AudioContextLike }).webkitAudioContext;
  if (!Ctor) return null;
  return new Ctor();
}

export function createPortalAudioController(
  initialAudio: PortalAudioMuffling,
  options: { createContext?: () => AudioContextLike | null } = {},
) {
  const createContext = options.createContext ?? defaultCreateContext;
  let state: AudioControllerState = 'idle';
  let muted = true;
  let current: PortalAudioMuffling = {
    ...initialAudio,
    gain: clampGain(initialAudio.gain),
    effectiveDb: Number.isFinite(initialAudio.effectiveDb) ? Math.max(0, initialAudio.effectiveDb) : 0,
  };
  let ctx: AudioContextLike | null = null;
  let gainNode: GainNodeLike | null = null;
  let filterNode: BiquadFilterNodeLike | null = null;

  function applyNodes() {
    if (!gainNode || !filterNode) return;
    gainNode.gain.value = muted ? 0 : clampGain(current.gain);
    filterNode.frequency.value = mufflingDbToCutoffHz(current.effectiveDb);
  }

  function applyMuffling(audio: PortalAudioMuffling): PortalAudioSnapshot {
    current = {
      ...audio,
      gain: clampGain(audio.gain),
      effectiveDb: Number.isFinite(audio.effectiveDb) ? Math.max(0, audio.effectiveDb) : 0,
    };
    applyNodes();
    return getState();
  }

  async function unlock(): Promise<PortalAudioSnapshot> {
    if (state === 'unavailable') return getState();
    try {
      if (!ctx) {
        ctx = createContext();
        if (!ctx) {
          state = 'unavailable';
          muted = true;
          return getState();
        }
        filterNode = ctx.createBiquadFilter();
        filterNode.type = 'lowpass';
        gainNode = ctx.createGain();
        filterNode.connect(gainNode);
        gainNode.connect(ctx.destination);
      }
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      state = 'ready';
      muted = false;
      applyNodes();
    } catch {
      state = 'unavailable';
      muted = true;
    }
    return getState();
  }

  function getState(): PortalAudioSnapshot {
    return {
      state,
      muted,
      gain: clampGain(current.gain),
      effectiveDb: current.effectiveDb,
      cutoffHz: mufflingDbToCutoffHz(current.effectiveDb),
      occlusion: current.occlusion,
    };
  }

  function playCue(kind: AudioCueKind): boolean {
    if (state !== 'ready' || muted || !ctx || !filterNode || !ctx.createOscillator) {
      return false;
    }
    try {
      const osc = ctx.createOscillator();
      osc.type = kind === 'step' ? 'triangle' : 'sine';
      osc.frequency.value = CUE_FREQ_HZ[kind];
      osc.connect(filterNode);
      const now = ctx.currentTime ?? 0;
      osc.start(now);
      osc.stop(now + 0.08);
      return true;
    } catch {
      return false;
    }
  }

  return { unlock, applyMuffling, playCue, getState };
}
