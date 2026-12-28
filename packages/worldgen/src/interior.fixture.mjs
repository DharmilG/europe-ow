// Vertical-slice fixture: minimal Strasbourg portal-sector interior
// graph (schemas/frint.schema.json shape). Two connected sectors behind
// one animated doorway, with prefetch + audio muffling — the smallest
// graph that exercises portal traversal, prefetch, and audio zones.
// Sector bounds are in the fixture-local frame (meters); tileRef points
// at the Option B tile-manifest chunk in the fixture pack.

export const STRASBOURG_PORTAL_FIXTURE = Object.freeze({
  magic: 'FRNT',
  version: 1,
  interiorId: 'strasbourg:market-hall',
  sectors: [
    {
      id: 'market-floor',
      bounds: { min: [0, 0, 0], max: [10, 4, 8] },
      floor: 0,
      tileRef: 'strasbourg:tile-manifest',
    },
    {
      id: 'back-room',
      bounds: { min: [10, 0, 0], max: [16, 4, 8] },
      floor: 0,
    },
  ],
  portals: [
    {
      id: 'door-market',
      fromSector: 'market-floor',
      toSector: 'back-room',
      plane: {
        center: [10, 1.5, 4],
        normal: [1, 0, 0],
        halfExtent: [1.0, 1.5],
      },
      doorState: 'animated',
    },
  ],
  prefetch: {
    radiusMeters: 14,
    maxSectors: 8,
    oppositeFacingOnly: true,
  },
  audioZones: [
    {
      id: 'hall-muffle',
      sectorIds: ['market-floor', 'back-room'],
      mufflingDb: 16,
      occlusion: 'solid',
      reverbPreset: 'small-room',
    },
  ],
});
