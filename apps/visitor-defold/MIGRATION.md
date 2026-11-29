# Defold migration: progress and evidence

Tracks the production migration plan (worker handoff, 28 November 2026) for `apps/visitor-defold`.
Every number here comes from the lab host below. Nothing was measured on a phone.

## Host

AMD Ryzen 9 7900X (24 threads), 61 GB RAM, Ubuntu 25.10, Linux 6.17. Node 22.23.2, Playwright 1.63.0,
headless Chromium 153.0.8010.12 with SwiftShader (no GPU), Python 3 with Pillow 11.3.0. Lab conditions
as `bench/COMPARISON.md`: 390x844 CSS px at DPR 3, CDP CPU throttle 20x, CDP touch, compositor
screencast frames. The 20x throttle is a diagnostic, never release proof.

The old player for comparisons: the repo at `b9d85a3` (its `apps/web` is unchanged since `7fc97f1`),
`next build` in a scratch copy, `next start -H 127.0.0.1 -p 3457` with the local database (epoch 33,
26 slots), presence off, local media.

## Status by phase

| Phase | State |
| --- | --- |
| 0 · portable foundation | Done on this host. CI workflow written (`.github/workflows/defold.yml`), not yet run on GitHub |
| 1 · engine core | Mostly done. Open: the decode stall (below), separate world and interface scaling (no interface exists yet), on-device numbers |
| 2 · characters, look, interface | Rig spike started (`spikes/rig`); see below |
| 3 · contracts, identity, saves | Not started |
| 4-7 | Not started |

## Phase 0

- Bench scripts take `BUNDLE`, `BASE` and `OUT`. Fresh runs go to `out/compare/<timestamp>` and refuse the
  checked-in `bench/defold/results*/` archives (`bench/out-dir.mjs`). `analyze2.py <run dir>` refuses
  `results-2/`.
- Every harness server listens on 127.0.0.1 only.
- `toolchain/fetch-bob.sh` downloads the pinned Temurin 25.0.4.1 JRE for Linux or macOS, x64 or arm64,
  each checked against Adoptium's published sha256 (the x64 Linux one matched the earlier pin), and
  links it as `toolchain/java`.
- `scripts/build.sh` accepts `SETTINGS=<file>` (Bob `--settings`). `bench/defold/test-hooks.settings`
  turns on the test hooks; release builds never have them.
- Built here: HTML5 (release, debug, hooks), Windows x64 and iOS (unsigned). Launched and tested end to end:
  HTML5 only. Windows was not launched under Wine this session; iOS needs a signed build on macOS.

## First assignment (section 8)

### Right-sized art

`tools/export-fixture.mjs` writes `pieces/<id>@640.png` and `@1024.png` (long edge) beside the
originals, which are now for a close-up view only. Lossless: a palette PNG moved 7% of colour channels
by more than 8 levels (worst 126), which the plan rules out. The table is in `assets/SOURCES.md`.
Reference crops are in `bench/art-tiers/`: the original first, then each tier scaled back up. The 640
tier is visibly softer; the 1024 tier is close to the original.

| | Before (starter) | After |
| --- | --- | --- |
| Hall tier on the test view (drawn ~1206 px tall) | original 821x1160 PNG, ~1.65 MB | 1024 tier 725x1024, ~1.0 MB |
| Painting bytes to the first gallery, cold, median n=5 | 6.63 MB | 4.03 MB |
| Total bytes to the first painting, cold | 11.63 MB | 10.02 MB (the build then carried 0.96 MB of placeholder art, since halved) |
| Decoded bytes per painting | 3.81 MB | 2.97 MB |

The old player sends about 150 KB per painting as AVIF, which Defold cannot decode. Closing that gap
needs a decoder extension or compressed textures, measured per platform (plan 3.3).

### Art queue (`lua/art.lua`)

Fetch, decode and texture upload are separate steps, nearest the camera first: at most 4 fetches in
flight, one decode or upload per frame, none on a frame with a new press. Over-size responses drop a
tier. A 404, a failed decode or a 20 s timeout ends the job and leaves the bundled placeholder (the
empty frame); nothing retries. Every job carries a generation; cancelled jobs' late reports are
dropped. Each painting logs `TM_ART <name> <total> fetch= decode= upload= present= tier= size=`.

Two bugs the new tests found and fixed:
- Paintings were uploaded with straight alpha into a premultiplied material, which drew a bright halo
  on soft frame edges. `image.load_buffer(..., { premultiply_alpha = true })` fixes it.
