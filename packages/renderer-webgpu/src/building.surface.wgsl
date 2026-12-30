struct Uniforms {
    viewProj: mat4x4<f32>,
}
@group(0) @binding(0) var<uniform> uniforms: Uniforms;

struct VSOut {
    @builtin(position) position: vec4<f32>,
    @location(0) color: vec4<f32>,
}

@vertex
fn vs_main(
    @location(0) pos: vec3<f32>,
    @location(1) color: vec4<f32>,
) -> VSOut {
    var out: VSOut;
    out.position = uniforms.viewProj * vec4<f32>(pos, 1.0);
    out.color = color;
    return out;
}

// color_ao per frtile.spec.md: rgb = albedo tint, a = baked AO (a/255)
@fragment
fn fs_main(out: VSOut) -> @location(0) vec4<f32> {
    return vec4<f32>(out.color.rgb * out.color.a, 1.0);
}
