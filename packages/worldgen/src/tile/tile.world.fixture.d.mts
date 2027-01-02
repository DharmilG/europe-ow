type Point = Readonly<{ x: number; y: number }>;
type Rect = Readonly<{ minX: number; maxX: number; minY: number; maxY: number }>;
export declare const MARKET_WORLD_BLOCKS: readonly string[];
export declare const MARKET_WORLD_LINKS: ReadonlyArray<Readonly<{ id: string; from: string; to: string; bounds: Rect }>>;
export declare const MARKET_INTERIOR_HOOK: Readonly<{ id: string; interiorId: string; portalId: string; sectorId: string; x: number; y: number; reachMeters: number }>;
export declare const MARKET_LANES: ReadonlyArray<Readonly<{ id: string; kind: string; from: Point; to: Point; stop?: Point; cycleMinutes: number }>>;
export declare const MARKET_NPC_SCHEDULES: ReadonlyArray<Readonly<{ id: string; entries: ReadonlyArray<Readonly<{ minute: number; activity: string; at: Point }>> }>>;
export declare function buildMarketWorldFrame(minute: number): {
  minute: number;
  actors: Array<{ id: string; minute: number; activity: string; at: Point }>;
  lanes: Array<{ id: string; kind: string; at: Point; direction: string; atStop: boolean }>;
};
