export interface SaveDeltaPreviewSnapshot {
  version: 1;
  baseSaveId: string;
  deltaIndex: number;
  player: {
    position: [number, number, number];
    interiorId: string | null;
    sectorId: string | null;
  };
  wallet: {
    balanceMinorUnits: number;
    currency: string;
    transactions?: Array<{ amountMinorUnits: number; reason: string; itemRef?: string }>;
  };
  hudToggles: {
    minimap: boolean;
    currency: boolean;
  };
  unlockedPacks: string[];
  doorStates?: Record<string, "open" | "closed">;
  worldClock: {
    day: number;
    secondsOfDay: number;
    timeScale: number;
  };
}

export interface SaveDeltaValidationResult {
  valid: boolean;
  errors: string[];
}

const VALID_REASONS = new Set(['purchase', 'sale', 'wage', 'cheat']);
const PACK_ID_RE = /^[a-z0-9-]+$/;

export function buildPreviewSaveDelta(options: {
  packId: string;
  doorStates?: Record<string, "open" | "closed">;
  deltaIndex?: number;
  interiorId?: string | null;
  sectorId?: string | null;
  balanceMinorUnits?: number;
  currency?: string;
  transactions?: Array<{ amountMinorUnits: number; reason: string; itemRef?: string }>;
}): SaveDeltaPreviewSnapshot {
  return {
    version: 1,
    baseSaveId: 'preview-slice',
    deltaIndex: options.deltaIndex ?? 1,
    player: {
      position: [0, 0, 0],
      interiorId: options.interiorId ?? null,
      sectorId: options.sectorId ?? null,
    },
    wallet: {
      balanceMinorUnits: options.balanceMinorUnits ?? 2350,
      currency: options.currency ?? 'EUR',
      ...(options.transactions && options.transactions.length > 0
        ? { transactions: options.transactions }
        : {}),
    },
    hudToggles: { minimap: true, currency: true },
    unlockedPacks: [options.packId],
    ...(options.doorStates ? { doorStates: { ...options.doorStates } } : {}),
    worldClock: { day: 0, secondsOfDay: 43200, timeScale: 60 },
  };
}

export function validateSaveDeltaShape(input: unknown): SaveDeltaValidationResult {
  const errors: string[] = [];
  if (typeof input !== 'object' || input === null) {
    return { valid: false, errors: ['snapshot is not an object'] };
  }
  const s = input as Record<string, unknown>;
  if (s.version !== 1) errors.push('version must be 1');
  if (typeof s.baseSaveId !== 'string' || !PACK_ID_RE.test(s.baseSaveId)) {
    errors.push('baseSaveId invalid');
  }
  if (!Number.isInteger(s.deltaIndex) || (s.deltaIndex as number) < 0) {
    errors.push('deltaIndex must be an integer >= 0');
  }

  const hud = s.hudToggles;
  if (hud !== undefined) {
    if (typeof hud !== 'object' || hud === null) {
      errors.push('hudToggles must be an object');
    } else {
      for (const [k, v] of Object.entries(hud as Record<string, unknown>)) {
        if (k !== 'minimap' && k !== 'currency') errors.push(`hudToggles unexpected key: ${k}`);
        if (typeof v !== 'boolean') errors.push(`hudToggles.${k} must be boolean`);
      }
    }
  }

  const wallet = s.wallet as Record<string, unknown> | undefined;
  if (wallet) {
    if (!Number.isInteger(wallet.balanceMinorUnits) || (wallet.balanceMinorUnits as number) < 0) {
      errors.push('wallet.balanceMinorUnits must be integer >= 0');
    }
    if (typeof wallet.currency !== 'string' || !/^[A-Z]{3}$/.test(wallet.currency)) {
      errors.push('wallet.currency must be 3-letter ISO 4217');
    }
    if (Array.isArray(wallet.transactions)) {
      for (const tx of wallet.transactions as Array<Record<string, unknown>>) {
        if (!Number.isInteger(tx?.amountMinorUnits)) errors.push('transaction amountMinorUnits invalid');
        if (!VALID_REASONS.has(String(tx?.reason))) errors.push(`transaction reason invalid: ${String(tx?.reason)}`);
      }
    }
  }

  if (Array.isArray(s.unlockedPacks)) {
    for (const id of s.unlockedPacks) {
      if (typeof id !== 'string' || !PACK_ID_RE.test(id)) errors.push(`unlockedPacks invalid id: ${String(id)}`);
    }
  }

  if (s.doorStates !== undefined) {
    if (!s.doorStates || typeof s.doorStates !== "object" || Array.isArray(s.doorStates)) errors.push("doorStates invalid");
    else for (const [id, state] of Object.entries(s.doorStates)) {
      if (!PACK_ID_RE.test(id) || (state !== "open" && state !== "closed")) errors.push(`doorStates invalid: ${id}`);
    }
  }

  const clock = s.worldClock as Record<string, unknown> | undefined;
  if (!clock || !Number.isInteger(clock.day) || (clock.day as number) < 0) {
    errors.push('worldClock.day invalid');
  }
  if (!clock || typeof clock.secondsOfDay !== 'number' || clock.secondsOfDay < 0 || clock.secondsOfDay > 86400) {
    errors.push('worldClock.secondsOfDay invalid');
  }
  if (clock?.timeScale !== undefined && (typeof clock.timeScale !== 'number' || clock.timeScale <= 0)) {
    errors.push('worldClock.timeScale must be > 0');
  }

  return { valid: errors.length === 0, errors };
}

export function formatSnapshotReadout(
  snapshot: SaveDeltaPreviewSnapshot,
  validation: SaveDeltaValidationResult,
): string {
  const sector = snapshot.player.sectorId ?? 'outdoor';
  const pack = snapshot.unlockedPacks[0] ?? 'none';
  if (!validation.valid) {
    return `snapshot invalid (${validation.errors.join('; ')})`;
  }
  return `snapshot valid · pack ${pack} · sector ${sector} · delta #${snapshot.deltaIndex}`;
}
