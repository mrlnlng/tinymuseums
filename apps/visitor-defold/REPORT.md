# Tiny Museums · Defold migration: Milestone A experiment results

**Branch / commits:** `gamma`. The prototype is `c2a7ec5`, and the graph update is `58a0e6f`.
- The handoff was reviewed at `2ecacc8`. Gamma had moved to `7fc97f1`, so every baseline was re-measured at `7fc97f1`, not taken from the historical report.

**Scope:** one hall bay only, per the assignment.

**Product context:** `.agents/PROJECT.md` exists in this checkout, and the workers read §1.

## 1. What was built (`apps/visitor-defold/`)

| Path | Contents |
|---|---|
| `game.project`, `input/game.input_binding` | Portrait project. Semantic input actions: touch/mouse press, drag and release; keyboard left, right and jump. `custom_resources = /assets/masks`; sprite `max_count = 512` |
| `main/hall.collection`, `hall.script`, `bunny.go`, `item.go`, `camera.go` | One collection with an orthographic camera, the bunny, and items spawned from the fixture. The backdrop strips (wallpaper, baseboard, floor) are tiled |
| `lua/camera.lua`, `lua/traversal.lua`, `lua/config.lua` | Plain Lua modules, no engine API, ported from `cameras.ts`, `traversal.ts` and part of `config.ts` |
| `main/hit.lua`, `main/fixture.lua` | Alpha-mask hit testing and bay layout data in legacy world units |
| `assets/hall/*.png`, `hall.atlas`, `assets/masks/*.mask`, `assets/SOURCES.md` | 9 sprites and 30 pre-built masks (128 KB), with source and output sha256 for each |
| `tools/export-fixture.mjs`, `tools/parity.mjs` | Fixture export from committed webp, and the parity check against `hit.ts` |
| `test/`, `scripts/test.sh`, `scripts/build.sh`, `scripts/smoke-html5.mjs` | Lua tests, release builds, and an HTML5 launch-and-tap smoke test |
| `toolchain/` | Pinned and checksummed downloads (bob.jar, Java 25 runtime, LuaJIT), gitignored |
| `bench/legacy/`, `bench/defold/`, `bench/COMPARISON.md` | Measurement harness, raw runs, side-by-side screenshot |
| `/.github/workflows/defold-ios.yml` | Manual macOS job that signs the iOS build. Written, not yet run |

**Chosen bay: the entrance lobby**
- **Backdrop:** wallpaper, baseboard and floor.
- **Wall pieces:** the door and the Christmas tree.
- **The overlap case:** the help-center booth (z 0.4) sits in front of the help cat (z 0.35).
  - A tap through the booth's transparent window must select the cat.
  - A tap on the booth's painted pixels must select nothing.
  - The booth is a blocker (`blocks = true`), not interactive. The door is selected by its whole rectangle (`mask = false`).
- **Bunny:** the flat idle sprites `bunny-left` and `bunny-right`.

**Left out on purpose:**
- **Paintings:** hall paintings are user uploads stored in the database, and there were to be no writes to live services. The committed `public/assets/artwork-*.jpg` look like Ghibli fan art with unclear rights.
- **Plaque and signpost:** drawn procedurally (a stretching routine and an inline SVG), and not needed for the hit or camera work.

## 2. Toolchain and versions
- **Defold:** 1.14.1 stable, engine sha1 `ee283d4dad9fa451dd6399d83602e1dc25133681`.
- **bob.jar:** sha256 `f47e0d21fee84c3c1f56adfe5feb1c328f83df9e4fe26f2616a5392b9b710b45`. The copies on d.defold.com and the GitHub release are identical.
- **Java 25 is required:** Bob 1.14.1 is class-file version 69. The system Java 21 fails with `UnsupportedClassVersionError`. A pinned Temurin JRE 25.0.4.1+1 is downloaded, sha256 `1731a34baadec5479258ea0202e4d5d865d2efeee60cb0c7d7eb056fe96ca219`.
- **LuaJIT 2.1 (tests):** built from source at commit `ea9eb7edb5eac4a9d175d74523db34fac0fa5180` (tarball sha256 `338a5640be00b89fd0a2a027a7433fcbbb4d006be840d216d84151386b5bcdf7`). The parity tool builds its own copy at `63c8f1a9b479ba5518cf6a170ff7729178bc3cfd`.
- **Other tools:** Node 22.23.2, Playwright 1.63.0 with Chromium 153.0.8010.12, wine 10.0, Next 15.5.24 (legacy).
- **Bob platform IDs:**
  - Working: `x86_64-win32`, `x86_64-linux`, `arm64-linux`, `x86_64-macos`, `arm64-macos`, `arm64-ios`, `arm64_sim-ios`, `armv7-android`, `arm64-android`, `wasm-web`, `wasm_pthread-web`.
  - Rejected: `js-web`, `x86-win32`, `x86_64-ios`, `x86_64-osx`.

