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
