export declare const STRASBOURG_MARKET_COURTYARD_GEOJSON: Readonly<{
  type: 'FeatureCollection';
  features: ReadonlyArray<Record<string, unknown>>;
}>;

export declare function buildMarketCourtyardManifest(): Record<string, unknown>;

export declare const MARKET_BUILDINGS: ReadonlyArray<Readonly<{
  minX: number; maxX: number; minY: number; maxY: number; height: number;
}>>;
export declare const MARKET_STALL_CENTERS: ReadonlyArray<Readonly<{ x: number; y: number }>>;

type MarketRect = Readonly<{ minX: number; maxX: number; minY: number; maxY: number }>;
export declare const MARKET_QUAY: Readonly<{
  nearLand: MarketRect;
  water: MarketRect & Readonly<{ dropMeters: number }>;
  farLand: MarketRect;
}>;
export declare const STRASBOURG_MARKET_QUAY_GEOJSON: Readonly<{
  type: 'FeatureCollection';
  features: ReadonlyArray<Record<string, unknown>>;
}>;
export declare function buildMarketQuayManifest(): Record<string, unknown>;
export declare const MARKET_QUAY_BLOCK_CENTER: Readonly<{ x: number; y: number }>;

export declare const MARKET_WORLD_BOUNDS: MarketRect;
export declare const MARKET_SHALLOW_WIDTH: number;
export declare const MARKET_WADE_DEPTH: number;
export declare const MARKET_BRIDGE: MarketRect;
export declare const MARKET_DEEP_CHANNEL: MarketRect;
export declare const MARKET_QUAY_BUILDINGS: ReadonlyArray<MarketRect & Readonly<{ height: number }>>;

export declare const MARKET_ROADS: ReadonlyArray<MarketRect>;
export declare const MARKET_RAILS: ReadonlyArray<MarketRect>;
export declare const MARKET_TRAM_GAUGE: number;
export declare const MARKET_SPAWN: Readonly<{ x: number; y: number; azimuthDeg: number }>;

export declare const MARKET_MAP_TRANSFORM: Readonly<{ centerX: number; centerY: number; span: number; usable: number }>;
export declare const MARKET_QUAY_PAVING: ReadonlyArray<MarketRect>;
export declare const MARKET_SHALLOWS: ReadonlyArray<MarketRect>;

export declare const MARKET_CANAL_ACCESS: Readonly<{ minY: number; maxY: number; rampMeters: number }>;
export declare const MARKET_DEEP_DEPTH: number;
export declare const MARKET_EYE_HEIGHT_METERS: number;
export declare const MARKET_FACADE_PROJECTION_METERS: number;
export declare const MARKET_LAYER_EPSILON: number;

export declare const MARKET_CANAL_ACCESS_RECTS: ReadonlyArray<MarketRect>;
export type MarketRoofBay = MarketRect & Readonly<{
  baseHeight: number; rise: number; ridgeAxis: 'x' | 'y'; ridgeFraction: number; eave: number; stall: boolean;
}>;
export declare const MARKET_ROOF_BAYS: ReadonlyArray<ReadonlyArray<MarketRoofBay>>;
export declare const MARKET_QUAY_ROOF_BAYS: ReadonlyArray<ReadonlyArray<MarketRoofBay>>;

export declare const MARKET_NORTH_BRIDGE: MarketRect;
export declare const MARKET_BRIDGES: ReadonlyArray<MarketRect>;
export declare const MARKET_BANK_SEGMENTS: ReadonlyArray<Readonly<{ minY: number; maxY: number }>>;
export declare const STRASBOURG_SECONDARY_GEOJSON: Readonly<{ type: 'FeatureCollection'; features: ReadonlyArray<Record<string, unknown>> }>;
export declare function buildMarketSecondaryManifest(): Record<string, unknown>;
export declare const MARKET_SECONDARY_BLOCK_CENTER: Readonly<{ x: number; y: number }>;
export declare const MARKET_SECONDARY_BUILDINGS: ReadonlyArray<MarketRect & Readonly<{ height: number }>>;
export declare const MARKET_SECONDARY_ROOF_BAYS: ReadonlyArray<ReadonlyArray<MarketRoofBay>>;
export declare const MARKET_TRAM_STOP: MarketRect;
export declare const MARKET_TRAM_SHELTER: MarketRect;

export type MarketDoor = Readonly<{ id: string; label: string; axis: 'x' | 'y'; height: number; roofHeight: number;
  bounds: MarketRect; lintel: MarketRect; cap: MarketRect; sideWalls: ReadonlyArray<MarketRect>; closed: MarketRect; open: MarketRect; x: number; y: number; reach: number }>;
export declare const MARKET_DOORS: ReadonlyArray<MarketDoor>;
