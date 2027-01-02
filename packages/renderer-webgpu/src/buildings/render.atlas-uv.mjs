// A one-texel extruded gutter lives inside each registered region.
// Sample only the centers of the remaining interior texels. Small
// regions without space for a gutter use half-texel centers instead.
export function guardedAtlasRect(region, maxSize) {
  const { x, y, width, height } = region;
  if (!Number.isInteger(maxSize) || maxSize <= 0 ||
      ![x, y, width, height].every(Number.isInteger) ||
      x < 0 || y < 0 || width < 1 || height < 1 || x + width > maxSize || y + height > maxSize) {
    throw new Error('atlas region exceeds valid texture bounds');
  }
  const gx = width >= 4 ? 1.5 : 0.5;
  const gy = height >= 4 ? 1.5 : 0.5;
  return { nx: (x + gx) / maxSize, ny: (y + gy) / maxSize,
    nw: (width - 2 * gx) / maxSize, nh: (height - 2 * gy) / maxSize };
}
