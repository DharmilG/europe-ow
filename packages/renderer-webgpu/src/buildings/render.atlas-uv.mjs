// Aligned, isolated 64-texel cells permit box-filtered mip levels 0..6
// without averaging another material. Two source gutter texels are extruded.
export const ATLAS_CELL = 64;
export const ATLAS_GUTTER = 2;
export const ATLAS_MAX_MIP = 6;
export function guardedAtlasRect(region, maxSize) {
  const { x, y, width, height } = region;
  if (!Number.isInteger(maxSize) || maxSize < ATLAS_CELL || maxSize % ATLAS_CELL ||
      ![x, y, width, height].every(Number.isInteger) ||
      x < 0 || y < 0 || x + width > maxSize || y + height > maxSize ||
      width !== ATLAS_CELL || height !== ATLAS_CELL || x % ATLAS_CELL || y % ATLAS_CELL) {
    throw new Error('atlas region exceeds valid isolated cell bounds');
  }
  const inset = ATLAS_GUTTER + 0.5;
  return { nx: (x + inset) / maxSize, ny: (y + inset) / maxSize,
    nw: (width - 2 * inset) / maxSize, nh: (height - 2 * inset) / maxSize };
}
export function atlasSafetyErrors(atlas) {
  const errors = [];
  if (!Number.isInteger(atlas.maxSize) || atlas.maxSize < ATLAS_CELL || (atlas.maxSize & (atlas.maxSize - 1))) errors.push('atlas maxSize must be a power of two');
  if (atlas.gutterTexels !== ATLAS_GUTTER || atlas.minFeatureTexels !== 2 || atlas.maxMipLevel !== ATLAS_MAX_MIP) errors.push('atlas requires two-texel gutter, minimum two-texel features and mip levels 0..6');
  const regions = Array.isArray(atlas.regions) ? atlas.regions : [];
  for (const [i, region] of regions.entries()) {
    try { guardedAtlasRect(region, atlas.maxSize); } catch { errors.push(`atlas region ${region?.name} must be an aligned 64px cell within maxSize`); continue; }
    for (const other of regions.slice(0, i)) {
      if (other && Math.abs(region.x - other.x) <= ATLAS_CELL && Math.abs(region.y - other.y) <= ATLAS_CELL) errors.push(`atlas regions ${region.name} and ${other.name} share edges or lack isolation`);
    }
  }
  return errors;
}
export function atlasGutterErrors(regions, width, height, rgba) {
  const errors = [];
  for (const r of regions) {
    if (r.x + r.width > width || r.y + r.height > height) { errors.push(`region ${r.name} exceeds atlas image ${width}x${height}`); continue; }
    let invalid = false;
    for (let y = r.y; y < r.y+r.height && !invalid; y++) for (let x = r.x; x < r.x+r.width; x++) {
      const ix = Math.max(r.x+ATLAS_GUTTER, Math.min(r.x+r.width-ATLAS_GUTTER-1, x));
      const iy = Math.max(r.y+ATLAS_GUTTER, Math.min(r.y+r.height-ATLAS_GUTTER-1, y));
      const a = (y*width+x)*4, b = (iy*width+ix)*4;
      if ([0,1,2,3].some(c => rgba[a+c] !== rgba[b+c])) { invalid = true; break; }
    }
    if (invalid) errors.push(`region ${r.name} has non-extruded two-texel gutter`);
    let unquantized = false;
    for (let y = r.y; y < r.y+r.height && !unquantized; y += 2) for (let x = r.x; x < r.x+r.width; x += 2) {
      const i = (y*width+x)*4;
      if ([4,width*4,width*4+4].some(offset => [0,1,2,3].some(c => rgba[i+c] !== rgba[i+offset+c]))) { unquantized = true; break; }
    }
    if (unquantized) errors.push(`region ${r.name} violates the two-texel feature grid`);
    if(r.tileable){
      const same=(a,b)=>[0,1,2,3].every(c=>rgba[a+c]===rgba[b+c]);
      for(let i=2;i<62;i++){
        const l=((r.y+i)*width+r.x+2)*4, right=((r.y+i)*width+r.x+61)*4;
        const top=((r.y+2)*width+r.x+i)*4, bottom=((r.y+61)*width+r.x+i)*4;
        if(!same(l,right)||!same(top,bottom)){errors.push(`region ${r.name} has non-periodic tile edges`);break;}
      }
    }
  }
  return errors;
}
