const DOOR_STATES = new Set(['open', 'closed', 'animated']);

function assertDoorState(doorState) {
  if (doorState !== undefined && !DOOR_STATES.has(doorState)) {
    throw new Error(`unsupported doorState: ${JSON.stringify(doorState)}`);
  }
}

function assertSector(summary, sectorId) {
  const sector = summary.sectors.find((s) => s.id === sectorId);
  if (!sector) throw new Error(`unknown sector: ${JSON.stringify(sectorId)}`);
  return sector;
}

function dbToGain(db) {
  return Number((10 ** (-db / 20)).toFixed(4));
}

export function computeAudioMuffling(summary, sectorId, { doorState } = {}) {
  assertSector(summary, sectorId);
  assertDoorState(doorState);
  const matching = (summary.audioZones ?? []).filter((z) => z.sectorIds.includes(sectorId));
  if (matching.length === 0) {
    return {
      zoneIds: [],
      mufflingDb: 0,
      effectiveDb: 0,
      gain: 1,
      occlusion: 'none',
    };
  }
  // Highest-muffling overlapping zone dominates the active sector seal.
  let dominant = matching[0];
  for (const zone of matching.slice(1)) {
    if (zone.mufflingDb > dominant.mufflingDb) dominant = zone;
  }
  const baseDb = dominant.mufflingDb;
  const effectiveDb = doorState === 'open'
    ? 0
    : doorState === 'animated'
      ? Number((baseDb * 0.5).toFixed(2))
      : baseDb;
  return {
    zoneIds: matching.map((z) => z.id),
    mufflingDb: baseDb,
    effectiveDb,
    gain: dbToGain(effectiveDb),
    occlusion: dominant.occlusion ?? 'solid',
    ...(dominant.reverbPreset !== undefined ? { reverbPreset: dominant.reverbPreset } : {}),
  };
}

export function stepPortalTraversal(summary, { fromSectorId, portalId, doorState } = {}) {
  assertSector(summary, fromSectorId);
  assertDoorState(doorState);
  const portal = summary.portals.find((p) => p.id === portalId);
  if (!portal) throw new Error(`unknown portal: ${JSON.stringify(portalId)}`);

  const effectiveDoorState = doorState ?? portal.doorState ?? 'open';
  const forward = portal.fromSector === fromSectorId;
  const reverse = portal.toSector === fromSectorId;
  if (!forward && !reverse) {
    throw new Error(`portal ${portal.id} is not connected to sector ${fromSectorId}`);
  }
  const toSectorId = forward ? portal.toSector : portal.fromSector;

  if (reverse && portal.oneWay) {
    return {
      allowed: false,
      reason: 'one-way',
      portalId: portal.id,
      fromSectorId,
      toSectorId,
      doorState: effectiveDoorState,
      audio: computeAudioMuffling(summary, fromSectorId, { doorState: 'closed' }),
    };
  }
  if (effectiveDoorState === 'closed') {
    return {
      allowed: false,
      reason: 'closed',
      portalId: portal.id,
      fromSectorId,
      toSectorId,
      doorState: effectiveDoorState,
      audio: computeAudioMuffling(summary, fromSectorId, { doorState: 'closed' }),
    };
  }
  return {
    allowed: true,
    reason: 'ok',
    portalId: portal.id,
    fromSectorId,
    toSectorId,
    doorState: effectiveDoorState,
    audio: computeAudioMuffling(summary, toSectorId, { doorState: effectiveDoorState }),
  };
}

export function evaluatePortalState(summary, { activeSectorId, doorStates } = {}) {
  if (!summary?.sectors?.length) throw new Error('portal summary has no sectors');
  const sectorId = activeSectorId ?? summary.sectors[0].id;
  assertSector(summary, sectorId);

  const transitions = summary.portals
    .filter((p) => p.fromSector === sectorId || p.toSector === sectorId)
    .map((p) => stepPortalTraversal(summary, {
      fromSectorId: sectorId,
      portalId: p.id,
      doorState: doorStates?.[p.id],
    }));

  return {
    interiorId: summary.interiorId,
    activeSectorId: sectorId,
    audio: computeAudioMuffling(summary, sectorId),
    transitions,
  };
}
