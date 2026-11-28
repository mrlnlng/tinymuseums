# Why swiping and walking were slow in the Defold HTML5 build

Conditions as in `../COMPARISON.md`: headless Chromium, SwiftShader, 390x844 CSS px at DPR 3, CDP CPU
throttle 20x, CDP touch. Gesture: the COMPARISON swipe (press, hold 100 ms, 12 moves 17 px apart),
then a 3 s sinusoidal drag (+-150 px, 1.5 s period).

- `trace.mjs <bundle> <out.json>` records the Chrome trace (`Tracing.start` over a CDP session).
- `analyze-trace.mjs <trace.json>` splits it per engine frame.
- `latency.mjs <bundle> [runs]` reruns COMPARISON's swipe-latency and walking-interval metrics
  without the legacy server.
- `trace.settings` (`profiler.performance_timeline_enabled = 1`) adds the engine's profiler scopes to a
  debug build.

The traces are in `traces/`. They are gitignored because each is 17-27 MB.
- `before-release.json`: the release build at c2a7ec5.
- `before-debug-profiler.json`: a debug build with `trace.settings`.
- `before-instrumented.json`: the release build plus temporary Lua timing markers, not kept.
- `after-release.json`: the release build of the fixed tree.

## Before (c2a7ec5): per engine frame during the 3 s drag

Frame interval p50 64.1 ms, p95 75.2 ms (54 frames).

| Where the 64 ms went | ms / frame | Source |
|---|---|---|
| Compositor commit of the WebGL canvas: `Commit > LayerTreeHost::DoUpdateLayers` | **53.7** | renderer main thread |
| - of which `GLES2::ReadPixels` (the 1170x2532 drawing buffer read back for software compositing) | 27.8 (17.4 of it waiting for the GPU process) | |
| - the rest: copying the 11.8 MB frame into the compositor | ~26 | |
| Engine frame: Lua update plus render submission (`FireAnimationFrame`) | 5.6 | renderer main thread |
| - Lua `update()` alone | 0.8-1.7 | `socket.gettime` markers |
| GPU fill, SwiftShader drawing the frame | 15.1 | `CrGpuMain` (overlaps the readback wait) |
| Touch dispatch | 0.5 | |

- **Input polling delay.** The gap from a touchmove to the next engine frame was p50 2.7 ms and at
  most 4.4 ms. The Lua drag handler ran 5 ms after the page's first touchmove.
- **Ramp-up in traversal.lua.** None. The camera moved in the same engine frame as the first drag
  event (`TM_CAMMOVE frames=0`, 1.5-4.2 ms after it).
- **Engine profiler (debug build).** The trace has the engine's scope names (Update, Render,
  DrawRenderList, ...) but not their durations: the start of each measure carries `startTime: 0`.
  The release rAF total and the Lua markers above stand in for that split.

### Second cause, found while testing the fix: game time ran at half speed

`engine.max_time_step` defaults to 0.0333 s. A debug log of `dt` under the throttle read 0.0333 every
frame, while 30 frames took 1.82 s of wall time (about 60 ms each). So `update()` was given half the
real elapsed time. `traversal.lua` is frame-rate independent, but on any device below 30 fps the bunny
and a flung camera moved at about half speed in real time. The web visitor's rule is different: steps
of at most 0.05 s, and a pause longer than 0.25 s is not caught up (`frame-clock.ts`, ported as
`Traversal.steps`).

### Why the swipe looked like 850 ms

COMPARISON measured the swipe with `preserveDrawingBuffer` on, plus a 2D-canvas copy of the full
1170x2532 canvas on every rAF. Under the throttle that made each frame about 350 ms. `latency.mjs`
reproduced the effect on c2a7ec5 (instrumented release build): 728 ms, with the change visible in the
second sampled frame. The engine was not slow to react. It moved the camera in the first frame after
the drag, but each frame took about 350 ms.

## Fixes, kept only where the trace pointed

1. **Canvas resolution follows the web hall's pixel-ratio governor.** `lua/quality.lua` is a
   line-for-line port of `apps/web/src/features/hall/scene/quality.ts`: the same steps
   (3, 2.5, 2, 1.5, 1.25, 1), overload jump, slow-window rule and pause handling. Its 7 tests are
   ported from `quality.test.ts`.
   - `hall.script` feeds it each frame's duration, ignoring the first 3 s (`SETTLE_MS` in
     `stage.ts`).
   - It applies a ratio by replacing `Module.getPixelRatio`, which both the loader's canvas sizing and
     the engine's display scale read, then dispatching `resize`.
   - It runs on the web only.
   - This addresses the 54 ms commit, which scales with canvas pixels, and the 15 ms of GPU fill.
2. **`[engine] max_time_step = 0.25`** in `game.project`. `update()` now gets real elapsed time up
   to the web visitor's 0.25 s pause limit, and `Traversal.steps` splits it into steps of at most
   0.05 s.
3. **A press that wanders past the tap slop is a drag**, even if it ends where it started. Before
   this, the round-trip drag logged a `TM_PICK door`.

Not done, because the trace doesn't justify them:
- **Repeating-texture quads instead of about 130 backdrop sprites.** The whole engine frame,
  including render submission, was 5.6 ms before and 4.8 ms after. Sprites outside the view are
  culled, and GPU fill is now 3.2 ms per frame.
- **Texture compression.** Nothing in the trace is texture-bound. SwiftShader has no ASTC or ETC, so
  Basis textures would only add transcoding at load. It would cut download bytes, not frame time.

## After: per engine frame during the 3 s drag (`after-release.json`)

| | Before | After |
|---|---|---|
| Engine frame interval, trace, p50 / p95 | 64.1 / 75.2 ms | 22.1 / 28.5 ms |
| Engine frames in the drag window | 54 in 3.5 s | 145 in 3.3 s |
| Canvas during the drag | 1170x2532 | governor-lowered (780x1688 to 390x844 across runs) |
| Compositor commit (`DoUpdateLayers`) | 53.7 ms | 12.7 ms |
| - `GLES2::ReadPixels` | 27.8 ms | 5.7 ms |
| Engine frame (rAF: Lua plus render submission) | 5.6 ms | 4.8 ms |
| GPU fill (`CrGpuMain`) | 15.1 ms | 3.2 ms |
| Touchmove to next engine frame, p50 | 2.7 ms | 0.8 ms |
| Swipe, `latency.mjs` (COMPARISON method, n=1) | 728 ms (2 sampled frames) | 113 ms (3 sampled frames) |
| Walking rAF interval, `latency.mjs`, p50 / p95 (n=1) | 66.6 / 66.8 ms | 33.3 / 49.9 ms |
| Game time per real second at low frame rates | about 0.5 s | 1 s (up to 0.25 s per frame) |

The legacy visitor, in COMPARISON, measured a 956 ms swipe and a 50 / 66.6 ms walk.

The `latency.mjs` rows are single runs. The n=5 rerun of both builds, with screencast capture, is in
`../COMPARISON.md` ("Rerun after the trace fixes").

## Look

- **Unthrottled start view.** The smoke screenshot is pixel-identical to the c2a7ec5 one: mean absolute
  difference 0, 0 % of pixels changed. The governor stays at ratio 3 when frames keep up.
- **Throttled start view.** After the governor stepped down to 585x1266 (ratio 1.5),
  `traces/after-throttled-start.png` against the c2a7ec5 start view: mean absolute difference
  0.71 / 255, 28 % of pixels differ by any amount, 0.08 % by more than 40 (softer edges). This is the
  same trade the web hall makes when its governor lowers the ratio.