**Build command** (from `apps/visitor-defold`):
```
toolchain/jre/bin/java -jar toolchain/bob.jar --platform <wasm-web|x86_64-win32|arm64-ios> \
  --variant release --archive --bundle-output dist/<p> resolve build bundle
```
For iOS signing, add `--identity "<cert CN>" --mobileprovisioning <file>`. That's done in the CI workflow, since codesign only exists on macOS.

**Other commands:**
```
toolchain/fetch-bob.sh
scripts/test.sh                                   # 17 passed, 0 failed
node tools/export-fixture.mjs && node tools/parity.mjs
scripts/build.sh html5|windows|ios
node scripts/smoke-html5.mjs
node bench/defold/compare.mjs && node bench/defold/summarize.mjs
```

## 3. Platform status

| Platform | Built | Launched | Tested end to end |
|---|---|---|---|
| HTML5 (`wasm-web`) | Release bundle | Headless Chromium, 390x844 @ DPR 3 | Walking and camera follow. Three taps: door → `door`, cat through the booth window → `help-cat-1`, booth over the cat → `none`. All pass, re-run independently by the orchestrator |
| Windows x64 | Release bundle, `TinyMuseums.exe` 8,126,792 B | wine 10.0 only (throwaway prefix). The full scene draws at 390x844 | No input tested. No real low-end Windows PC |
| iOS arm64 | Unsigned `.app` (Mach-O arm64, 3,260,520 B) and `.ipa` (2,919,898 B) | No, there's no Mac or device | No. The CI signing workflow is ready and waits on Apple Developer secrets |

## 4. Hit-test parity (requirement: zero differences)
```
masks: 30 sprites, 6645870 decisions (exact + expanded), 0 differences
picks: 424760 taps over the entrance bay, 7966 on the cat through the booth's transparent area, 0 differences
total: 7070630 decisions, 0 differences
```
- **Reference:** `hit.ts` is imported directly through Node 22 type stripping (`registerSpriteMask`, `isPaintedAt`, `pickPainted`). Masks load as in `assets.ts loadMasks()`.
- **Rules:** alpha threshold 32, expanded radius 3 mask pixels (square), the vertical flip and bounds as in `hit.ts`.
- **Grid:** three samples per mask pixel plus both edges.
- **Mutation check:** three deliberately broken versions each failed the check:
  - removing the vertical flip: 1.2M differences;
  - letting the booth return itself: 71,455;
  - reversing z order: 3,834.
- **Masks are built offline,** not on the first interaction. In the running engine, `hit.load("help-cat-1")` gives 117x128.
- The parity check was re-run independently by the orchestrator.

## 5. Engineering findings during the build
1. **A guarded `require` breaks bundling.** Bob only bundles modules named in a plain `require "x"`, so a `pcall(require, …)` guard silently drops the file from the build. A plain require of a missing file fails the build instead.
2. **High-DPI camera bug.** At DPR 3, `window.get_size()` and `action.screen_x/y` are both in device pixels and agree, so input needs no scaling. The fixed orthographic camera, though, measures the window in CSS pixels, which made the hall 3× zoomed in. The fix is to divide the orthographic zoom by `window.get_display_scale()`. This was only verified in the browser; the wine run had a display scale of 1.
3. **Presses must last more than one frame.** The engine reads the mouse once per frame, so instant synthetic clicks were missed. Tests hold each press for 100 ms.
4. **Release builds drop `print()`.** The test marker `TM_PICK <name>` goes through `html5.run("console.log(...)")` on the web, and falls back to `print` elsewhere.
5. **Atlas images can't repeat.** The backdrop is about 130 tiled sprites, which overflowed the default limit of 128.
6. **Camera limits differ slightly.** Legacy stops its camera at the door and gift-shop edges (`cameraBounds`). The prototype stops at the room's ends. That's fine for one bay.
7. **The repo-root `.gitignore` ignores every `scripts/` folder.** An exception `!/scripts/` was added inside `apps/visitor-defold`.

## 6. Measurements

**Setup**

