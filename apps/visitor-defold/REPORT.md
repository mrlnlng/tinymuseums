# Milestone A experiment: one-bay Defold hall · report

28 Nov 2026 · source `gamma` @ 7fc97f1 (the handoff reviewed 2ecacc8; gamma has moved since, so baselines were re-measured) · nothing committed yet.

## What was built
`apps/visitor-defold/` is a Defold 1.14.1 project with the entrance lobby bay drawn from committed museum art:
- **Scene:** wallpaper, baseboard and floor tiles, the door, the Christmas tree, the help-center booth with the help cat behind it, and the bunny.
- **Controls:** portrait camera, keyboard plus touch/mouse press-drag-release.
- **Rules ported to Lua:** camera and movement, from `cameras.ts`/`traversal.ts`.
- **Hit masks:** built offline using the convention in `hit.ts`.

| Path | What |
|---|---|
| `game.project`, `input/`, `main/` | Project, input bindings, hall collection, controller (`main/hall.script`) |
| `lua/` | Pure camera/traversal/config modules (no engine calls) |
| `main/hit.lua`, `main/fixture.lua` | Mask hit test + bay fixture in legacy world units |
| `assets/hall/`, `assets/masks/`, `assets/SOURCES.md` | 9 PNGs + atlas, 30 masks, source/output sha256 table |
| `tools/export-fixture.mjs`, `tools/parity.mjs` | Fixture export and hit parity against `hit.ts` |
| `test/`, `scripts/test.sh`, `scripts/build.sh`, `scripts/smoke-html5.mjs` | Lua tests, release builds, HTML5 launch + tap test |
| `toolchain/` | Pinned bob.jar, Temurin JRE 25, LuaJIT (downloaded, checksummed, gitignored) |
| `bench/legacy/`, `bench/defold/`, `bench/COMPARISON.md` | Baseline and side-by-side measurement harness, raw runs |
| `/.github/workflows/defold-ios.yml` | Manual macOS job that builds and signs iOS (not run yet; needs Apple secrets) |

## Versions
- **Defold:** 1.14.1, engine sha1 `ee283d4dad9fa451dd6399d83602e1dc25133681`.
- **bob.jar:** sha256 `f47e0d21fee84c3c1f56adfe5feb1c328f83df9e4fe26f2616a5392b9b710b45`.
- **Java:** Bob 1.14.1 needs **Java 25** (class file version 69). The system Java 21 can't run it.
- **Other tools:** Node 22.23.2, Playwright 1.63.0, Chromium 153, wine 10.0.

## Commands (from `apps/visitor-defold`)
```
toolchain/fetch-bob.sh                 # pinned bob + JRE
scripts/test.sh                        # 17 passed, 0 failed
node tools/export-fixture.mjs && node tools/parity.mjs   # 7,070,630 decisions, 0 differences
scripts/build.sh html5|windows|ios     # = java -jar bob.jar --platform <wasm-web|x86_64-win32|arm64-ios> --variant release --archive --bundle-output dist/<p> resolve build bundle
node scripts/smoke-html5.mjs           # 390x844 @ DPR3; walk + 3 taps
node bench/defold/compare.mjs && node bench/defold/summarize.mjs
```

## Platform status
| Platform | Built | Launched | Tested |
|---|---|---|---|
| HTML5 (wasm-web) | release | headless Chromium | walk; taps door / cat through the booth window / booth blocks → all correct |
| Windows x64 | release, 8.1 MB exe | wine 10.0 only (scene draws) | no input tested; no real low-end PC |
| iOS arm64 | unsigned .ipa 2.9 MB | no (needs a Mac and a device) | CI signing workflow written, not run |

## Hit parity
`hit.lua` was checked against `hit.ts` over 30 sprites:
- **Masks, exact and expanded:** 6,645,870 decisions.
- **Taps over the bay:** 424,760, including 7,966 through the booth's transparent window to the cat.
- **Result:** 0 differences.
- **The check catches errors:** three deliberately broken versions each failed it.

