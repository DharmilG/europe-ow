export type InflateImpl = (compressed: Uint8Array<ArrayBuffer>) => Promise<Uint8Array<ArrayBuffer>>;
export function inflateDeflate(compressed: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>>;
export function decodePngRgba(bytes: Uint8Array, inflateImpl?: InflateImpl | null): Promise<{width:number,height:number,rgba:Uint8Array<ArrayBuffer>}>;
