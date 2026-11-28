# Legacy visitor baseline (Next.js + three.js hall), mobile portrait, 20x CPU throttle

Checkout: 7fc97f1844ea37575747e968c2b91cab5afda2e6 (branch gamma). `git status --short` at start: only graphify-out cache churn, untracked `output/`, `skills-lock.json` (no app source changes). Build was made from an rsync copy of the tree (excl. .git/.next/output/graphify-out) in the session scratchpad, so the user's running dev server on :3000 and its `.next` were untouched.

## Environment
| item | value |
|---|---|
| Node | v22.23.2 |
| Next | 15.5.24 (`npm run build`, prod server `next start -p 3457`) |
| Playwright | 1.63.0, Chromium 153.0.8010.12 (headless, chromium-1243), WebGL = ANGLE/SwiftShader (software GL, no GPU) |
| Viewport / DPR | 390x844 CSS px, DPR 3, isMobile + hasTouch (touch via CDP Input.dispatchTouchEvent) |
| Render resolution | canvas 1170x2532 at ready; the app's pixel-ratio governor dropped it to 390x844 (1x) during the run under throttle |
| CPU | CDP Emulation.setCPUThrottlingRate = 20 (set before navigation) |
| Network | none (localhost loopback, unthrottled, no latency) |
| Cache | cold = fresh browser context per run; warm = same context, one unmeasured priming visit then 5 measured visits (HTTP cache and localStorage kept). Server-side data memo was warmed. |
| Data | local Postgres (docker `tiny-museum-db`, epoch 33, 103 slots), media from local filesystem. `PRESENCE_URL` empty (no multiplayer socket). `/api/visit` returns 500 (SESSION_SECRET refuses dev default in prod); it is a fire-and-forget ping, unmeasured effect. |

## Commands
```
cd <scratch copy> && npm run build                       # background
cd <scratch copy>/apps/web && (set -a; . ../../.env; set +a; MEDIA_BASE_URL=http://localhost:3457/api/media PUBLIC_BASE_URL=http://localhost:3457 PRESENCE_URL= STORAGE_DIR=<repo>/.data/media node ../../node_modules/next/dist/bin/next start -p 3457)
cd apps/visitor-defold/bench/legacy && node bench.mjs 5 && node summarize.mjs
```
Scripts: `bench.mjs` (harness), `summarize.mjs` (tables). Raw: `results/raw.json` (all runs incl. per-run byte breakdowns, timings), `results/raw-verify.json` (verification run), `results/*-bay1.png` (screenshot of first bay at the stop point per run).

## Method
- There is no Start button: the hall at `/museum` loads straight into the stage behind a curtain. "Click start" = navigation start (`performance.now()` origin).
- **Hall ready** (`navToReadyMs`): first rAF frame where `window.__tmPerf.snapshot().lastOpen` is set (stage `onReady`). `stageOpenMs` is the stage's own figure. `navToCurtainGoneMs` is when the `.hall-curtain` element is removed (curtain fade adds ~1.15 s+; this is the user-visible ready).
- **Bytes**: sum of `PerformanceResourceTiming.transferSize` (plus the navigation document) for resources with `responseEnd` <= the milestone. Categories: js (.js), wasm (.wasm; none exist), images (image extensions and `/api/media/`), other (document, CSS, fonts, GLB model, audio, JSON). Cross-checked against CDP `encodedDataLength` run totals (cold ~5.97 MB vs timing-based 6.2 MB at bay 1 end; difference is headers/mp3 range bits).
- **Initial camera is the entrance lobby with no paintings.** A painting needs walking to the first bay (cameraX >= ~7.2; target 7.5, calibrated by screenshots). So first-image time includes a scripted walk (3 slow 200px swipes, then wait). Reported `firstImagePaintedAfterFirstPointerDownMs` removes the idle lead-in. Image "painted" = first frame with the first bay in view, the first `/api/media/pieces/*` response finished, and the WebGL texture count above its value at ready (a proxy; it is not a pixel-level proof, but the bay screenshot shows the painting rendered).
- **Equivalent single-bay view** = everything up to the "bay1 painted" milestone (lobby + first bay, no walking beyond it): rows `bytesAtBay1Painted` and `navToFirstImagePaintedMs`. Note the legacy app has already prefetched 4 piece images by then (all four loaded, `pieceImagesLoaded`=4) and the shared bunny rig/atlases, so this is not a minimal single-bay payload.
- **First swipe to first visibly changed frame**: separate 5 visits with `preserveDrawingBuffer` forced via an init-script `getContext` patch (a WebGL canvas read in rAF is otherwise blank). A 48x104 grayscale copy is taken in a rAF callback registered after the app's; threshold = 2x idle-noise max + 0.3 (idle noise was 0). Latency = first changed frame time minus the page's first `pointermove` `timeStamp`. The camera-state change (cameraX) and the pixel change coincided in every run. `firstPointerDownToFirstMoveMs` is the extra delay before the page even received the first move under throttle. The main runs are unpatched and report only the cameraX-state latency (`swipeLatencyCameraStateMs`).
- **Walking interval**: rAF callback timestamps during a fixed 3 s sinusoidal touch drag (+-150px, 1.5 s period) at bay 1; p50/p95 over consecutive rAF callbacks (sample count = `walkFrames`, intervals = frames-1).


