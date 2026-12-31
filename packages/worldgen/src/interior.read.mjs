function fail(message) {
  throw new Error(message);
}

function isVec(value, length) {
  return (
    Array.isArray(value)
    && value.length === length
    && value.every((v) => typeof v === 'number' && Number.isFinite(v))
  );
}

const DOOR_STATES = new Set(['open', 'closed', 'animated']);
const OCCLUSIONS = new Set(['none', 'thin', 'solid']);

export function parsePortalFixture(input) {
  if (typeof input !== 'object' || input === null) fail('portal fixture is not an object');
  if (input.magic !== 'FRNT') fail(`bad portal fixture magic: ${JSON.stringify(input.magic)}`);
  if (input.version !== 1) fail(`unsupported portal fixture version: ${JSON.stringify(input.version)}`);
  if (typeof input.interiorId !== 'string' || !/^[a-z0-9:._-]+$/.test(input.interiorId)) {
    fail(`portal fixture interiorId invalid: ${JSON.stringify(input.interiorId)}`);
  }

  if (!Array.isArray(input.sectors) || input.sectors.length === 0) {
    fail('portal fixture sectors must be a non-empty array');
  }
  const sectorIds = new Set();
  const sectors = input.sectors.map((sector, i) => {
    if (typeof sector?.id !== 'string' || sector.id === '') fail(`sector ${i}: id missing`);
    if (sectorIds.has(sector.id)) fail(`duplicate sector id: ${sector.id}`);
    sectorIds.add(sector.id);
    if (!isVec(sector.bounds?.min, 3) || !isVec(sector.bounds?.max, 3)) {
      fail(`sector ${sector.id}: bounds min/max must be finite vec3`);
    }
    for (let axis = 0; axis < 3; axis++) {
      if (sector.bounds.min[axis] > sector.bounds.max[axis]) {
        fail(`sector ${sector.id}: bounds min exceeds max on axis ${axis}`);
      }
    }
    if (!Number.isInteger(sector.floor) || sector.floor < 0) {
      fail(`sector ${sector.id}: floor must be a non-negative integer`);
    }
    if (sector.tileRef !== undefined && (typeof sector.tileRef !== 'string' || sector.tileRef === '')) {
      fail(`sector ${sector.id}: tileRef must be a non-empty string`);
    }
    return {
      id: sector.id,
      floor: sector.floor,
      ...(sector.tileRef !== undefined ? { tileRef: sector.tileRef } : {}),
    };
  });

  if (!Array.isArray(input.portals)) fail('portal fixture portals must be an array');
  const portalIds = new Set();
  const portals = input.portals.map((portal, i) => {
    if (typeof portal?.id !== 'string' || portal.id === '') fail(`portal ${i}: id missing`);
    if (portalIds.has(portal.id)) fail(`duplicate portal id: ${portal.id}`);
    portalIds.add(portal.id);
    if (!sectorIds.has(portal.fromSector)) {
      fail(`portal ${portal.id} references unknown sector: ${JSON.stringify(portal.fromSector)}`);
    }
    if (!sectorIds.has(portal.toSector)) {
      fail(`portal ${portal.id} references unknown sector: ${JSON.stringify(portal.toSector)}`);
    }
    if (!isVec(portal.plane?.center, 3)) fail(`portal ${portal.id}: plane.center must be finite vec3`);
    if (!isVec(portal.plane?.normal, 3)) fail(`portal ${portal.id}: plane.normal must be finite vec3`);
    const len = Math.hypot(...portal.plane.normal);
    if (Math.abs(len - 1) >= 1e-6) fail(`portal ${portal.id} normal not unit: ${len}`);
    if (!isVec(portal.plane?.halfExtent, 2) || portal.plane.halfExtent.some((v) => v <= 0)) {
      fail(`portal ${portal.id}: plane.halfExtent must be positive vec2`);
    }
    if (portal.doorState !== undefined && !DOOR_STATES.has(portal.doorState)) {
      fail(`portal ${portal.id}: unsupported doorState ${JSON.stringify(portal.doorState)}`);
    }
    if (portal.oneWay !== undefined && typeof portal.oneWay !== 'boolean') {
      fail(`portal ${portal.id}: oneWay must be boolean`);
    }
    return {
      id: portal.id,
      fromSector: portal.fromSector,
      toSector: portal.toSector,
      ...(portal.doorState !== undefined ? { doorState: portal.doorState } : {}),
      ...(portal.oneWay !== undefined ? { oneWay: portal.oneWay } : {}),
    };
  });

  const prefetch = input.prefetch;
  if (typeof prefetch !== 'object' || prefetch === null) fail('portal fixture prefetch missing');
  if (typeof prefetch.radiusMeters !== 'number' || !(prefetch.radiusMeters > 0)) {
    fail('prefetch.radiusMeters must be > 0');
  }
  if (!Number.isInteger(prefetch.maxSectors) || prefetch.maxSectors < 1) {
    fail('prefetch.maxSectors must be an integer >= 1');
  }
  if (prefetch.oppositeFacingOnly !== undefined && typeof prefetch.oppositeFacingOnly !== 'boolean') {
    fail('prefetch.oppositeFacingOnly must be boolean');
  }

  const rawZones = input.audioZones ?? [];
  if (!Array.isArray(rawZones)) fail('portal fixture audioZones must be an array');
  const audioZones = rawZones.map((zone, i) => {
    if (typeof zone?.id !== 'string' || zone.id === '') fail(`audio zone ${i}: id missing`);
    if (!Array.isArray(zone.sectorIds) || zone.sectorIds.length === 0 || !zone.sectorIds.every((id) => typeof id === 'string')) {
      fail(`audio zone ${zone.id}: sectorIds must be a non-empty string array`);
    }
    for (const id of zone.sectorIds) {
      if (!sectorIds.has(id)) fail(`audio zone ${zone.id} references unknown sector: ${JSON.stringify(id)}`);
    }
    if (typeof zone.mufflingDb !== 'number' || !(zone.mufflingDb >= 0 && zone.mufflingDb <= 60)) {
      fail(`audio zone ${zone.id}: mufflingDb must be 0..60`);
    }
    if (zone.occlusion !== undefined && !OCCLUSIONS.has(zone.occlusion)) {
      fail(`audio zone ${zone.id}: unsupported occlusion ${JSON.stringify(zone.occlusion)}`);
    }
    if (zone.reverbPreset !== undefined && typeof zone.reverbPreset !== 'string') {
      fail(`audio zone ${zone.id}: reverbPreset must be a string`);
    }
    return {
      id: zone.id,
      sectorIds: [...zone.sectorIds],
      mufflingDb: zone.mufflingDb,
      ...(zone.occlusion !== undefined ? { occlusion: zone.occlusion } : {}),
      ...(zone.reverbPreset !== undefined ? { reverbPreset: zone.reverbPreset } : {}),
    };
  });

  const adjacency = new Map([...sectorIds].map((id) => [id, []]));
  for (const portal of portals) {
    adjacency.get(portal.fromSector).push(portal.toSector);
    adjacency.get(portal.toSector).push(portal.fromSector);
  }
  const reached = new Set([sectors[0].id]);
  const queue = [sectors[0].id];
  while (queue.length > 0) {
    for (const next of adjacency.get(queue.shift())) {
      if (!reached.has(next)) {
        reached.add(next);
        queue.push(next);
      }
    }
  }

  return {
    interiorId: input.interiorId,
    sectorCount: sectors.length,
    portalCount: portals.length,
    audioZoneCount: audioZones.length,
    graphConnected: reached.size === sectorIds.size,
    sectors,
    portals,
    prefetch: { radiusMeters: prefetch.radiusMeters, maxSectors: prefetch.maxSectors },
    audioZones,
  };
}