- An epoch in milliseconds overflows `%d` in HTML5's 32-bit Lua 5.1 format; `%.0f` is used.

### Art cases (`bench/defold/art-cases.mjs`)

Each case ends when every requested painting is shown, failed or cancelled, or at 60 s, which counts as
a failure. All cases pass on the final Phase 1 build (`out/art/p1-final`). Worst stall is the longest
gap between engine frames from the first art request until the last painting is settled. Event lag is
from the page's pointermove to its receipt in Lua.

| Case (lab, 20x) | Starter: worst stall | Phase 1: worst stall | Phase 1: event lag p95 (n) | Phase 1: first visible move |
| --- | --- | --- | --- | --- |
| Immediate swipe (at the first art request) | 950 ms | 633 ms | 220 ms (24) | 534 ms (starter 902) |
| Art held 2 s, swiping while held | 933 ms | 633 ms | 680 ms (24) | 237 ms |
| All responses released together | 933 ms | 633 ms | 191 ms (24) | 536 ms |
| Warm cache | 933 ms | 650 ms | 396 ms (24) | 752 ms |
| One corrupt image, one 404 | 217 ms | 583 ms | 193 ms (24) | 180 ms |
| Leave mid-load | (no hook) | 67 ms | 206 ms (24) | 159 ms |
| Stale callbacks after leave and re-enter | (no hook) | 600 ms | 334 ms (24) | 376 ms |
| Walk the whole hall (26 slots, desktop keys) | (one bay) | 650 ms | (keys) | (keys) |
| Ten room cycles | (no rooms) | 617 ms | 100 ms (24) | 174 ms |

Missed target: worst stall ≤ 100 ms (trial). The stall is one PNG decode, which cannot be split:
`image.load_buffer` takes 425-450 ms for the first 1024-tier painting and 260-290 ms for the rest at
20x (about 13-22 ms unthrottled on this CPU). A 640-tier-only build decodes in about 110 ms and still
stalls 450-470 ms, so a smaller tier alone does not meet the target. Remediation, in order: a trace on a
real older iPhone and Windows PC (the 20x figure is not a device); then, only if a trace shows it is
faster, decoding off the main thread (browser `createImageBitmap` on the web, a native extension
elsewhere) or build-time compressed textures. Event lag p95 above 100 ms comes from the same stalls.

The starter's corrupt-and-404 case stalls less because it decoded only two images.

## Phase 1

- **Rooms.** `main/bootstrap.collection` stays loaded: `main/rooms.script` loads the hall through a
  collection proxy (load, enable; disable, final, unload), holds the input focus and moves
  `main/session.lua` `gen` on every change. The hall drops HTTP callbacks from an earlier generation.
  The hall releases every runtime texture in `final`.
