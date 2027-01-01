export declare const STRASBOURG_MARKET_COURTYARD_GEOJSON: Readonly<{
  type: 'FeatureCollection';
  features: ReadonlyArray<Record<string, unknown>>;
}>;

export declare function buildMarketCourtyardManifest(): Record<string, unknown>;

export declare const MARKET_BUILDINGS: ReadonlyArray<Readonly<{
  minX: number; maxX: number; minY: number; maxY: number; height: number;
}>>;
export declare const MARKET_STALL_CENTERS: ReadonlyArray<Readonly<{ x: number; y: number }>>;
