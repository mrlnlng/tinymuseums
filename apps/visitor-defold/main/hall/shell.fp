#version 140
// Existing art shades a flat colour, by page: 0 none, 1 damask, 2 marble, 3 a soft glow's alpha.
in highp vec2 var_uv;
in mediump float var_page;
in mediump vec4 var_color;
out vec4 out_fragColor;
uniform mediump sampler2D damask;
uniform mediump sampler2D marble;
uniform mediump sampler2D glow;
void main()
{
    // Sampled outside the branches: mipmaps need the derivatives everywhere.
    mediump float d = texture(damask, var_uv).r;
    mediump float m = texture(marble, var_uv).r;
    mediump float g = texture(glow, var_uv).a;
    mediump vec4 c = var_color;
    if (var_page > 2.5) c.a *= g;
    else if (var_page > 1.5) c.rgb *= 1.0 + (m - 0.86) * 0.9;
    else if (var_page > 0.5) c.rgb *= 1.0 + (0.95 - d) * 1.1;
    out_fragColor = c;
}