| Setting | Value |
|---|---|
| Browser | Chromium 153, headless, SwiftShader software GL (no GPU) |
| CPU | 20× slowdown via CDP |
| Screen | 390x844 CSS px at DPR 3 (canvas 1170x2532) |
| Input | Touch via CDP |
| Network | Unthrottled loopback |
| Runs | 5 cold + 5 warm per version, alternating Defold / legacy run by run |
| Cold / warm | Cold: a fresh browser context. Warm: the same context after a priming visit |

**Legacy setup:**
- A production build (`next start`) of `7fc97f1`, built in a scratchpad copy.
- Local Docker Postgres 16 (epoch 33, 103 slots) and local media files.
- Presence turned off. `/api/visit` returns 500 under prod locally.

**Defold setup:**
- The release `dist/html5` build.
- Static server with `application/wasm`, `ETag` and `Cache-Control: no-cache`.

### 6a. Side by side (median, n=5)

| Metric | Defold cold | Legacy cold | Defold warm | Legacy warm |
|---|---|---|---|---|
| First non-blank canvas frame | 1024 ms | n/a (behind the curtain) | 1003 ms | n/a |
| Visible ready (Defold settled frame / legacy curtain gone) | **2381 ms** | 7330 ms | 2347 ms | 8737 ms |
| Legacy stage-ready (curtain still up) | — | 5246 ms | — | 5119 ms |
| Bytes to ready | 4.83 MB | 4.80 MB at stage-ready / 5.36 MB at curtain gone | 3.0 KB (304s) | 0.478 MB |
| Swipe → first changed frame (from first pointermove) | 850 ms | 956 ms | 852 ms | not measured |
| Walking frame interval p50 / p95 | 66.6 / 66.7 ms | 50 / 66.6 ms | 66.6 / 66.7 ms | 50 / 66.6 ms |
| Frames in the 3 s drag | 63 | 76 | 62 | 77 |

**Byte breakdown:**
- **Defold cold:** wasm 3.03 MB, js 0.32 MB, archive 1.47 MB, images 0. The total was identical in all runs: 4,827,421 B.
- **Legacy cold:** js 0.49 MB, images 1.15 MB, other 3.16 MB. The 3D bunny model `bunny-rig-v2-dressed.glb` is about 2.56 MB, and `hall.mp3` 0.45 MB.

**Other details:**
- **Defold init timing:** the release engine only logs "Running..." at about 0.95 s; nothing finer is visible.
- **Defold warm bytes:** these are only revalidation headers. A long max-age host would give 0.

Raw runs: `bench/defold/results/raw.json`, `bench/legacy/results/raw.json`. Method details: `bench/COMPARISON.md`, `bench/legacy/BASELINE.md`.

### 6b. Legacy-only baseline (`bench/legacy/BASELINE.md`, the earlier separate run)

| Metric (median, n=5) | Cold | Warm |
|---|---|---|
| Nav → hall ready | 5261 ms | 5213 ms |
| Nav → curtain gone | 7385 ms | 8754 ms |
| Bytes at ready | 4.89 MB | 0.476 MB |
| Bytes at first bay painted | 6.21 MB | 0.52 MB |
| Nav → first painting painted (proxy; includes a scripted 3-swipe walk) | 18.4 s | 18.5 s |
| Swipe latency, from cameraX change (instrumented build) | 521 ms | 194 ms |
| Swipe latency, pixel diff, 5 separate visits | 1085 ms (range 1066–1351) | — |
| Walking p50 / p95 | 50 / 66.6 ms | 50 / 66.6 ms |

- **Verification:** an extra cold run fell inside the spread.
- **No Start button:** `/museum` loads straight in behind a curtain, so "Start" was taken to be navigation start.
- **Pixel-ratio governor:** legacy lowers its canvas from 1170x2532 to 390x844 under throttle.

### 6c. HTML5 release bundle

| File | Bytes |
|---|---|
| TinyMuseums.wasm | 3,026,820 |
| TinyMuseums_wasm.js | 255,699 |
| TinyMuseums_pthread.wasm | 3,041,503 |
| TinyMuseums_pthread_wasm.js | 278,097 |
| dmloader.js | 62,483 |
| index.html | 9,721 |
| archive (5 files; the atlas is uncompressed RGBA) | 1,469,698 |
| **Total on disk** | **8,144,029** |

A page load fetches one wasm/js pair, about 4.83 MB. The pthread pair is only used on cross-origin-isolated pages.

## 7. Visual comparison
Source: `bench/defold/side-by-side-1170x2532.png`, both versions at the start view.

