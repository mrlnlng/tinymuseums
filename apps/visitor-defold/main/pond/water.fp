#version 140
// rooms/pond/ambience.ts WATER_FRAGMENT: streaks and swells of light drifting on the pond, clipped to the
// water's outline (the mask's alpha). water = centre.xy, radius.zw; clock.x = seconds.
in mediump vec2 var_texcoord0;
in highp vec2 var_at;
out vec4 out_fragColor;
uniform mediump sampler2D texture_sampler;
uniform fs_uniforms
{
    mediump vec4 tint;
    highp vec4 water;
    highp vec4 clock;
};
highp float hash(highp vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
highp float noise(highp vec2 p) {
    highp vec2 i = floor(p);
    highp vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
highp float fbm(highp vec2 p) { return noise(p) * 0.6 + noise(p * 2.1 + 3.7) * 0.3 + noise(p * 4.3 + 9.1) * 0.1; }
void main()
{
    highp float t = clock.x;
    highp vec2 p = (var_at - water.xy) / water.zw;
    highp float inside = 1.0 - smoothstep(0.62, 1.0, length(p));
    highp vec2 q = vec2(var_at.x * 1.3, var_at.y * 8.5);
    highp float a = fbm(q + vec2(t * 0.11, t * 0.035));
    highp float b = fbm(q * 1.6 - vec2(t * 0.08, 0.0) + 5.2);
    highp float streak = smoothstep(0.6, 0.7, a * 0.62 + b * 0.38);
    highp float swell = pow(sin(var_at.y * 13.0 + a * 5.0 - t * 0.55) * 0.5 + 0.5, 7.0);
    highp float depth = smoothstep(0.35, 0.75, fbm(q * 0.45 + vec2(-t * 0.03, 2.0)));
    highp vec3 colour = mix(vec3(0.2, 0.55, 0.78), vec3(1.0, 1.0, 0.97), step(0.001, streak + swell));
    highp float alpha = max(streak * 0.62, swell * 0.2);
    alpha = max(alpha, (1.0 - step(0.001, streak + swell)) * depth * 0.1);
    alpha *= inside * texture(texture_sampler, var_texcoord0.xy).a * tint.w;
    out_fragColor = vec4(colour * alpha, alpha);
}
