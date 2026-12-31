#version 140
// Existing art times a colour, by page: 0 none, 1 wallpaper, 2 a soft glow's alpha, 3 floorboards, 4 tinsel, 5 skirting.
in highp vec2 var_uv;
in highp float var_x;
in mediump float var_page;
in mediump vec4 var_color;
out vec4 out_fragColor;
uniform mediump sampler2D damask;
uniform mediump sampler2D glow;
uniform mediump sampler2D wood;
uniform mediump sampler2D garland;
uniform mediump sampler2D skirting;
uniform fs_uniforms
{
    highp vec4 clearing; // within y of x it is clear, from z on solid; w: how much of that holds now
};
void main()
{
    mediump vec4 c = var_color;
    // One texture a pixel: the page is the same all over a triangle, so the mipmaps' derivatives hold in a branch.
    if (var_page > 4.5) c.rgb *= texture(skirting, var_uv).rgb;
    else if (var_page > 3.5) {
        mediump vec4 g = texture(garland, var_uv);
        c = vec4(c.rgb * g.rgb / max(g.a, 0.004), g.a);
    }
    else if (var_page > 2.5) c.rgb *= texture(wood, var_uv).rgb;
    else if (var_page > 1.5) c.a *= texture(glow, var_uv).a;
    else if (var_page > 0.5) c.rgb *= texture(damask, var_uv).rgb;
    c.a *= 1.0 - clearing.w * (1.0 - smoothstep(clearing.y, clearing.z, abs(var_x - clearing.x)));
    out_fragColor = vec4(c.rgb * c.a, c.a); // premultiplied, as the sprites are: a mesh blends in whatever mode was set last
}
