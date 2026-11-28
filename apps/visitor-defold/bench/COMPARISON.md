# Defold HTML5 prototype vs legacy Next.js visitor

Same machine, same Chromium 153.0.8010.12 (headless, SwiftShader software GL, no GPU), 390x844 CSS px at DPR 3 (canvas 1170x2532), CDP CPU throttle 20x, touch via CDP `Input.dispatchTouchEvent`, unthrottled loopback network. Versions alternated run by run (Defold, legacy, Defold, ...) in one process, 5 cold + 5 warm each. Legacy = checkout 7fc97f1 prod build (`next start`, local DB, presence off), re-run alongside, so its numbers differ slightly from `legacy/BASELINE.md` (the drag gesture here also holds 100 ms before moving, same as Defold). Defold = `dist/html5/TinyMuseums` (release build, not rebuilt), served by a static server with `application/wasm`, `ETag` + `Cache-Control: no-cache` (warm visits revalidate with 304s, so Defold warm bytes are headers only; a long max-age host would give 0).

## What each side loads (not like-for-like)
| | Legacy | Defold prototype |
|---|---|---|
| Scene | whole hall (entrance, cafe, galleries) streamed in; entrance at the initial camera | one entrance bay only |
| Paintings / pieces | 4 pieces + frames prefetched when walking right (not at the initial camera) | none |
| Bunny | 3D model (`bunny-rig-v2-dressed.glb`, 2.56 MB) + three.js, shown flat-shaded | flat idle sprites, no model |
| Audio | `hall.mp3` (0.45 MB) requested | none |
| Presence / API | `/api/rooms/hall`, presence ticket, visit ping, fonts, UI/HUD DOM (minimap, home, settings, chat buttons, garland, signs) | none (no HUD, no network after load) |
| Engine | Next.js + React + three.js (JS 0.49 MB) | Defold engine wasm 3.03 MB + loader/glue JS 0.32 MB + 1.47 MB archive (`game0.arcd`) |
| Resolution | governor lowers canvas 1170x2532 -> 390x844 during the run | stays 1170x2532 |

## Medians (n=5 each; every run is in `defold/results/raw.json`)
| metric | Defold cold | Legacy cold | Defold warm | Legacy warm |
|---|---|---|---|---|
| First non-blank canvas frame (Defold) | 1024 ms | n/a (canvas sits behind a curtain) | 1003 ms | n/a |
| Visible ready: Defold first settled-look frame / legacy curtain gone | 2381 ms | 7330 ms | 2347 ms | 8737 ms |
| Legacy stage-ready (`onReady`, curtain still up) | - | 5246 ms | - | 5119 ms |
| Bytes to ready, total | 4.83 MB | 4.80 MB at stage-ready (5.36 MB at curtain gone) | 3.0 KB (304s) | 0.478 MB at stage-ready |
| - wasm | 3.03 MB | 0 | 0.3 KB | 0 |
| - js | 0.32 MB | 0.49 MB | 0.9 KB | 0 |
| - archive | 1.47 MB | n/a | 1.5 KB | n/a |
| - images/textures | 0 | 1.15 MB | 0 | 7.8 KB |
| - other (doc, fonts, glb, mp3, json) | 10 KB | 3.16 MB | 0.3 KB | 0.47 MB |
| Swipe to first visibly changed frame (pixel diff, ms from first `pointermove`) | 850 | 956 | 852 | (cold-context visits only) |
| Walking frame interval p50 / p95 (3 s drag) | 66.6 / 66.7 ms | 50 / 66.6 ms | 66.6 / 66.7 ms | 50 / 66.6 ms |
| Walking frames in the 3 s window (rAF samples) | 63 | 76 | 62 | 77 |

Per-run tables: `node defold/summarize.mjs`. Defold's byte total, cold, is identical in all 5 runs (4,827,421 B); legacy cold varied 4.79-4.99 MB at stage-ready. One legacy warm run (r1) was an outlier at 0.77 MB (images not yet cached), the median is robust to it.