## Measurements
Chromium headless, SwiftShader (no GPU), 20× CPU, 390x844 @ DPR 3, loopback, n=5 per cell, alternating A/B.

| Metric (median) | Defold cold | Legacy cold | Defold warm | Legacy warm |
|---|---|---|---|---|
| Visible ready (Defold settled / legacy curtain gone) | **2.38 s** | 7.33 s | 2.35 s | 8.74 s |
| Bytes to ready | 4.83 MB | 5.36 MB at curtain gone | 3 KB (304s) | 0.48 MB |
| Swipe → first changed frame | 850 ms | 956 ms | 852 ms | — |
| Walking frame p50 / p95 | 66.6 / 66.7 ms | 50 / 66.6 ms | 66.6 / 66.7 | 50 / 66.6 |

Raw runs: `bench/defold/results/raw.json`. The legacy-only baseline is in `bench/legacy/BASELINE.md`. Visual comparison: `bench/defold/side-by-side-1170x2532.png`.

**This is not a like-for-like comparison:**
- **Legacy loads more:** the 3D bunny model (2.56 MB), hall music, API calls, the overlay (minimap and buttons), the garland, sign, pillar, the bunny's shadow and wall lighting. None of these are in Defold.
- **Defold draws more pixels:** it renders at full 1170x2532. Legacy's resolution governor drops to 390x844 under this throttle.

**Visual:**
- **Matches:** door, tree, gift, wall pattern and floor line line up, and bunny height is within 2% (486 vs 475 px).
- **Differs:** the Defold wall is slightly darker (119,23,53 vs 126,33,58) because the lighting gradient is missing. The bunny is a flat idle sprite, not the 3D rig. Alpha edges were checked by eye only.

## Findings
1. **Toolchain and art work.** Defold builds for all three targets from Linux. It reproduces the bay's geometry and the hit decisions of `hit.ts` exactly.
2. **Startup looks faster but isn't proven.** 2.4 s vs 7.3 s, but Defold loads much less, so this doesn't show a gain on the full journey.
3. **Responsiveness is no better.** Swipe-to-movement is about 850 ms vs 956 ms, and walking frames are slower (15 vs 20 fps). In a near-empty scene that is a red flag.
   - **Frame rate:** most likely fill cost from rendering 9× the pixels in software, plus about 130 tiled backdrop sprites.
   - **Swipe delay:** not yet explained. Candidates are the one-frame press requirement, the traversal ramp-up, or rendering cost.
4. **Engine size is a fixed cost.** The engine is about 3.35 MB (wasm + js) before any art. The art (1.46 MB) is uncompressed RGBA.

## Recommendation for the next milestone
Don't expand the scene yet. The handoff says: if the smallest scene still stutters, trace it, fix the measured cause and rerun before going further.
1. **Trace the Defold swipe path and frames** at 20×. Separate Lua update, render submission, fill and input polling.
2. **Rerun at matched settings:** cap the Defold render resolution to legacy's effective resolution, draw the wallpaper and floor as one repeating quad each instead of about 130 sprites, enable texture compression, and add a legacy run with the governor pinned.
3. **Measure on real hardware:** run the CI-signed iOS build on the target older iPhone, the HTML5 build in iPhone Safari, and the Windows build on a real low-end PC.
4. **Go or stop:** continue to Milestone B (the QR → hall → pond journey) only if p95 input-to-movement ≤ 100 ms and p95 frame ≤ 33.3 ms on the phone. Otherwise, report back to the owner before porting more.

## Owner decisions needed
- **Paintings:** art for the bay, either seeded test artwork in a local DB or committed art cleared for use. The `artwork-*.jpg` files look like fan art, so they were skipped.
- **iOS:** an Apple Developer account and signing secrets. Also the oldest iPhone and iOS version to support.
- **Bundle ID:** confirm `com.inspiratiq.tinymuseums`.
- **Windows hardware:** which low-end Windows PC to use as the reference.
