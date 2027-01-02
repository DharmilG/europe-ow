// Step 5 (Option A) clear-color pass for packages/renderer-webgpu.
// Full-screen triangle synthesized from @builtin(vertex_index) — no scene
// geometry or bindings on these entry points. The fragment color below is the
// clear color; keep it in sync with CLEAR_COLOR in render.clear-pass.ts
// (asserted by render.passes.test.mjs and check-fixture-pack.mjs).

@vertex
fn vs_main(@builtin(vertex_index) vertexIndex: u32) -> @builtin(position) vec4<f32> {
    var positions = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -1.0),
        vec2<f32>(3.0, -1.0),
        vec2<f32>(-1.0, 3.0),
    );
    return vec4<f32>(positions[vertexIndex], 0.0, 1.0);
}

@fragment
fn fs_main() -> @location(0) vec4<f32> {
    return vec4<f32>(0.10, 0.13, 0.20, 1.0);
}

// Separate, depth-tested canal surface. The vertex positions are planar;
// world-space bands tint the water without time or geometric displacement.
struct WaterUniforms {
    viewProj: mat4x4<f32>,
    palette: array<vec4<f32>, 4>,
    canal: vec4<f32>, // bank X bounds, shelf width, reserved ripple phase
    atlasRect: vec4<f32>,
    camera: vec4<f32>, // w: submerged POV flag
}
@group(0) @binding(0) var<uniform> water: WaterUniforms;
@group(0) @binding(1) var rippleAtlas: texture_2d<f32>;
@group(0) @binding(2) var rippleSampler: sampler;

struct WaterOut {
    @builtin(position) position: vec4<f32>,
    @location(0) worldXY: vec2<f32>,
}

@vertex
fn vs_water(@location(0) position: vec3<f32>) -> WaterOut {
    var out: WaterOut;
    out.position = water.viewProj * vec4<f32>(position, 1.0);
    out.worldXY = position.xy;
    return out;
}

fn ripple(uv: vec2<f32>) -> f32 {
    let size = vec2<f32>(textureDimensions(rippleAtlas));
    let footprint = max(length(dpdx(uv) * water.atlasRect.zw * size), length(dpdy(uv) * water.atlasRect.zw * size));
    let lod = clamp(log2(max(1.0, footprint)), 0.0, 6.0);
    let cell = floor(water.atlasRect.xy * size / 64.0) * 64.0;
    let coord = water.atlasRect.xy + fract(uv) * water.atlasRect.zw;
    let a = max(2.5, exp2(floor(lod)) * 0.5);
    let b = max(2.5, exp2(ceil(lod)) * 0.5);
    let lower = textureSampleLevel(rippleAtlas, rippleSampler, clamp(coord, (cell+vec2<f32>(a))/size, (cell+vec2<f32>(64.0-a))/size), floor(lod));
    let upper = textureSampleLevel(rippleAtlas, rippleSampler, clamp(coord, (cell+vec2<f32>(b))/size, (cell+vec2<f32>(64.0-b))/size), ceil(lod));
    let texel = mix(lower, upper, fract(lod));
    // Zero-size rect is the explicit placeholder path.
    return select(0.5, texel.g, water.atlasRect.z > 0.0);
}

@fragment
fn fs_water(in: WaterOut) -> @location(0) vec4<f32> {
    let uv = in.worldXY / 4.0;
    let phase = water.canal.w;
    let a = ripple(uv + vec2<f32>(phase, phase * 0.25));
    let b = ripple(uv * vec2<f32>(0.75, 1.5) - vec2<f32>(phase * 0.4, phase * 0.2));
    // Two stationary, world-anchored samples approximate normal changes
    // without displacement or camera-relative texture movement.
    let sheen = clamp((a + b) * 0.5, 0.0, 1.0);
    let bankDistance = min(in.worldXY.x - water.canal.x, water.canal.y - in.worldXY.x);
    let shallow = 1.0 - smoothstep(0.1, water.canal.z, bankDistance);
    let basin = mix(water.palette[0].rgb, water.palette[1].rgb, 0.52 + shallow * 0.35);
    let sky = mix(water.palette[2].rgb, water.palette[3].rgb, 0.17 + sheen * 0.18);
    let caustic = shallow * max(0.0, sheen - 0.35) * 0.28;
    let surface = mix(basin, sky, 0.18 + sheen * 0.26 + caustic);
    // When seen from below, the calm surface is a softly lit ceiling.
    let underside = mix(water.palette[0].rgb, surface, 0.55);
    return vec4<f32>(mix(surface, underside, water.camera.w), 1.0);
}
