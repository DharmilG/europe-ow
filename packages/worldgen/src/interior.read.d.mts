export interface PortalSectorSummary {
  id: string;
  floor: number;
  tileRef?: string;
}

export interface PortalLinkSummary {
  id: string;
  fromSector: string;
  toSector: string;
  doorState?: 'open' | 'closed' | 'animated';
}

export interface PortalAudioZoneSummary {
  id: string;
  sectorIds: string[];
  mufflingDb: number;
}

export interface PortalFixtureSummary {
  interiorId: string;
  sectorCount: number;
  portalCount: number;
  audioZoneCount: number;
  graphConnected: boolean;
  sectors: PortalSectorSummary[];
  portals: PortalLinkSummary[];
  prefetch: { radiusMeters: number; maxSectors: number };
  audioZones: PortalAudioZoneSummary[];
}

export declare function parsePortalFixture(input: unknown): PortalFixtureSummary;
