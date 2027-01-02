export declare function guardedAtlasRect(
  region: { x: number; y: number; width: number; height: number }, maxSize: number,
): { nx: number; ny: number; nw: number; nh: number };

export const ATLAS_CELL: number, ATLAS_GUTTER: number, ATLAS_MAX_MIP: number;
export function atlasSafetyErrors(atlas: Record<string, unknown>): string[];
export function atlasGutterErrors(regions: {name:string,x:number,y:number,width:number,height:number,tileable?:boolean}[], width:number,height:number,rgba:Uint8Array): string[];