## cold
| metric | r1 | r2 | r3 | r4 | r5 | median | verify |
|---|---|---|---|---|---|---|---|
| navToReadyMs | 5286 | 5206 | 5260.5 | 5395.9 | 5167.5 | 5260.5 | 5232.2 |
| stageOpenMs | 2438.1 | 2336.7 | 2341.5 | 2411.2 | 2346.2 | 2346.2 | 2413.5 |
| navToCurtainGoneMs | 7204.8 | 7403.6 | 7385 | 7612.6 | 7111.2 | 7385 | 7380.6 |
| bytesAtReady.total | 4800249 | 4799516 | 4887025 | 4886292 | 4990719 | 4886292 | 4700983 |
|   js | 492812 | 492812 | 492812 | 492812 | 492812 | 492812 | 492812 |
|   wasm | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
|   images | 1150875 | 1150875 | 1237651 | 1237651 | 1341345 | 1237651 | 1051609 |
|   other | 3156562 | 3155829 | 3156562 | 3155829 | 3156562 | 3156562 | 3156562 |
| bytesAtBay1Painted.total | 6109249 | 6213476 | 6214209 | 6213476 | 6212943 | 6213476 | 6214209 |
|   js | 492812 | 492812 | 492812 | 492812 | 492812 | 492812 | 492812 |
|   images | 2309343 | 2414303 | 2414303 | 2414303 | 2413037 | 2414303 | 2414303 |
|   other | 3307094 | 3306361 | 3307094 | 3306361 | 3307094 | 3307094 | 3307094 |
| navToFirstImagePaintedMs | 17902.3 | 18972.1 | 18426.7 | 18478.7 | 18300.3 | 18426.7 | 18065.1 |
| firstImagePaintedAfterFirstPointerDownMs | 7876.2 | 8830.4 | 8229.7 | 7994.2 | 8351.9 | 8229.7 | 7938.2 |
| swipeLatencyCameraStateMs | 485.1 | 551.2 | 549.8 | 498.3 | 520.6 | 520.6 | 493 |
| walkIntervalP50Ms | 50 | 50 | 50 | 50 | 50 | 50 | 50 |
| walkIntervalP95Ms | 50.1 | 66.6 | 66.7 | 66.5 | 66.6 | 66.6 | 50.1 |
| walkFrames | 76 | 74 | 66 | 71 | 71 | 71 | 73 |