## Method (same on both, with the differences stated)
- **Ready.** Defold has no curtain: first non-blank = first sampled canvas frame with mean alpha > 1 (canvas content, via `preserveDrawingBuffer` patch); the engine's console prints "Running..." at ~0.95 s (release engine, so no other init timing is visible). "Settled-look" = first frame after which the 8x8 luma signature stays within 2 units of the last pre-swipe frame (sprites and scene drawn). Legacy visible ready = `.hall-curtain` removed (stage-ready fires ~2 s earlier, then the curtain animates out).
- **Swipe latency.** In-page rAF callback copies the canvas to 48x104 grayscale and diffs consecutive frames; threshold = 2 x idle noise + 0.3 (idle noise was 0 on both). Latency = first frame above threshold minus the page's first `pointermove` timestamp. Needs `preserveDrawingBuffer:true` (injected via a `getContext` patch) on both, in separate visits from the unpatched ones; frames may lag one rAF. The gesture: touchStart, hold 100 ms (Defold samples the mouse once a frame, so a press must outlast one), 12 moves at 16 ms, then end. Pointer-down to first-move was 0.8-1.1 s under throttle on Defold and 1.1-1.5 s on legacy, and is excluded.
- **Walking interval.** rAF callback timestamps during a 3 s sinusoidal drag (+-150 px, 1.5 s period), unpatched visits. It measures page rAF cadence, which both engines drive; legacy ran at bay 1 (painted scene), Defold at its start view.
- **Bytes.** `PerformanceResourceTiming.transferSize` plus the document, grouped by wasm / js / archive (`/archive/*`) / images / other. Cross-check: CDP totals match (Defold cold 4,827,009 B).
- **Cold** = fresh browser context per visit (Defold's cold bytes come from a fresh context separate from its walking visit); **warm** = same context after an unmeasured priming visit.

## Visual comparison
`defold/side-by-side-1170x2532.png` (left legacy entrance at initial camera with curtain gone, right Defold start view; both 1170x2532). Inputs: `defold/results/legacy-lat-1-start.png`, `defold/results/defold-cold-1-B-start.png`. Observed:
- Scene alignment is close: door, arch, tree, gift and wall pattern sit at the same positions; floor line at the same height; the door/tree region differs by ~13/255 on average (8% of pixels > 40, mostly the bunny and edges).
- Bunny size matches (white-pixel bounding box height 475 px legacy vs 486 px Defold, width 414 vs 358). The legacy bunny is a 3D model rendered from the rig; the Defold bunny is a flat idle sprite and strikes a different pose (arms up), so the silhouettes are not identical.
- Colour: Defold wall is slightly darker/more saturated (sample RGB 119,23,53 vs 126,33,58).
- Missing in Defold: all HUD (minimap, home/settings/chat buttons), garland, "Visitor Center" sign, left pillar and wave button, the "swipe to explore" hint, sparkles near the door look similar.
- I did not measure alpha-edge quality or scale per sprite beyond the above; compare the two PNGs by eye for edge halos.

## Caveats
- Not like-for-like (see table): Defold is one empty bay; legacy loads the hall streams, a 3D bunny, audio and APIs. The 3x faster visible ready and equal cold bytes should be read with that in mind: Defold spends its 4.8 MB on engine + wasm, legacy on the model and audio.
- Defold walks at lower frame rate here (15 fps vs 20 fps, 63 vs 76 frames) because it renders full 1170x2532 on software GL under 20x throttle, while the legacy app drops its canvas to 390x844. This is a software-rendering artifact; a real GPU would change it.
- Real devices, GPU and network were not measured; network unthrottled. Defold warm bytes depend on the chosen cache policy (revalidate). n=5, medians only.
- Swipe latency numbers for both come from `preserveDrawingBuffer`-patched visits.
- Legacy server and its data are local only (no live services); the Defold bundle was served as built.

## Files
- Script: `defold/compare.mjs` (both versions), `defold/summarize.mjs`
- Raw: `defold/results/raw.json`, `defold/run.log`, per-visit start screenshots in `defold/results/`
- Side by side: `defold/side-by-side-1170x2532.png`

## Rerun after the trace fixes (`defold/compare2.mjs`, n=5 each, all 40 visits completed)
Same machine, throttle, viewport and touch as above. Defold = the fixed build (pixel-ratio governor, `max_time_step = 0.25`), now with the four bay-1 pieces. Method changes, applied to both sides: frames come from `Page.startScreencast` (compositor frames with timestamps) instead of `preserveDrawingBuffer` plus an in-page readback, so the capture no longer slows the page down. Each visit walks three swipes to bay 1. `python3 defold/analyze2.py` decodes the frames; per-run tables are in `defold/analysis2.md`.

| median | Defold cold | Legacy cold | Defold warm | Legacy warm |
|---|---|---|---|---|
| Visible ready (frame within 12 grey levels of the idle scene) | 2200 ms | 6910 ms | 2181 ms | 7232 ms |
| Settled (within 3 grey levels) | 2200 ms | 10309 ms | 2181 ms | 11886 ms |
| Bytes at ready | 5.01 MB | 5.25 MB | 3.0 KB | 0.48 MB |
| Bytes by the time the bay-1 painting is shown | **11.63 MB** (6.63 MB images) | 6.21 MB (2.41 MB images) | 4.2 KB | 0.52 MB |
| Swipe to first changed frame | **31 ms** (n=4) | 78 ms | 33 ms (n=4) | 57 ms |
| Painting shown, ms after the first pointerdown | 5381 | 7590 | 5200 | 7000 |
| Painting shown, ms after the 3rd swipe ends | 855 | **546** | 842 | 531 |
| Walking interval p50 / p95 | **33 / 33 ms** | 50 / 50 ms | 33 / 33 ms | 50 / 67 ms |
| Walking frames in 3 s | 117 | 75 | 115 | 72 |
| JS heap used (CDP) | 3 MB (+256 MB wasm heap reserved) | 13 MB | 3 MB | 12 MB |
| Canvas during the walk | 780x1688 | 390x844 to 487x1055 | 780x1688 | 390x844 |

What changed since the first comparison:
- **Swipe and walking now favour Defold.** The 850 ms swipe was the capture method plus full-resolution rendering (see `defold/TRACE.md`). With the governor and screencast capture, Defold reacts in about 2 frames and walks at 30 fps, while legacy walks at 20 fps at a lower canvas resolution.
- **Defold's piece images are 11x heavier.** It fetches four full PNGs of about 1.65 MB each (6.6 MB), all at load (done by 2.2 s). Legacy fetches 140-160 KB AVIF frame images for the same four pieces, and only while walking toward them (done by about 13.4 s). Cold, that makes Defold's total to bay 1 11.6 MB against 6.2 MB. This is the biggest gap left, and the fix is in the asset pipeline (`tools/export-fixture.mjs` / `assets/pieces`), not the engine.
- **Defold's camera glide lasts about 300 ms longer.** The pieces are already loaded, so "painting shown after the 3rd swipe" measures camera settle. Frame diffs show Defold's whole view still moving 600 ms after release and only the bunny moving by 1000 ms. Legacy has settled by about 550 ms. The cause (fling decay in `traversal.lua` versus `frame-clock.ts` stepping) is not verified.

Measurement notes:
- Two Defold swipe samples (cold r3, warm r1) are missing, not slow. The idle scene was still changing before the swipe (noise 29 grey levels), so the threshold (58) was never crossed.
- Legacy screencast frames drop to 195x146, with the right half blank, from about 14.5 s (mid-walk) until the end of every legacy visit. That is the shape of a page laid out about twice the viewport width, so the legacy page probably overflows horizontally while walking. Playwright's viewport screenshot (`*-bay1.png`) looks normal. Legacy's painting-shown times are measured on those smaller frames. The overflow itself is not investigated.
- Still not like-for-like: legacy loads the whole hall, a 3D bunny, audio, HUD and APIs; Defold has one bay plus four pieces and no HUD. Software GL only, no real device or network throttling.
