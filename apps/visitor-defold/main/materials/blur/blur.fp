#version 140

in mediump vec2 var_texcoord0;

out vec4 out_fragColor;

uniform mediump sampler2D scene;

uniform fs_uniforms
{
    // xy = one target texel, zw = pass direction (1,0) or (0,1)
    mediump vec4 texel;
    // x = Gaussian sigma in target pixels, y = 1 for the final opaque composite
    mediump vec4 blur;
};

// 9 taps, -4..4. At half resolution the web's 6 px closet blur is sigma 1.5, so this covers 2.7
// sigma; the pond's 2 px posts are sigma 0.5 and narrower.
const int RADIUS = 4;

void main()
{
    mediump vec2 uv = var_texcoord0.xy;
    mediump vec4 color;

    if (blur.y > 0.5) {
        // Composite pass: one sample, opaque, upscaled by the sampler's linear filter.
        color = texture(scene, uv);
    } else {
        mediump float sigma = max(blur.x, 0.0001);
        mediump vec2 step = texel.xy * texel.zw;
        mediump float two_sigma2 = 2.0 * sigma * sigma;
        if (sigma <= 0.6) {
            // The pond's 2 px blur is sigma 0.5 at half resolution: a 3-tap kernel already has
            // 99.9% of the Gaussian's weight, so skip the other six taps.
            mediump float w1 = exp(-1.0 / two_sigma2);
            color = texture(scene, uv) + (texture(scene, uv + step) + texture(scene, uv - step)) * w1;
            color /= (1.0 + 2.0 * w1);
        } else {
            mediump float total = 0.0;
            color = vec4(0.0);
            for (int i = -RADIUS; i <= RADIUS; ++i) {
                mediump float x = float(i);
                mediump float w = exp(-(x * x) / two_sigma2);
                color += texture(scene, uv + step * x) * w;
                total += w;
            }
            color /= total;
        }
    }

    out_fragColor = vec4(color.rgb, 1.0);
}