**Matches:**
- The door, arch, tree, gift and wall pattern sit at the same positions.
- The floor line is at the same height.
- The bunny is 486 px tall in Defold against 475 px in legacy (within 2%).

**Differs:**
- **Bunny:** legacy is a 3D rig in a different pose; Defold uses a flat idle sprite with arms up.
- **Wall colour:** the Defold wall is darker (RGB 119,23,53 vs 126,33,58), because the lighting gradient isn't ported.
- **Missing from Defold:**
  - the bunny's floor shadow;
  - the garland;
  - the "Visitor Center" sign;
  - the left pillar and wave button;
  - the HUD (minimap, home, settings and chat buttons).
- **Alpha edges:** inspected by eye only.

## 8. Interpretation
1. **The toolchain and art are proven.** Builds work for all three targets from Linux, the bay geometry is reproduced, and the hit decisions exactly match `hit.ts`.
2. **The startup gain isn't proven for the product.** Defold loads far less (no paintings, audio, 3D model, HUD or network).
3. **Responsiveness has not improved.** Swipe-to-movement is about 850 vs 956 ms. Defold walking is slower (15 vs 20 fps), and the p95 is equal. For a near-empty scene that's a red flag. Neither version meets the handoff's targets (p95 frame ≤ 33.3 ms, p95 input ≤ 100 ms) under this lab setup.
   - **Suspected causes, not yet confirmed:** fill cost from rendering 9× more pixels in software GL than legacy's governed canvas, the 130 tiled sprites, input polling, and the traversal ramp-up.
4. **The engine is a fixed cost** of about 3.35 MB (wasm + js) before any art. The art can shrink with texture compression.

## 9. What was ported to Lua
- **Ported:** camera (`cameras.ts`), traversal (`traversal.ts`), part of the config, and hit testing (`hit.ts`), plus one new scene controller.
- **Tests ported:**
  - all of `traversal.test.ts`;
  - the movement-step and frame-rate cases from `frame-clock.test.ts`;
  - `camera-bounds.test.ts`;
  - extra checks for frustum, portrait size, floor anchoring and world_point.
- **Not ported:**
  - `layout.ts` (the rest of the hall, doors, café, gift shop), the intro walk, holding/sitting, the free decorating camera, the mouse wheel;
  - paintings and gallery loading, the atelier, pond and fishing, the three minigames;
  - personal rooms, letters, economy, outfits;
  - chat and presence, sound, photo capture, HUD, auth, saves, and every network call.

## 10. Status and open items

> **Sections 6–8 are superseded by this section.** Their numbers came from the starter build and a swipe method that inflated every frame. Use the rerun below.

### 10.1 Trace and fix (`bench/defold/TRACE.md`)
- **Cause 1, compositing:** 53.7 ms of each 64 ms frame went to copying the full 1170x2532 canvas into the page (ReadPixels 27.8 ms). Lua update was 0.8–1.7 ms. Input reached the next engine frame in 2.7 ms, and traversal has no ramp-up.
- **Cause 2, half-speed game time:** `engine.max_time_step` defaults to 1/30 s, so below 30 fps the bunny walked at half speed in real time.
- **Fixes:**
  - `lua/quality.lua`, a direct port of `quality.ts` with 7 ported tests, sets the canvas pixel ratio;
  - `[engine] max_time_step = 0.25`, the web visitor's pause limit;
  - a drag that returns to its start no longer counts as a tap.
- **Skipped:** backdrop quads and texture compression. The trace showed neither was a bottleneck.
- **Pixel change:** the unthrottled start view is pixel-identical to `c2a7ec5`. Under throttle (ratio 1.5), 0.08% of pixels differ by more than 40 levels.

### 10.2 First gallery bay with local paintings
- **Pieces:** the 4 pieces the local web hall shows in gallery-1 (epoch 33, slots 0–3; `frame/v6.avif` from `.data/media`):
  - "Jiji Learns to Fish"
  - "Totoro's Starry Night"
  - "Mononoke's Meadow"
  - "Kiki on an Art Retreat"
