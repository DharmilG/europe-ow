function fail(message) { throw new Error("atlas metadata: " + message); }
export async function inflateDeflate(compressed) {
    const streamCtor = globalThis.DecompressionStream;
    if (typeof streamCtor !== 'function')
        fail('DecompressionStream unavailable in this runtime');
    const stream = new Blob([compressed]).stream().pipeThrough(new streamCtor('deflate'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
}
function paeth(left, up, upLeft) {
    const p = left + up - upLeft;
    const pa = Math.abs(p - left);
    const pb = Math.abs(p - up);
    const pc = Math.abs(p - upLeft);
    if (pa <= pb && pa <= pc)
        return left;
    if (pb <= pc)
        return up;
    return upLeft;
}
// Minimal PNG reader: 8-bit RGBA (color type 6), non-interlaced only.
export async function decodePngRgba(bytes, inflateImpl = inflateDeflate) {
    if (inflateImpl === null)
        fail('DecompressionStream unavailable in this runtime');
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 8 || signature.some((b, i) => bytes[i] !== b))
        fail('not a PNG file');
    let width = 0;
    let height = 0;
    const idatParts = [];
    let offset = 8;
    let sawIend = false;
    while (offset + 12 <= bytes.length) {
        const length = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0);
        const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
        const dataStart = offset + 8;
        if (dataStart + length + 4 > bytes.length)
            fail(`truncated PNG chunk ${type}`);
        if (type === 'IHDR') {
            const view = new DataView(bytes.buffer, bytes.byteOffset + dataStart, length);
            width = view.getUint32(0);
            height = view.getUint32(4);
            const [bitDepth, colorType, compression, filterMethod, interlace] = [...bytes.subarray(dataStart + 8, dataStart + 13)];
            if (bitDepth !== 8 || colorType !== 6 || compression !== 0 || filterMethod !== 0 || interlace !== 0) {
                fail(`unsupported PNG format: depth=${bitDepth} type=${colorType} interlace=${interlace}`);
            }
        }
        else if (type === 'IDAT') {
            idatParts.push(bytes.subarray(dataStart, dataStart + length));
        }
        else if (type === 'IEND') {
            sawIend = true;
            break;
        }
        offset = dataStart + length + 4;
    }
    if (!sawIend)
        fail('truncated PNG: no IEND chunk');
    if (width < 1 || height < 1)
        fail('PNG IHDR missing');
    const compressed = new Uint8Array(idatParts.reduce((sum, p) => sum + p.length, 0));
    let at = 0;
    for (const part of idatParts) {
        compressed.set(part, at);
        at += part.length;
    }
    const inflated = await inflateImpl(compressed);
    const rowBytes = width * 4;
    const expected = height * (rowBytes + 1);
    if (inflated.length !== expected) {
        fail(`PNG scanline data ${inflated.length} bytes, expected ${expected}`);
    }
    const rgba = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        const rowStart = y * (rowBytes + 1);
        const filter = inflated[rowStart];
        const row = inflated.subarray(rowStart + 1, rowStart + 1 + rowBytes);
        const prevStart = (y - 1) * rowBytes;
        for (let i = 0; i < rowBytes; i++) {
            const left = i >= 4 ? rgba[y * rowBytes + i - 4] : 0;
            const up = y > 0 ? rgba[prevStart + i] : 0;
            const upLeft = y > 0 && i >= 4 ? rgba[prevStart + i - 4] : 0;
            let predictor = 0;
            if (filter === 1)
                predictor = left;
            else if (filter === 2)
                predictor = up;
            else if (filter === 3)
                predictor = Math.floor((left + up) / 2);
            else if (filter === 4)
                predictor = paeth(left, up, upLeft);
            else if (filter !== 0)
                fail(`unsupported PNG row filter ${filter}`);
            rgba[y * rowBytes + i] = (row[i] + predictor) & 0xff;
        }
    }
    return { width, height, rgba };
}
