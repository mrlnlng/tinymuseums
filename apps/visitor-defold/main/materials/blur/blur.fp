#version 140

in mediump vec2 var_texcoord0;

out vec4 out_fragColor;

uniform mediump sampler2D scene;

uniform fs_uniforms
{
    // Gaussian pass: xy = one target texel, zw = pass direction (1,0) or (0,1).
    // Solid pass: rgb = the scrim colour, a = its alpha.
    mediump vec4 texel;
    // x = Gaussian sigma in target pixels, y = 0 blur, 1 opaque composite, 2 solid colour, 3 the scene at alpha z,
    // 4 the scene at alpha z inside an arch: x = its foot, w = how far its shade is gone, texel = its middle, half its width, where its curve starts, its top.
    mediump vec4 blur;
};

// CSS blur(Npx) is a Gaussian with sigma N. At the half-resolution blur target the web's 6 px
// closet is sigma 3, so the 17 taps (-8..8) cover 2.67 sigma (98.8% of the weight). The pond's
// 2 px panel (sigma 1) needs only 7 taps (-3..3, 3 sigma) and the rules panel's 3 px the wide one.
const int RADIUS_SMALL = 3;
const int RADIUS = 8;

void main()
{
    mediump vec2 uv = var_texcoord0.xy;

    if (blur.y > 3.5) {
        // The next room, through the doorway the view is going through, in the shade of its edge.
        mediump float rise = max(0.0, uv.y - texel.z) / max(texel.w - texel.z, 0.0001);
        mediump vec2 off = vec2((uv.x - texel.x) / texel.y, rise);
        mediump float inside = 1.0 - length(off);
        mediump float a = blur.z * step(blur.x, uv.y) * smoothstep(0.0, 0.015, inside);
        out_fragColor = vec4(texture(scene, uv).rgb * mix(mix(0.45, 1.0, blur.w), 1.0, smoothstep(0.0, 0.3, inside)) * a, a);
        return;
    }

    if (blur.y > 2.5) {
        // The hall's fading rooms, one whole picture over the other.
        out_fragColor = vec4(texture(scene, uv).rgb * blur.z, blur.z); // premultiplied, as the world is drawn
        return;
    }

    if (blur.y > 1.5) {
        // Solid colour: the close-up's scrim, drawn over the blurred target and its chrome.
        out_fragColor = vec4(texel.rgb, texel.a);
        return;
    }

    if (blur.y > 0.5) {
        // Composite pass: one sample, opaque, upscaled by the sampler's linear filter.
        out_fragColor = vec4(texture(scene, uv).rgb, 1.0);
        return;
    }

    mediump float sigma = max(blur.x, 0.0001);
    mediump vec2 step = texel.xy * texel.zw;
    mediump float two_sigma2 = 2.0 * sigma * sigma;
    mediump float total = 0.0;
    mediump vec4 color = vec4(0.0);
    if (sigma <= 1.3) {
        for (int i = -RADIUS_SMALL; i <= RADIUS_SMALL; ++i) {
            mediump float x = float(i);
            mediump float w = exp(-(x * x) / two_sigma2);
            color += texture(scene, uv + step * x) * w;
            total += w;
        }
    } else {
        for (int i = -RADIUS; i <= RADIUS; ++i) {
            mediump float x = float(i);
            mediump float w = exp(-(x * x) / two_sigma2);
            color += texture(scene, uv + step * x) * w;
            total += w;
        }
    }
    out_fragColor = vec4(color.rgb / total, 1.0);
}
