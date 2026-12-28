// Type declarations for render.passes.mjs. Kept in sync with the .mjs
// exports by tools/scripts/check-fixture-pack.mjs.

export type PassStage = 'surface' | 'particle' | 'compute';

export interface PassEntryPoints {
  vertex: string;
  fragment: string;
}

export interface PassDescriptor {
  name: string;
  stage: PassStage;
  entryPoints: PassEntryPoints;
}

export declare const PASS_DESCRIPTORS: readonly PassDescriptor[];

export declare function getPassDescriptor(name: string): PassDescriptor | null;

export declare function validatePassDescriptor(descriptor: PassDescriptor): string[];

export declare function validatePassRegistry(
  list?: readonly PassDescriptor[],
): string[];
