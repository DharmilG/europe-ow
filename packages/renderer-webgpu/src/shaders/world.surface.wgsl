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
}
@group(0) @binding(0) var<uniform> water: WaterUniforms;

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

@fragment
fn fs_water(in: WaterOut) -> @location(0) vec4<f32> {
    // Broad, quiet sky tint and faint longitudinal bands suggest reflection.
    let band = 0.5 + 0.5 * sin(in.worldXY.x * 1.8 + 0.15 * sin(in.worldXY.y * 0.22));
    let basin = mix(water.palette[0].rgb, water.palette[1].rgb, 0.65);
    let sky = mix(water.palette[2].rgb, water.palette[3].rgb, 0.12);
    return vec4<f32>(mix(basin, sky, 0.24 + band * 0.09), 1.0);
}
