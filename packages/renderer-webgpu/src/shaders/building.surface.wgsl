struct Uniforms {
    viewProj: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> uniforms: Uniforms;
@group(0) @binding(1) var atlasTex: texture_2d<f32>;
@group(0) @binding(2) var atlasSampler: sampler;

struct VSOut {
    @builtin(position) position: vec4<f32>,
    @location(0) color: vec4<f32>,
    @location(1) uv: vec2<f32>,
}

@vertex
fn vs_main(
    @location(0) pos: vec3<f32>,
    @location(1) color: vec4<f32>,
    @location(2) uv: vec2<f32>,
) -> VSOut {
    var out: VSOut;
    out.position = uniforms.viewProj * vec4<f32>(pos, 1.0);
    out.color = color;
    out.uv = uv;
    return out;
}

// color_ao per frtile.spec.md: rgb = albedo tint, a = baked AO (a/255)
@fragment
fn fs_main(out: VSOut) -> @location(0) vec4<f32> {
    let texel = textureSample(atlasTex, atlasSampler, out.uv);
    let lit = out.color.rgb * out.color.a * texel.rgb;
    let ambientLift = lit + vec3<f32>(0.04, 0.045, 0.055);
    // Gentle depth haze blends far courtyard edges toward the twilight clear color.
    let fogFactor = clamp((out.position.z - 0.55) / 0.45, 0.0, 0.45);
    let fogColor = vec3<f32>(0.10, 0.13, 0.20);
    return vec4<f32>(mix(ambientLift, fogColor, fogFactor), 1.0);
}