## warm
| metric | r1 | r2 | r3 | r4 | r5 | median |
|---|---|---|---|---|---|---|
| navToReadyMs | 5213.4 | 5334.8 | 5069.4 | 5416.5 | 5204.7 | 5213.4 |
| stageOpenMs | 2381.1 | 2465.7 | 2413.6 | 2424.4 | 2375.9 | 2413.6 |
| navToCurtainGoneMs | 8754.4 | 9460 | 8541.5 | 9376.4 | 8730.3 | 8754.4 |
| bytesAtReady.total | 476318 | 475585 | 476918 | 476185 | 476318 | 476318 |
|   js | 0 | 0 | 0 | 0 | 0 | 0 |
|   wasm | 0 | 0 | 0 | 0 | 0 | 0 |
|   images | 6600 | 6600 | 7200 | 7200 | 6600 | 6600 |
|   other | 469718 | 468985 | 469718 | 468985 | 469718 | 469718 |
| bytesAtBay1Painted.total | 520646 | 519913 | 521246 | 632045 | 520646 | 520646 |
|   js | 0 | 0 | 0 | 0 | 0 | 0 |
|   images | 9300 | 9300 | 9900 | 121432 | 9300 | 9300 |
|   other | 511346 | 510613 | 511346 | 510613 | 511346 | 511346 |
| navToFirstImagePaintedMs | 18512.9 | 18800.9 | 18019 | 18732.5 | 18404.2 | 18512.9 |
| firstImagePaintedAfterFirstPointerDownMs | 6997.6 | 6728.2 | 6656.2 | 6652.7 | 6874.9 | 6728.2 |
| swipeLatencyCameraStateMs | 250.8 | 144.5 | 186.2 | 193.8 | 239.9 | 193.8 |
| walkIntervalP50Ms | 50 | 50 | 50 | 50 | 50 | 50 |
| walkIntervalP95Ms | 66.6 | 50.1 | 66.7 | 66.6 | 66.6 | 66.6 |
| walkFrames | 71 | 76 | 72 | 72 | 71 | 72 |

## latency (patched)
| pixelLatencyFromFirstMoveMs | 1093.4 | 1066.4 | 1351.1 | 1085.1 | 1072.9 | 1085.1 |
| cameraStateLatencyFromFirstMoveMs | 1093.4 | 1066.4 | 1351.1 | 1085.1 | 1072.9 | 1085.1 |
| firstPointerDownToFirstMoveMs | 1547.6 | 1526.1 | 1758.5 | 1462.6 | 1507.6 | 1526.1 |
| framesAfterMoveBeforeChange | 2 | 2 | 2 | 2 | 2 | 2 |
canvas [ 1170, 2532 ] [ 390, 844 ] pieces [ 4, 4, 4, 4, 4 ] swipes [ 3, 3, 3, 3, 3 ] errs 0 gl ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver) walkmoves [ 37, 33, 30, 34, 35 ]
cdp totals cold [ 5866201, 5970851, 5971589, 5970851, 5970323 ] warm [ 37284, 36546, 39184, 149806, 38234 ]

## Verification
Extra cold run (`results/raw-verify.json`, column "verify"): navToReady 5232 ms (others 5167-5396), first image painted 18065 ms (17902-18972), swipe state latency 493 ms (485-551), walk p50/p95 50/50.1 ms (50/50.1-66.7), bytes at bay1 6.214 MB (6.109-6.214), bytes at ready 4.70 MB (others 4.80-4.99; slightly below the range, because which images had landed by the ready frame varies by ~0.1-0.3 MB). All within or at the edge of the 5-run spread.

## Observations
- Cold ready is dominated by `bunny-rig-v2-dressed.glb` (2.56 MB) and `hall.mp3` (0.45 MB), both counted as "other"; JS is 0.49 MB before ready.
- Warm total at ready is 0.48 MB, almost all the non-cached mp3 and revalidated document; JS/images served from cache.
- The walking frame interval p50 is exactly 50 ms (20 fps) in every run: it looks like a frame cap or governor under throttle, not a measured upper bound of the renderer.

## Not measured / limits
- **Real GPU, real phone, real network**: SwiftShader software GL and loopback network; GPU-bound cost is not representative. Network profile unthrottled (a throttled-network baseline was not requested).
- **Pixel-exact swipe latency in the unpatched build**: needed the preserveDrawingBuffer patch; the 5 latency visits differ slightly from the main runs.
- **True "first image painted" in the browser compositor**: proxy (texture count + response + view), see Method.
- **Frame interval from the GPU/compositor**: rAF cadence only; no frame timing/tracing.
- **Presence/multiplayer, `/api/visit`, auth/wallet traffic**: presence disabled, visit ping 500s; real prod would add the websocket and ticket calls.
- **A "Start" tap**: does not exist in this build.
- **Statistical confidence intervals**: n=5 per condition, medians only.
- **Cold = fresh context in a warm browser process and warm OS file cache**; no browser-process restart per run.

## Installs
None were needed or made. Everything used was already present: Playwright 1.63.0 with Chromium 153.0.8010.12 (chromium-1243, `~/.cache/ms-playwright`), Node v22.23.2, Next 15.5.24, and the existing local docker Postgres `postgres:16-alpine` (`tiny-museum-db`, port 5433). The only additions were a throwaway copy of the repo with a copied `node_modules` in the session scratchpad.