- **Paginated hall.** `lua/layout.lua` ports `layout.ts`. `tools/parity.mjs` checks it on 400 seeded
  random halls (widths, completeness, doors beside and under paintings): 0 differences. `lua/hall.lua`
  adds pages by slot index, resets on an epoch change, and builds paintings, plaques and the five
  pedestal variants. The first page and the hall doors are bundled
  (`assets/hall-pages/epoch-33/`, from `tools/export-hall-pages.mjs`), so the first gallery plays with
  no network. Further pages come from `GET /api/hall` (6 slots, as the web hall's `sliceSize`), once the
  camera is within 16 units of the known end (`prefetchAheadUnits`).
- **Window.** Gallery sprites, their art and backdrop tiles exist within 15 units of the camera (the
  web hall's `loadRadiusUnits`). Walking the whole 26-slot hall: 3 pages fetched, every painting shown,
  at most 21 gallery sprites, 124 backdrop tiles and 23.8 MB of painting textures at once.
- **Ten room cycles.** Painting textures return to 0 bytes on every leave (`TM_STATS final`); 11 entries
  and 10 exits logged. The wasm heap is a fixed 256 MB reservation on this build, so it shows no
  growth either way; JS heap was not tracked.
- **Input.** `lua/pointer.lua`: a resize mid-drag (the quality governor resizes the canvas mid-walk)
  carries the press point into the new pixels; focus loss or suspend ends the drag with no fling and
  ignores moves until the next press. Keys stay held through a resize. Lua tests cover each; none ran on
  a device.
- **Clock.** `lua/clock.lua` never runs backwards; art timings use it.
- **Placeholders.** Each slot shows the bundled empty frame (`frame`, `frame-landscape`, half size)
  until its painting is drawn, then hides it. The old hall shows a blurred thumbhash of the painting
  instead.
- **Counters.** Test builds log `TM_STATS` once a second (texture bytes, queue depth, cancelled jobs,
  spawned sprites, tiles, slots, camera) and draw them with `draw_debug_text`.

Not done in Phase 1:
- Separate world and interface scaling: there is no interface yet, so nothing to keep sharp; it goes in
  with the GUI kit (Phase 2).
- A content-hash texture cache across visits: painting bytes rely on the HTTP cache (ETag revalidation
  in the lab); textures are released when a slot leaves the window and fetched again on return.
- Hall doors (atelier, pond) are laid out around but not drawn; the cafe, gift shop and guest board are
  laid out but not drawn.
- The decode stall above.

## Phase 2: rig spike (`spikes/rig`)

`node make.mjs <rig>.glb` turns a web character GLB into a Defold model; the folder builds as its own
project (`../../toolchain/java -jar ../../toolchain/bob.jar --platform wasm-web --variant debug --archive
--bundle-output dist resolve build bundle`), and `node shot.mjs dist/rigspike <prefix>` screenshots it.

What the web rigs are: one skin of 11 joints and one `walk` clip in every file. Only the torso (and, on
the cat, two parts) is skinned; ears, eyes, face, mouth, nose (and every part of Bruce) are rigid meshes
parented to bones. Costumes are separate prebuilt GLBs (17 files). The web player draws them unlit from
each material's emissive texture, transparent, no depth test, both sides (`rig.ts paintedMaterial`),
into an offscreen target it then shows as a sprite.

Answers so far, on Defold 1.14.1 headless (SwiftShader):
1. **Import.** `bunny-rig-v4`, `cat-rig-kiki`, `otter-rig`, `bruce-rig` and `bunny-rig-v2-cardigan` build.
   The skeleton, skin and `walk` clip come through, and rigid meshes parented to bones move with them
   (the ears swing in the walk). Bob refuses a skinned material on an unskinned mesh, so each material
   slot gets the skinned or rigid variant by whether its primitives carry `JOINTS_0`.
2. **Look.** The built-in model material is lit and opaque (transparent areas draw black). A custom
   unlit material (`main/painted.fp`, the emissive texture as it is) tagged `tile` draws in the default
   render script's blended, depth-test-off pass and matches the web look by eye. Not compared with the
   web player pixel for pixel yet.
3. **Bone attachment.** `model.get_go(url, "head")` returns the bone's game object, and a sprite parented
   to it follows it frame for frame. Its position is the glTF chain exactly: root (y -0.956) + hips + chest
   + head = (-0.064, -0.226), read back as (-0.066, -0.219) mid-walk. The head bone is the neck pivot and
   the rig stands below its origin, so props are placed relative to that pivot. Cost not measured.
4. **Wardrobe layering, draw calls, memory.** Not measured. The web player switches whole prebuilt GLBs
   per costume (with `layers.ts` deciding conflicts), which Defold can do the same way (one model per
   variant); separate meshes sharing a skeleton were not tried.
5. **Ordering against sprites** (masking behind foreground art, shadows). The `tile` pass draws both;
   the test with overlapping sprites was inconclusive (the test images were mostly transparent canvas).
   Not answered.

## Commands

From `apps/visitor-defold`:

```sh
scripts/test.sh                                            # 52 Lua tests
scripts/build.sh html5
SETTINGS=bench/defold/test-hooks.settings scripts/build.sh html5 dist/html5-hooks
node scripts/smoke-html5.mjs dist/html5/TinyMuseums out/smoke
OUT=out/art/x node bench/defold/art-cases.mjs              # BUNDLE defaults to dist/html5-hooks
BASE=http://127.0.0.1:3457 OUT=out/compare/x node bench/defold/compare2.mjs 5
python3 bench/defold/analyze2.py out/compare/x
```

From the repo root: `node apps/visitor-defold/tools/export-fixture.mjs`,
`BASE=http://127.0.0.1:3457 node apps/visitor-defold/tools/export-hall-pages.mjs` (needs the local old
player and database; writes the tiers for all 26 pieces to the gitignored `out/fixture-media/`), and
`node apps/visitor-defold/tools/parity.mjs`.
