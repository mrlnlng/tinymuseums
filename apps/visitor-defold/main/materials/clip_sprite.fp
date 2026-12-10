#version 140
in mediump vec2 var_texcoord0;
out vec4 out_fragColor;
uniform mediump sampler2D texture_sampler;
uniform fs_uniforms
{
    mediump vec4 tint;
    // As painted.fp: a window in framebuffer pixels, so a rig's sprites clip with its model.
    highp vec4 clip;
    // clip_oval.x 1: only the ellipse inscribed in that window (the atelier's oval mirror glass).
    highp vec4 clip_oval;
};
void main()
{
    if (gl_FragCoord.x < clip.x || gl_FragCoord.y < clip.y || gl_FragCoord.x > clip.z || gl_FragCoord.y > clip.w) discard;
    if (clip_oval.x > 0.5)
    {
        highp vec2 r = max(0.5 * (clip.zw - clip.xy), vec2(0.001));
        highp vec2 d = (gl_FragCoord.xy - 0.5 * (clip.xy + clip.zw)) / r;
        if (dot(d, d) > 1.0) discard;
    }
    mediump vec4 tint_pm = vec4(tint.xyz * tint.w, tint.w);
    out_fragColor = texture(texture_sampler, var_texcoord0.xy) * tint_pm;
}
