export interface PortalFixtureData {
  magic: string;
  version: number;
  interiorId: string;
  sectors: Array<{
    id: string;
    bounds: { min: number[]; max: number[] };
    floor: number;
    tileRef?: string;
  }>;
  portals: Array<{
    id: string;
    fromSector: string;
    toSector: string;
    plane: { center: number[]; normal: number[]; halfExtent: number[] };
    doorState?: string;
    oneWay?: boolean;
  }>;
  prefetch: { radiusMeters: number; maxSectors: number; oppositeFacingOnly?: boolean };
  audioZones?: Array<{
    id: string;
    sectorIds: string[];
    mufflingDb: number;
    occlusion?: string;
    reverbPreset?: string;
  }>;
}

export declare const STRASBOURG_PORTAL_FIXTURE: Readonly<PortalFixtureData>;
