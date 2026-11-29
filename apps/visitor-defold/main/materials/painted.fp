#version 140
in mediump vec2 var_texcoord0;
out vec4 out_fragColor;
uniform mediump sampler2D tex0;
uniform fs_uniforms
{
    mediump vec4 tint;
    // A window in framebuffer pixels (x0, y0, x1, y1): a figure in a mirror's glass draws only there.
    highp vec4 clip;
};
// rig.ts paintedMaterial: the painted (emissive) texture as it is, unlit; tint is premultiplied.
void main()
{
    if (gl_FragCoord.x < clip.x || gl_FragCoord.y < clip.y || gl_FragCoord.x > clip.z || gl_FragCoord.y > clip.w) discard;
    out_fragColor = texture(tex0, var_texcoord0.xy) * tint;
}