- **Delivery:** they stream at runtime as PNGs (the handoff's additive PNG derivative), because Defold's `image.load` can't decode AVIF.
- **Load path:** `http.request` → `image.load_buffer` → `resource.create_texture` → `resource.create_atlas` → sprite.
- **Download:** the starting archive stays at 1.65 MB. Baking the paintings into the atlas had made it 9.31 MB.
- **Taps:** paintings are rectangles, nearest first, with no alpha test, as in `scene.ts hitTest`. Parity now covers 7,903,685 decisions with 0 differences, including gallery taps and the gallery layout against `computeLayout`.
- **Smoke test:** 8 checks pass on release. A 3 s delay on every painting and a forced 404 pass too.
- **Windows debug build under wine:** it loads all 4 from a local server, and with no server it fails cleanly.

### 10.3 Fair rerun (`2c44438`; `bench/defold/analysis2.md`, raw in `bench/defold/results-2/`)
Same lab: Chromium 153, SwiftShader, 20× CPU, 390x844 @ DPR 3. n=5 cold, alternating with legacy, compositor screencast capture on both sides.

| Metric (median, cold) | Defold | Legacy |
|---|---|---|
| Visible ready | **2.2 s** | 6.9 s |
| Swipe → first changed frame | **31 ms** | 78 ms |
| Walking frame p50 / p95 | **33 / 33 ms** (about 30 fps) | about 50 ms (about 20 fps) |
| Bytes at ready | 5.01 MB | 5.25 MB |
| Bytes by the first painting shown | 11.63 MB | 6.2 MB |
| First painting shown, after arriving at the bay | 855 ms | — |
| JS heap | 15 MB | — |

**Interpretation:**
- **Lab targets met:** Defold now meets the handoff's lab targets (p95 frame ≤ 33.3 ms, swipe ≤ 100 ms). Legacy misses the frame target.
- **Bytes are the clear loss:** 1.65 MB PNG per painting against about 150 KB AVIF.
- **Lab only:** these are still lab numbers, not device numbers.

### 10.4 Later work (another session; see `MIGRATION.md`, uncommitted at the time of writing)
The owner's separate session continued with a Phase 0/1 production plan:
- **Smaller paintings:** 640 and 1024 px PNG tiers. Painting bytes to the first gallery fell from 6.63 MB to 4.03 MB.
- **Paintings load in turn:** a queue that loads the nearest painting first, with cancellation and placeholders.
- **Halo bug fixed:** a premultiplied-alpha halo on frame edges.
- **Rooms:** load and unload through collection proxies. Over 10 room cycles, painting textures return to 0 bytes on each leave.
- **Full hall:** `layout.ts` is ported to Lua (400 random halls, 0 differences), with paginated loading via `/api/hall` across all 26 slots.
- **Open:** one PNG decode stalls 260–450 ms at 20× slowdown, against a 100 ms target. The proposed next step is a trace on a real device before decoding off the main thread or using compressed textures. `MIGRATION.md` is the source of truth for that work.

### 10.5 Recommended next steps
- **Measure on real hardware first:** the target older iPhone, both native (via the CI signing workflow) and Safari, and a real low-end Windows PC. Every number so far comes from SwiftShader under 20× throttle.
- **Painting bytes:**
  - Compare the WebP extension, compressed textures and JPEG for opaque pieces against the 150 KB AVIF baseline.
  - A PNG derivative needs a worker pipeline change, backfill and a decision on its size budget.
- **Go/no-go:** gate Milestone B on the device numbers. That means p95 input ≤ 100 ms and p95 frame ≤ 33.3 ms on the phone, plus an acceptable stall when a painting decodes.

**Strategic note (orchestrator's view, for the owner):** ship iOS first as a native shell (Capacitor/WKWebView) around the existing web visitor:
- Same origin, so the `tm_member` cookie and write protection keep working.
- Bundle the museum art, and add haptics, saving photos to the camera roll, and lifecycle handling to address App Review 4.2.
- Keep Defold as a parallel experiment, and port only if it clearly beats the web version on a real device.

**Conflict to resolve:** commit `6daad0a` says the app will play **sideways** (`PLAY_SIDEWAYS` on for the app). The handoff and the Defold prototype are **portrait**. This needs an owner decision before more Defold scene work.

**Owner decisions needed:**
1. Art for paintings: seeded test artwork in a local database, or committed art cleared for use.
2. Apple Developer account and signing secrets for the CI workflow: `IOS_P12_BASE64`, `IOS_P12_PASSWORD`, `IOS_PROVISION_BASE64`, `IOS_IDENTITY`.
3. Oldest supported iPhone and iOS version.
4. Confirm the bundle ID `com.inspiratiq.tinymuseums`.
5. The reference low-end Windows PC.
6. App orientation: portrait or sideways.
7. Go/no-go on the native shell versus the full Defold port.

**Not verified anywhere yet:** real GPU, real phone, real network, touch on a device, native high-DPI on Windows/macOS/iOS, and whether the iOS build stays upright. The iOS Info.plist template also lists landscape.
