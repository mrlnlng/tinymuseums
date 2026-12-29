#version 140
// Existing art shades a flat colour, by page: 0 none, 1 damask, 2 marble, 3 a soft glow's alpha, 4 floorboards, 5 tinsel.
in highp vec2 var_uv;
in mediump float var_page;
in mediump vec4 var_color;
out vec4 out_fragColor;
uniform mediump sampler2D damask;
uniform mediump sampler2D marble;
uniform mediump sampler2D glow;
uniform mediump sampler2D wood;
uniform mediump sampler2D garland;
uniform fs_uniforms
{
    mediump vec4 look; // x: how solid it is; y: 1 for a mesh drawn after sprites, which blends as they do
};
void main()
{
    mediump vec4 c = var_color;
    // One texture a pixel: the page is the same all over a triangle, so the mipmaps' derivatives hold in a branch.
    if (var_page > 4.5) {
        mediump vec4 g = texture(garland, var_uv);
        c = vec4(c.rgb * g.rgb / max(g.a, 0.004), g.a);
    }
    else if (var_page > 3.5) c.rgb *= 1.0 + (texture(wood, var_uv).r - 0.67) * 0.9;
    else if (var_page > 2.5) c.a *= texture(glow, var_uv).a;
    else if (var_page > 1.5) c.rgb *= 1.0 + (texture(marble, var_uv).r - 0.86) * 0.9;
    else if (var_page > 0.5) c.rgb *= 1.0 + (0.95 - texture(damask, var_uv).r) * 1.1;
    c.a *= look.x;
    out_fragColor = vec4(c.rgb * mix(1.0, c.a, look.y), c.a);
}
