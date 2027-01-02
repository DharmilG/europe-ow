struct Uniforms {
    viewProj: mat4x4<f32>,
    camera: vec4<f32>, // xyz: POV eye; w: submerged
    waterFog: vec4<f32>,
}
@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var atlasTex: texture_2d<f32>;
@group(0) @binding(2) var atlasSampler: sampler;

struct VSOut {
    @builtin(position) position: vec4<f32>,
    @location(0) color: vec4<f32>,
    @location(1) uv: vec2<f32>,
    @location(2) worldPos: vec3<f32>,
    @location(3) @interpolate(flat) normal: vec3<f32>,
}

@vertex
fn vs_main(
    @location(0) pos: vec3<f32>,
    @location(1) color: vec4<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) normal: vec3<f32>,
) -> VSOut {
    var out: VSOut;
    out.position = uniforms.viewProj * vec4<f32>(pos, 1.0);
    out.color = color;
    out.uv = uv;
    out.worldPos = pos;
    out.normal = normal;
    return out;
}

// Aligned 64px cells have isolated box-filtered levels 0..6. Use
// continuous explicit LOD and clamp to the coarser level's texel centers
// so trilinear filtering cannot sample outside the selected cell.
fn stableAtlas(uv: vec2<f32>) -> vec4<f32> {
    let size = vec2<f32>(textureDimensions(atlasTex));
    let footprint = max(length(dpdx(uv) * size), length(dpdy(uv) * size));
    if (uv.x < 0.0 || size.x < 64.0) { return vec4<f32>(1.0); }
    let cell = floor(uv * size / 64.0) * 64.0;
    let lod = clamp(log2(max(1.0, footprint)), 0.0, 6.0);
    let inset = max(2.5, exp2(ceil(lod)) * 0.5);
    let lo = (cell + vec2<f32>(inset)) / size;
    let hi = (cell + vec2<f32>(64.0 - inset)) / size;
    // Each mip has a distinct safe inset. Interpolate samples, rather
    // than jumping the UV when crossing an integer LOD boundary.
    let lower = floor(lod);
    let lowerInset = max(2.5, exp2(lower) * 0.5);
    let lowerLo = (cell + vec2<f32>(lowerInset)) / size;
    let lowerHi = (cell + vec2<f32>(64.0 - lowerInset)) / size;
    let a = textureSampleLevel(atlasTex, atlasSampler, clamp(uv, lowerLo, lowerHi), lower);
    let b = textureSampleLevel(atlasTex, atlasSampler, clamp(uv, lo, hi), ceil(lod));
    return mix(a, b, fract(lod));
}

// color_ao per frtile.spec.md: rgb = albedo tint, a = baked AO (a/255)
@fragment
fn fs_main(out: VSOut) -> @location(0) vec4<f32> {
    let texel = stableAtlas(out.uv);
    // Transparent space outside packed atlas regions falls back to white so props never crush black.
    let albedo = mix(vec3<f32>(1.0), texel.rgb, select(texel.a, 0.0, out.uv.x < 0.0));
    let n = normalize(out.normal);
    let sunDir = normalize(vec3<f32>(0.45, -0.55, 0.70));
    let ndotl = max(abs(dot(n, sunDir)), 0.25);
    let hemi = mix(vec3<f32>(0.58, 0.62, 0.72), vec3<f32>(1.06, 0.99, 0.90), abs(n.z) * 0.5 + 0.5);
    let shaded = out.color.rgb * out.color.a * albedo * hemi * (0.68 + 0.42 * ndotl);
    let fogFactor = smoothstep(24.0, uniforms.waterFog.w, length(out.worldPos - uniforms.camera.xyz)) * 0.32;
    let fogColor = vec3<f32>(0.18, 0.24, 0.34);
    let air = mix(shaded, fogColor, fogFactor);
    let submergedDistance = length(out.worldPos - uniforms.camera.xyz);
    let underwaterFog = clamp(0.18 + submergedDistance / 14.0, 0.18, 0.96);
    let underwater = mix(shaded * vec3<f32>(0.65, 0.90, 0.94), uniforms.waterFog.rgb, underwaterFog);
    return vec4<f32>(mix(air, underwater, uniforms.camera.w), 1.0);
}
