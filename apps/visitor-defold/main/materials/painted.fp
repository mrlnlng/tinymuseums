#version 140
in mediump vec2 var_texcoord0;
out vec4 out_fragColor;
uniform mediump sampler2D tex0;
// rig.ts paintedMaterial: the painted (emissive) texture as it is, unlit.
void main()
{
    out_fragColor = texture(tex0, var_texcoord0.xy);
}
