// Step 5 (Option A) clear-color pass for packages/renderer-webgpu.
// Full-screen triangle synthesized from @builtin(vertex_index) — no scene
// geometry, no uniforms, no bindings. The fragment color below is the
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
