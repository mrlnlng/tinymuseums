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
| 0 · portable foundation | Done on this host. CI workflow (`.github/workflows/defold.yml`) runs on GitHub; its first 4 runs failed in the smoke test, fixed in `6dc3774` (below), which passes on GitHub |
| 1 · engine core | Mostly done. Open: the decode stall (below), separate world and interface scaling (no interface exists yet), on-device numbers |
| 2 · characters, look, interface | All four bodies (bunny, cat, otter, Bruce) with costumes by mesh, the chest bow's spring, idle breathing, twitches and blinks; the hall's scenery; the hall's sounds and music; a settings panel; the screen-reader list follows the camera. Open: blinks while walking, the jump pose, shadows, the cafe cat's loop, the sign and gift-shop text, tapping doors and props, streaming the other bodies' textures |
| 3 · contracts, identity, saves | Contract inventory, outfit slot in Lua, network client, server sign-in for installed apps and native presence tickets (awaiting review), installed-app sign-in in the game (phones by app scheme, desktop by loopback, token in the platform's secure store; not yet run on a device), members' letters synced, photo uploads idempotent, replaced media retired after 30 days, hall pages carry a revision and a cache age. The hall reads the member's outfit. Open: device runs, writing the outfit back, content-hashed frame keys, CDN rules for owner-only media |
| 4 · one journey on devices | Started: the painting viewer (artist work) and real paintings through PNG frame tiers; the pond and presence are in progress in parallel streams. No device runs yet |
| 5 · all features | In progress in parallel streams (see "Phase 4 and 5" below) |
| 6-7 | Not started |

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
- Admin mode in Settings (the web's `AdminTools`, H2-35) is the `tiny.test_switches` key: `0` in
  `game.project`, so a plain `scripts/build.sh html5` (production) never shows it, guests included. It is on
  in the hooks build (`bench/defold/test-hooks.settings`) and in a gamma build:
  `TEST_SWITCHES=1 scripts/build.sh html5` (adds `settings/test-switches.settings`). The server still
  enforces its own `ADMIN_MODE` on `/api/wallet/admin` and `/api/rooms/closet`. Lab: `scripts/lab-admin.mjs`.
- CI on GitHub (`defold` workflow, every push or pull request touching `apps/visitor-defold`): Lua tests,
  the HTML5 release build, the smoke test. Its first 4 runs on `gamma` all failed in the smoke test, for
  two reasons, both fixed in `scripts/smoke-html5.mjs` (`6dc3774`):
  - **Missing art:** the runner has only the first bay's paintings. `out/fixture-media`, the rest of the
    hall exported from a local database by `tools/export-hall-pages.mjs`, is gitignored. A painting further
    along that the hall reached for answered 404 and failed the run, depending on timing. Only paintings
    the checkout has a file for are judged now.
  - **Dropped taps:** a press held a fixed 100 ms. One slow software-rendered frame (a painting decoding)
    could outlast it, so the hall never saw the calibration tap. Each press and release now spans two
    animation frames.
  - Checked in a fresh clone, which has no `out/fixture-media` either. The old script failed 2 of 7 runs,
    and 3 of 3 with Chrome's CPU throttled 4x. The new one passed 3 of 3 throttled and 6 of 6 not. With a
    request for an absent painting injected into its first run, the old script failed as on GitHub, and
    the new one passed and named the painting it skipped. The run for `6dc3774` passed on GitHub. CI covers the web build only; Android, Windows and iOS go through Defold's build server.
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
| Total bytes to the first painting, cold | 11.63 MB | 10.02 MB; 9.57 MB with half-size placeholders (`out/compare/p1`, a run disturbed by builds alongside it, so only its bytes are used) |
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
4. **Wardrobe layering.** The hall's live rigs are the "dressed" GLBs in `public/immutable` (bunny:
   `bunny-rig-v2-dressed.45bf46e00c.glb`), each with every costume inside as meshes the hall shows or hides
   (`costume-visibility.ts`). Defold 1.14.1 has `model.set_mesh_enabled`, so one model per body holds them
   all, as on the web. Draw calls and memory with a room of visitors are not measured.
5. **Ordering against sprites** (masking behind foreground art, shadows). The `tile` pass draws both;
   the test with overlapping sprites was inconclusive (the test images were mostly transparent canvas).
   Not answered.

## Phase 2: the bunny in the hall

- `tools/export-characters.mjs [bunny cat otter bruce]` writes `assets/characters/<kind>/rig.glb`, one
  half-size PNG per material (the painted texture; 1.17 MB for the bunny), `main/characters/<kind>.model`
  and `<kind>_rig.lua` (costume parts and pinned pieces). The web export shares buffer views between
  attributes with no `byteStride`, which Bob's validator refuses; the exporter gives each accessor its own
  view over the same bytes. Pieces pinned to a bone (the bunny's chest bow) are placed through the bone's
  full rest matrix, as `rig.ts` does with its inverse; a self-check tests the matrix inverse.
- `lua/rig.lua`: `rig-motion.ts` ported as is (walk blend, step rate, turn, jump state), and the part of
  `rig.ts render()` that squeezes the model edge-on through a turn with a hop and squashes it in a jump.
  5 tests. The walk clip is driven by cursor and eased back to its first frame (the rest pose) as the walk
  weight falls; three.js blends the two poses by weight, which Defold models cannot.
- Painted materials (`main/materials/`): unlit, the painted texture as it is, tag `tile` (blended, no depth
  test). Defold refuses a negative scale, and a 180-degree turn reverses the parts' depth order (the face
  went behind the head), so a left-facing rig is mirrored in the vertex shader about the rig's x
  (`mirror` constant). The bow follows the chest bone in world space with the same mirror, one frame
  behind the body.
- Checked by screenshot (`out/p2-smoke`): the bunny at the start and walking, both facings, the bow at the
  chest. Not yet compared pixel for pixel with the web player.
- Archive: 1.65 MB (starter) to 3.81 MB. Defold stores textures raw (LZ4), and every costume's textures
  ship though a first visit wears none. Budget regression; candidates are Live Update packs for costumes
  and a texture profile, each to be measured.

- Idle: Defold cannot drive bones from script, so the exporter bakes `rig.ts`'s breathing (hips scale)
  and head sway (1.2 degrees, premultiplied about z as `rotateInPlane` does) into an `idle` clip over the
  walk's first frame, 2.8 s. The hall plays it whenever the walk weight is 0.
- Floor shadow: `rig.ts`'s gradient (128 x 32, rgba(60, 30, 20) 0.45 / 0.28 / 0) rendered by the exporter,
  placed by `Rig.shadow` (narrows edge-on in a turn, fades in the air, stays on the floor in a jump).
- The rig, its shadow and its bow load after the first frame through a dynamic collection factory; the
  flat idle sprite stands in until `TM_RIG ready`.

Measured (`out/compare/p2`, n=5, the rig loaded with the hall; `out/compare/p2-dyn`, n=2, loaded after):

| Defold, cold, median | Phase 1 build | Rig with the hall (n=5) | Rig after the first frame (n=2) |
| --- | --- | --- | --- |
| Visible ready | 2.2 s (starter) | 3.79 s | 2.84 s |
| Bytes at ready | 5.0 MB | 7.16 MB | 7.17 MB |
| Walking frames in 3 s / p95 interval | 117 / 33 ms | 79 / 50 ms | 80-101 / 42-50 ms |
| Swipe to first changed frame | 31 ms | no sample (see the flash below) | 34-38 ms |

The rig costs frame rate on software GL at 20x (27 meshes, 6 skinned), and its textures stay in the one
archive the page downloads first, though they are used later. Both need device traces; the download
candidates are Live Update packs and a texture profile.

Bug found by these runs: when the quality governor lowers the pixel ratio, the page resizes the canvas
and the engine takes up the new size a frame late, so one frame draws the hall at the wrong size (seen in
the screencast at the step, 28.8 grey levels of change; it also blanked the n=5 swipe samples, whose
noise window it fell in). The camera zoom now uses the CSS height, which removed the zoomed-in form of
it. Deferring the resize to between frames, and a render script refreshing its size every frame, did not
help and were removed. Rendering the world to a render target at the governor's resolution, with the
canvas left alone, would avoid the resizes; it may give back the compositor saving `TRACE.md` measured,
so it waits for a device trace.

Sound (plan 3.5): `main/audio/` lives in the bootstrap collection, so a room change never cuts it.
`lua/audio.lua` holds the web player's rules (nothing before the first press or key, mute and volume saved
per device, quiet while the page is hidden; first run on the web imports `tm_sound` / `tm_volume`), with 3
tests. `tools/export-audio.mjs` turns the web player's 24 effects into WAV (Defold plays WAV and Ogg
Vorbis, not MP3) by decoding each MP3 in the repo's Playwright Chromium, applying its trim and baking its
volume (none needed holding below clipping): 939 KB, in the first download. Rooms post `play { name }`,
`toggle`, `set_volume { volume }` to `bootstrap:/audio#audio`. Checked in a browser: silent before the
first press, then the gesture is seen. (The hall's effects and the sound switch came later; see below.)

Music: `tools/export-audio.mjs` also encodes the hall track (`apps/web/public/audio/hall.mp3`, 150 s) to
`assets/audio/music/hall.ogg` (Ogg Vorbis q2, 44.1 kHz stereo, 1.37 MB, in the first download) with the
system ffmpeg's libvorbis (7.1.1 here; installed by the owner, not pinned in `toolchain/`). The encode is
bit-exact without metadata, so a re-run with the same ffmpeg writes the same bytes (checked). The other
rooms' tracks (atelier, pond, room, pond-song: about 8 MB) are left until those rooms exist, and then
belong on the network, not in the archive. `lua/audio.lua` holds useBackgroundMusic's rules (3 tests):
music only after the first press, with sound on, the page visible and the window focused; 0.38 of the
volume under the effects; a 0.6 s fade in and out, pausing at the end of a fade out; a hidden page pauses
at once; a new track stops the old and starts from the beginning. Rooms post `music { track }`; the hall
asks for `hall`. `TM_AUDIO music play|pause|resume <track>`. Checked in a browser with a temporary
loudness probe (`sound.get_rms` on the music group): the track plays after the first press, its level
rises over the fade to the expected gain (0.32 x 0.38 = 0.122), and hiding the page, muting from the
settings panel, showing it again and unmuting pause and resume it. Native focus comes from
`window.set_listener`; not checked on a device.

Interface (plan 3.5): `main/gui/hud.gui` in the bootstrap collection draws the web player's settings
button (cream ring, pink face, cream gear, top right, inside the safe area where the engine reports one)
and its panel with the sound switch, in the web's interface font (`assets/fonts/inspiratiq.otf`, a
distance-field font, so text stays sharp at any density). Art from `tools/export-ui.mjs` (the web's own gear
path and colours, 3x). It takes input after every other object and consumes taps on itself, so the hall
never sees them. Checked in a browser at DPR 3: the button matches the web one, the panel opens, the row
switches sound On and Off, a press elsewhere closes it, and the hall logged none of those taps. Not done:
the panel's other rows (account, bug report, entrance), volume, keyboard focus, the screen-reader mirror
of the button.

Screen reader on the web (plan 3.5): `main/a11y/` (bootstrap collection) keeps a visually hidden, polite
live list of the artworks near the camera, labelled "Title, by Artist" (`lua/a11y.lua`, 2 tests); labels
are set as text, never markup. Checked in a browser: the region is in the accessibility tree and a title
holding markup stays text. Not done: the hall sending it what is near (`items` message), keyboard focus
order, the iPhone and Windows bridges (native extensions), reduced motion, text scaling.

Not ported yet: cat, otter and Bruce in the hall (they export and build), ear twitches, blinks (eyes are
not bones), the bow's spring, the jump pose, the shadow shrinking as a foot lifts,
outfits from the server slot.

### Characters, idle detail and the hall's scenery (stream B and after)

- All four bodies: `tools/export-characters.mjs bunny cat otter bruce` also writes `main/characters/<kind>_rig.collection`. The hall has one dynamic collection factory per body and loads only the one the outfit slot names (`TM_RIG ready <kind>`). The bunny loads at start; another body replaces it when the outfit arrives, with the flat sprite in between. The smoke test runs a member per body.
- Draw order: skinned meshes (torso, costume bodies) all stood at z 0 and the tile pass drew them in any order (the otter's dress was over the torso in one run, behind it in the next). The exporter sets their z to 0.002 x `draw_order`, the scale the rigid parts already use.
- Idle detail: eyes get a blink joint each (meshes moved under it unchanged). The idle clip is a 16.8 s loop with `rig.ts`'s breathing, head sway, ear twitches (8 degrees, 0.36 s) and blinks (0.14 s) at fixed times within `rig.ts`'s gaps, started at a random point on each stop. Blinks only while idle; Bruce's ears are not on the ear bones, so his twitch does not show (as on the web).
- The chest bow's spring is ported (`Rig.bow`, `Rig.plane_angle`; 4 tests) and turns the bow about its knot.
- Archive: 3.82 MB (bunny only) to 6.29 MB with all four bodies; every body's textures are in the first download. Live Update excludes only collection proxies, so the candidate is shipping non-default bodies with 1x1 textures and streaming their PNGs like paintings (`resource.set_texture`).
- Not yet: blinks while walking, the jump pose, shadow shrink with foot lift.
- The cafe (counter, sign, poster, menu, thanks board, cat), the guest board (board, sign, beanbag and computer), the gift shop (counter, note, sign) and the hall's doors (gallery and forest art by `style`, an `under` door behind the floor) are drawn from `lua/hall.lua` at `cafe.ts`, `guestboard.ts`, `giftshop.ts` and `lobby-gallery-door.ts` positions (1 Lua test). Their art is streamed through the painting queue from `assets/pieces/scenery-*@<tier>.png` (3.2 MB on the server, none in the archive), so the hall atlas stays one 4096x2048 page; signs are the plaque in three slices so only its middle stretches. Checked by screenshot walking the whole hall. Not yet: the cafe cat's four-frame loop (it holds frame 1), the text the web overlays on the gift shop and signs, and tapping doors, the cat, the matcha or the computer.
- Sound in the hall: a jump that leaves the floor plays `jump`; a tap plays `painting-open` on a painting, the pedestal's voice, `click` on the door and `open` on the help cat (`rooms/hall/room.ts`). `audio.script` logs `TM_AUDIO play <name>`. The screen-reader list follows the camera (`lua/a11y.lua` over half the view either side), posted only when it changes; checked in a browser (the two paintings in view listed, by artist).

## Phase 3: contracts and the client side

- `contracts/INVENTORY.md`: every route the game calls, read from the handlers: guard, fields, answers,
  errors, and whether a repeat is refused, harmless or acted on again. Findings that shape the rest of the
  phase: every member write requires a same-origin `Origin` (an installed app sends none) and the
  `X-TM-Member` header; wallet claims are refused by `claim_key` and buying an owned item charges nothing;
  `pond/reel` refuses a used ticket; `pond/cast`, `pond/scoop`, `pond/photos` (POST) and the guestboard
  POST act again on a repeat; the bait, bait-chain, exchange and bounty-claim rules were not verified.
- `lua/outfit.lua`: the outfit slot (`slots/outfit.ts`): parse, v1 -> v2 -> v3 migrations, per-register
  merge with the encoded tie-break, restamp. JSON null is `Outfit.NULL`. 7 tests port every vector of
  `outfit.test.ts`; `tools/outfit-parity.mjs` runs the real TS `upgrade` and `merge` beside it on 600 seeded
  random docs (valid and broken registers, stored versions 1-3): 0 differences.
- `lua/net.lua`: the client. Every request carries the account generation; sign-in, sign-out or a switch
  moves it and drops older answers and queued retries. Sends `X-TM-Member` while signed in. Reads and the
  writes the inventory marks as refused on repeat retry a network failure, 429 or 5xx up to 4 attempts
  (0.5, 2, 6 s, or `retry-after` when longer); every other write is sent once, and a lost answer comes back
  as outcome `unknown` so the caller reloads the state it touched. 6 tests.

- Installed-app sign-in on the server (plan 4.2): a native session kind, a one-use PKCE-bound code minted
  by the signed-in browser and exchanged by the app for a bearer token, bearer-aware member guards, native
  presence tickets and their admission in `apps/presence`. Described, with what was checked, in
  `contracts/INVENTORY.md` ("Installed apps"). Needs a second person's review before it ships; the
  presence service part was unit-tested only. `npm run db:schema` adds the column and table (idempotent).
- The app's side of installed-app sign-in: `lua/signin.lua` makes the PKCE pair and state (SHA-256 and the
  random source are passed in: `crypt.hash_sha256` in the engine), builds the `/native/sign-in` address,
  accepts only a return link carrying its state, and builds the token exchange; `lua/net.lua`
  sends `Authorization: Bearer` with `X-TM-Member` for a native session. 4 tests, and base64url checked
  against Node on 500 random inputs (0 differences).
- Installed-app sign-in, wired into the game (built on Defold's cloud build server, the owner's call):
  - **Where:** an Account row in the settings panel (`main/gui/hud.gui_script`; not on the web, which the
    site's cookie signs in). It sends `sign_in` or `sign_out` to `main/account/account.script` in the
    bootstrap collection, which opens the system browser (`sys.open_url`) at `/native/sign-in`.
  - **Coming back, phones:** the return address is the app id as a scheme,
    `com.inspiratiq.tinymuseums://auth` (RFC 8252 7.1; `[ios] url_schemes` and `[android] package` in
    `game.project`). `extension-iac` 1.6.0 hands the link to Lua, which replaces the iOS native extension
    and Android intent handling the plan expected to write.
  - **Coming back, desktop:** a loopback port (RFC 8252 7.3) instead of a Windows protocol handler and
    single-instance forwarding. The app listens on `127.0.0.1` at a port the system picks until the
    sign-in ends, and passes it as `return=http://127.0.0.1:<port>/auth`. `nativeReturn` in
    `packages/core/src/domain/native-return.ts` lets the page hand the code only to the app's scheme or to
    such a port (1024 or above), nowhere else. The code is PKCE-bound either way.
  - **The token:** exchanged at `POST /api/native/token`, then kept by `tmsecure` (`tmsecure/`, a native
    extension): the Keychain on iOS and macOS (this device only, after first unlock), an AES-GCM key in
    the Android Keystore, Windows' Credential Manager. It also gives the PKCE pair its secure random bytes.
  - **Sharing it:** `main/account.lua` holds the session for every room (`[script] shared_state = 1`). The
    hall reloads the member when its version moves, and a token `GET /api/me` no longer knows signs the
    app out. Signing out forgets the token and tells `POST /api/me/sign-out`.
  - **The web build** leaves both extensions out (`settings/web.settings`, `--exclude-build-folder
    tmsecure`). `main/site.lua` also accepts an `http://` loopback API base for a development server.
  - **Built:** Windows (`dist/cloud-x86_64-win32`) and an Android APK. `scripts/build.sh android` gives
    14 MB: the engine stripped of debug info, arm64 only, and bob's copy of the compiled `/assets` folder
    kept out of the APK (it was 87 MB). The APK declares the scheme's `BROWSABLE` intent and is signed with
    bob's debug key.
  - **Not done:**
    - No sign-in has run end to end on a device or a Windows PC.
    - The iOS bundle in `dist/ios` predates this work and has not been rebuilt with it.
    - There is no automated test past the Lua and TS units. `tiny.test_hooks` prints `TM_SIGNIN_URL`
      instead of opening the browser, for a test to drive.
    - The release signing keys (Play, App Store) are not set up.
- Members' letters sync (plan 4.4): a `letters` slot in `packages/core/src/slots/letters.ts` (unions and
  maxima; 5 unit tests plus the registry's merge laws). The web player keeps a member's letters in the
  synced slot, merges their old `tm:letters:<id>` record in on first read and keeps that record current
  for older tabs; guests stay on the device. Checked end to end on a production build with a throwaway
  database (the slot route, a repeat, a second device, and a browser whose old local letters reached the
  server); the personal room's mailbox showed the synced progress.
- Photo uploads take an optional `Idempotency-Key`: a retry returns the photo already saved, also for
  two retries racing (database test). `lua/net.lua` sends a request's key on every attempt and retries it.
- Replaced media is kept for older clients (plan 4.5): re-rendering a frame or sketch used to delete the
  old files at once, so a client holding an older hall page got a 404. They are now retired
  (`media_retired`) and deleted after 30 days (`MEDIA_RETENTION_DAYS`) by the worker's existing schedule
  (`purgeRetiredMedia`), never while a piece names the key again. 2 database tests. Not done for 4.5:
  revisioned manifests, a whole rendition set switching in one step, tombstones for withdrawn work, the
  cache-age limit, owner-only media.
- Takedowns mid-visit (plan 4.5): `GET /api/hall` numbers visible slots at read time, so taking a piece
  down renumbers the rest and a visitor partway through skips one (the web player pages the same way).
  `stable=1` (additive) keeps the epoch's own indices and returns a withdrawn slot in place with its size;
  the Defold hall uses it and shows the empty frame. Database test and 2 Lua tests. Still not done for
  4.5: revisioned manifests, a rendition set switching in one step, the cache-age limit, owner-only media,
  and the web player still uses the renumbering route.
- Plan 4.5, continued: `GET /api/hall` adds `revision` (one md5 over the epoch's slots, the
  cache-invalidation signal) and `maxAgeSeconds` (7 days; revalidate on launch and resume). A rendition set
  already switches in one step: every file is stored before one `update pieces` row switch, and
  version-named keys are never rewritten. `/api/media` serves members' photos, originals and a
  not-yet-live artist's art only to the owner, with `private, no-store`; pond photo URLs go through the app.
  The web player now pages `stable=1` and leaves a withdrawn slot as empty wall. Three database tests and a
  production screenshot. Still open: content-hashed (rather than versioned) frame keys, and CDN rules
  refusing owner-only paths in production. Behaviour change: a suspended or draft artist's art is no
  longer public.
- `scripts/test.sh` now fails on `goto` or labels in the game's Lua: HTML5 runs Lua 5.1, which has neither,
  and LuaJIT, which runs the tests, accepts both (one slipped into `lua/hall.lua` and was rewritten).
- These changes add to the schema (`member_sessions.kind`, `member_native_codes`,
  `pond_photos.request_key`, `media_retired`); `npm run db:schema` was applied to the local development database, which
  the dev server's member sign-in needed after the sign-in change.
- Unrelated and already failing before these changes: the database test "starting over puts a full-size
  room back to a new closet" (expects 6, gets 12).

In the game: on the web the hall asks `GET /api/me` (the page's own cookie) and, for a member,
`GET /api/me/slots` through `lua/net.lua`, upgrades the outfit with `lua/outfit.lua` and dresses the rig
(`TM_RIG outfit <dress> <bow> <top>`). The smoke test's third run serves a member wearing Kiki and checks
it (`out/smoke/html5-outfit.png`). An installed app signs in from the settings panel (above) and the hall
reads its member the same way. Not yet: that flow on a real device, writing the outfit back, the outfit on
characters other than the bunny.

The hall also fetches `GET /api/bootstrap` (new, v1: the hall's published doors) and lays out again
when they differ from its bundled copy (`TM_BOOT doors=<n>`, checked by the smoke test; the route on the
development server returns exactly the fixture's doors).

Build note: `scripts/build.sh` keeps one bob build directory per platform (`build/<platform>`). With one
shared `build/default`, an iOS Simulator build left shaders an HTML5 build then bundled, and the sprite
shader failed to load.

## Phase 4 and 5: the journey and the features

- **Real paintings in production** (`ad6566d`): Defold decodes PNG and JPEG only, and the server rendered
  frames as WebP and AVIF, so the hall drew only the fixture's bundled paintings. The worker now also
  stores each frame as lossless PNG at 640 and 1024 px long edge (`<frame>@<tier>.png`, beside the .webp).
  It retires them with the frame and keeps them while a piece names it. `GET /api/hall` slots carry
  `image.pngUrls` and artist pieces `framePngUrls` (`{ "640": url, "1024": url }`), and the hall fetches
  them when a page names them. `FRAME_VERSION` 6 to 7: the worker re-renders every frame once, so every
  frame key and the hall revision change (old files kept 30 days). 1 database test renders a real frame
  and checks both tiers.
- **The painting viewer** (`0889829`), the web's Walkthrough: tapping a painting opens it over the hall.
  - **Look:** the curtain and beam backdrop (`tools/export-ui.mjs` renders it from the wallpaper and
    valance with museum.css's gradients), the title in Beth Ellen, the framed piece (its 1024 PNG), and
    the plaque in Sniglet. The fonts come from google/fonts at pinned commits, with their OFL texts in
    `assets/fonts/`. The plaque text scrolls by drag, with the "more" arrow, and the owl's column and the
    no-photos mark are there too.
  - **Behaviour:**
    - arrows and the keys step through the artist's wall (`GET /api/artists/<slug>/pieces`, in
      orderIndex order, only pieces with PNG tiers);
    - Shop print and Get wallpaper open the system browser;
    - close with the X, Escape or Android's Back;
    - the `piece_view` event is posted;
    - the settings button stays above it (render order).
  - **Checks:** `lua/viewer.lua` is the layout, and 3 tests hold it within 0.6 px of the boxes the web
    viewer measured at 390x844. Screenshots match side by side. The smoke test opens it on the tapped
    piece, waits for its picture and the wall, and closes it with Escape.
  - **Not done:** the slide between pieces, drop shadows, swipe to step, and the screen-reader text for
    the open piece.
- Fixed: the screen-reader bridge threw when no artwork was in view (`json.encode` writes an empty list
  as `{}`).
- Hall doors are tappable (`e8960fc`). A door enters its room through `Session.enter(door.to)` once
  `Session.rooms` (main/rooms.script) lists it; until then `TM_DOOR <room> shut`.
- **Presence** (merged `c99c4f6`): other visitors live in the hall.
  - `lua/presence.lua`, `presence_peers.lua` and `presence_wire.lua` hold the protocol, the smoothing and
    the room client (`test/presence_test.lua`).
  - `main/presence/` holds the socket bridge (the browser's WebSocket via `html5.run` on the web build,
    `extension-websocket` 4.2.4 elsewhere, pinned in game.project and left out of the web build in
    `settings/web.settings`), other visitors' characters (8 nearest, through their own rig factories),
    name tags, speech bubbles, the chat button with its count, and the chat panel.
  - A room joins by adding `/main/presence/presence.go`, posting it `join { room }` and keeping
    `main/presence/here.lua` current each frame (self, camera, figure). The hall uses `hall-e0`. State
    goes out every 200 ms while moving with company, otherwise every 4 s (as presence.ts).
  - Chat only reads for now: bubbles, the last 20 lines from the past 30 minutes, mute chat, mute one
    visitor, Visit alone (saved on the device). No sending, because the game has no text input.
  - **Checks:** `node scripts/lab-presence.mjs` runs the real room server under wrangler dev with two
    browsers and a native-ticket client (no Origin); each sees the others and the third's line. The smoke
    test answers the ticket as off.
  - **Not done:** sending chat (needs a text-input decision: a DOM input over the canvas on the web, a
    keyboard field on native), player cards, leaving after a hidden tab, one tab at a time, Enter opening
    chat, refusal messages, seat/helmet/cup poses, and a native build check of extension-websocket. The
    body font sets slightly tighter than the web's, so the Visit alone hint wraps one word earlier.
- **The atelier** (merged `818671e`), the costume shop and wardrobe: `main/atelier/` is a room
  (collection proxy in `main/rooms.go`), entered by the hall's gallery door (`to: "atelier"`) and left by
  its own door; the hall then starts at that door.
  - **Close-ups:** the closet (two wheels, surprise me, wear this) and the mirror (turn or swipe, tap to
    become) are `atelier.gui_script`; the podium, mirror frame and live figure are drawn in the world.
    Layouts are in `lua/atelier.lua`, held to the web's DOM boxes at 390x844 (`test/atelier_test.lua`);
    the rules are in `lua/wardrobe.lua`.
  - **Ownership:** `lua/owned.lua` (catalog prices, ownedLook). A seal on kept pieces, a price tag under an
    unkept middle piece, gems on kept characters in the mirror. Leaving takes off whatever is not kept.
  - **Keep stamps and purse:** `lua/keeps.lua` and `keeps.gui_script`; holding a stamp 0.9 s calls
    `POST /api/wallet/buy`.
  - **Saving:** each change writes `PUT /api/me/slots/outfit`, restamping only the changed places. A
    guest's outfit stays on the device under the web's own key (`main/outfit_store.lua`).
    `Session.outfit` and `Session.wallet` carry state between rooms.
  - **Shared fixes:** room changes are messages to `main/rooms.script` (`Session.enter` posts `enter`).
    Called from inside a room's script, the proxy replies went to that room, so no door could leave the
    hall. A close-up covers the HUD (the HUD's new `cover` message).
  - **Checks:** `scripts/lab-atelier.mjs` (debug build): 30 ok, 0 FAIL.
  - **Not done:** the collection rooms past the entrance; the neighbouring characters in the mirror; the
    entrance mirror's live reflection; the blur behind close-ups (dimmed only); keep-stamp animations;
    merging a guest's device outfit into the member's slot on sign-in. (The stream thought the native
    app's member writes would be refused; they are not: PUT slots and wallet buy use `memberMutation`,
    which accepts a bearer session without an Origin.)
- **Personal rooms and letters** (merged `4e866d5`): a member's room is the `personal` proxy
  (`main/room/room.collection`), loaded from `GET /api/bootstrap?room=<slug>` and drawn by `lua/room.lua`
  from the web's cozy art (`tools/export-room.mjs`).
  - **Reaching a room:** `?room=<slug>` on html5 (for the web's `/museum/r/<slug>`), the house button
    beside settings (`POST /api/rooms/home`; `main/gui/home.go` in bootstrap.collection), or
    `Session.visit(slug)` (for presence's player card later). The door returns to the hall; a room not
    found or closed to a guest plays the error sound and goes back.
  - **Owner:** turns the Open sign (`POST /api/rooms/<slug>/open`) and decorates from the drawer
    (`main/room/decor.lua`, `decor.gui_script`, `lua/decor_ui.lua` against the web's measured boxes): tap
    a card to place, drag a card up to carry, move, flip, put away, undo, wallpaper and baseboard. The
    draft autosaves 700 ms after a change by `PUT /api/rooms/<slug>/draft` with version checks
    (`lua/decor_draft.lua`); Done publishes. The draft view reaches the GUI through
    `main/room/shared.lua`, because it is larger than msg.post allows.
  - **Rules:** `lua/decorate.lua` and `lua/letters.lua` port logic.ts and progress.ts. They were first
    written by DSH workers, before the no-DSH rule reached the stream; the stream then checked them line
    by line against the TS (letter texts byte-identical) and fixed the settling after a save. The shop
    catalogue `lua/economy_items.lua` is generated from catalog.ts.
  - **Letters:** Wally's letters open from the mailbox; progress lives in the letters slot
    (`PUT /api/me/slots/letters {version:1, doc}`, merged by unions and maxima; empty maps sent as `{}`).
    Letter 0 arrives on the first visit to your room.
  - **Checks:** `scripts/room-lab.mjs`: 17/17 ok on gamma after the merge.
  - **Not done:** tried only in unit tests: moving a placed thing, flip, put away, undo, wallpaper, 409
    and offline in the room, the 40-thing notice. Not built: the shop, knock-through room sizes, tidy and
    repair jobs (so letter 0's quest cannot finish yet), letter rewards, puffs and badges, quest events
    from other streams (they should post `quest {kind, detail}`), deep links in the installed apps.
- **The pond** (merged `46a4c9b`): `main/pond/`, entered through the hall's forest door and left by the
  gate, with the bank walk in depth (`lua/pondwalk.lua`, `lua/floor.lua`).
  - **Fishing:** `fishing.gui_script` on `lua/pondgame.lua` and `lua/pondview.lua` (a test holds it to
    boxes measured from the web's DOM at 390x844): cast meter, nibbles, bite, reel (easy reel on touch)
    and the reveal card. Members use `/api/pond/cast` and `/reel` (the report waits out the 1.9 s window
    and retries a landed fish); guests roll locally (`lua/pondtables.lua`, written by a DSH worker before
    the no-DSH rule reached the stream and only spot-checked against tables.ts since).
  - **Camera and album:** for members who own `keepsake:camera` (`camera.gui_script`, `lua/pondphoto.lua`).
    HTML5 only: the camera view and HUD skip one frame and the page grabs the canvas in a microtask after
    the draw (JPEG up to 1600 px, under the 1.5 MB cap). Keeping posts with an Idempotency-Key; the album
    lists `GET /api/pond/photos`. Native shows "works in the web player for now".
  - **Shared:** `rooms.script` waits one frame after `enable` before it may `disable` (entering a room
    right after another loaded was refused). New input actions `up`, `down`, `enter` (arrows, W/S, Enter/E).
  - **Checks:** `scripts/pond-lab.mjs` (door, walk, guest and member catches, a dropped photo save
    retried with the same key and stored once).
  - **Not done:** bounties, dex and journal, leaderboard, fishmonger and shop (their props only log),
    wagers, live-bait chains, the net, the ticker, pond music and ambience, the first-time hook tip, reel
    bar icons, fish in the bucket, studio-placed doors, deleting photos, the Ipod gadget, the camera on
    native. The fonts have ASCII glyphs only ("..." for the ellipsis, "-" for the dash).
- **The mini-games** (merged `16f3230`): the guest board's computer (`Hall.computer_at`, the sit area's
  u 0.6-0.8, v 0.355-0.68) opens `main/gui/minigames.gui_script`: the game desktop, Color Recall
  (`lua/colorgame.lua`) and Sketch Guess (`lua/sketchguess.lua`: modes, planning, scoring, share text).
  - Card layout is `lua/sketchbook.lua`, held to the web's boxes at 390x844 by `test/sketchbook_test.lua`
    (the web's buttons pulse, so cards give the true 44.4 px height). The web's letter spacing is
    converted by the `TRACK` table in minigames.gui_script.
  - Sketch clues: strokes drawn into a premultiplied RGBA texture; zoom on the busiest cell; colour blurred
    by downsampling. Images come from the round's new `jpgUrl` (server change in packages/core
    `pickSketchImages`, additive, tested), because Defold cannot decode WebP. Bests are saved under the
    web's localStorage key names.
  - A member's finished game claims coins (`lua/reward.lua`, `POST /api/wallet/claim`).
  - **Checks:** `tools/lab-minigames.mjs` plays both games in all three Sketch Guess modes;
    `tools/measure-web-games.mjs` measures the web.
  - **Not done:** a guest's reward (dropped; the web keeps it and shows the join prompt), the
    finish-minigame quest event (logged only), the pulsing buttons, bunny poses, star burst, zoom/blur
    easing, the dice hop, Surprise me's dashed border, the `·` in the best-score line.
- **Economy and the guest board** (merged `122f687`):
  - **Wallet:** `lua/economy.lua` (store.ts: claims, carry, outbox, buy) runs in
    `main/gui/economy.gui_script` in the bootstrap collection. It finds the member (`GET /api/me`), writes
    `Session.wallet = { is_member, balance, items, bait, today }` on every change, and shows CoinToast and
    CoinFound. Rooms post `earn`, `buy` (answered by `buy_result {item_id, outcome}`), `subscribe`,
    `refresh` and `coin_found` to `bootstrap:/economy#economy`. A guest's earnings are carried and
    claimed on joining.
  - **Hall:** taps go through `lua/hall_taps.lua`: paintings, statues, the café cat, the matcha, the gift
    shop button (opens the shop site), the fun zone sign. The hidden coin (`lua/hall.lua` coin_items) sits
    on one random wall per visit, as coin.ts does. The hall's HTML labels are sprites from
    `tools/export-hall-labels.mjs` (needs the web dev server).
  - **Guest board:** `main/gui/guestboard.gui_script` (layout `lua/guestboard.lua`): the board, reading up
    close, composing and publishing (`POST /api/guestboard`, never retried). Moderation stays on the
    server, as on the web (no report button there); the game shows the server's reason.
  - **Text entry:** on the web build the note is typed into page fields over the canvas (phone keyboard,
    IME, paste); installed apps use Defold text input and `gui.show_keyboard`. Presence's chat box can
    reuse this. At the merge, the pond's E key became its own `use` action, because as `enter` it reached
    the native text field.
  - **Checks:** `scripts/lab-economy.mjs` on a `SETTINGS=bench/defold/test-hooks.settings` build.
  - **To join:** the atelier still fetches `/api/wallet` and posts `/api/wallet/buy` itself; it should read
    `Session.wallet` and buy through economy. `lua/catalog.lua` and `lua/economy_items.lua` are both
    generated from catalog.ts; keep one.
  - **Not done:** the matcha cup carried in the paw, the coin's spin away, the hall board's in-world
    pinned notes, the beanbag, keyboard lift, fades between board screens. The visitor stops short of the
    gift shop's counter (traversal max_x), unlike the web.
- **Account, help, bug reports, NPCs and sign text** (merged `66d2982`):
  - **NPCs:** `main/npcs/` draws `lua/npc_hall.lua`'s cast in the hall and `lua/npc_layer.lua`'s elsewhere: walk and idle
    sheets streamed from `assets/pieces/npc-*` as each nears the view, floor shadows, emote badges. The
    smoke test checks `TM_NPC ready`.
  - **Cards:** `main/sheets/` (bootstrap collection) draws the account card, the bug report and the help
    guide in CSS px as the web does (`lua/sheet.lua`, `account_flow.lua`, `bug_report.lua`,
    `help_guide.lua`; held to the web's boxes in `test/sheet_test.lua`, measured by
    `tools/measure-sheets.mjs`). They open from the settings panel's new Account and Bug Report rows and
    from the help-center cat, and cover the HUD while open. Typing uses `text`, `backspace`, and new
    `submit` (Enter), `tab` and `marked_text` bindings.
  - **Accounts:** on the web build guests sign in and up in the game against the cookie routes. Installed
    apps send guests to the system browser, sign-up through `/native/sign-in?mode=create` (in-app sign-up
    cannot work: `/api/me/sign-up` sets a cookie and returns no token). Members change name (or pick one at
    random) and password, sign out, and delete the account with its password, with the web's messages.
    The server change is a form choice on that page (`nativeSignInMode`), calling the existing sign-up
    route; no route, token path or guard changed. It still falls under the sign-in review below.
  - **Bug reports** post the message, contact, page, core's context keys and the last 10 script errors
    (`sys.set_error_handler`).
  - **Help guide:** the help-center booth in three bands with the tips, scaled 1 down to 0.75 to fit; its
    link opens the bug report.
  - **Sign text:** `main/signs/` draws the lobby's Visitor Center plaque and text, the To Exhibition
    signpost (`tools/export-signs.mjs`), and a name plaque over each door with a `label` (`lua/signs.lua`).
  - **Checks:** `scripts/lab-sheets.mjs` (sign in with a wrong password first, rename with a reserved name
    refused, password change, a refused then accepted delete, a bug report): 15 ok on gamma.
  - **Not done:** export (the web has no export button either), the unsaved-changes warning before
    sign-out or delete, Walk alone and the purse on the account card, paste and cursor movement in fields,
    bold text (drawn regular), the phone keyboard on a real phone, door plaques on screen (no labelled
    door in the fixtures), tapping a door's sign text, the signpost's shadow.
- All seven feature streams are merged (2026-11-29). Open across them: sending chat, the atelier's
  wallet joined to economy's, one shop catalogue, quest events into the letters, guests' rewards, and the
  "not done" lists above.

### P1 foundations (2026-11-29)

- **P1.4 Native write coverage:** every route the game writes to accepts an installed app's bearer session
  without an Origin, or is open, or is browser only by design (sign-in, sign-up); table in INVENTORY.md. A
  route-guard test in `mutation-guard.test.ts` keeps it so. No server change was needed. Open: a native
  guest's presence ticket is refused (403).
- **P1.9 Pond tables:** the data tables in `lua/pondtables.lua` are generated from
  `apps/web/src/features/pondgame/lib/tables.ts` by `tools/export-pondtables.mjs`; the functions below its
  marker stay hand-written (`RARE_ROLL_ORDER` and `SHADOWS` too, until `tables.ts` exports them).
  `scripts/test.sh` fails while the file is stale (`--check`). Pond lab 44 ok.

- **P1.1-3, 5-8:** the atelier and the decorate drawer read `Session.wallet` and buy through economy, which
  takes `subscribe`/`unsubscribe` and publishes for guests too. `lua/catalog.lua` is the one catalogue, in
  catalogue order (`lua/economy_items.lua` is gone). `bootstrap:/quests#quests` (`lua/quests.lua`) records
  `quest {kind, detail}` from any room into the member's letters slot; the mailbox follows `Session.letters`.
  Emits: place-decoration, room-clean (when an owner's clean room loads), view-artwork, change-outfit,
  finish-minigame (both games and the pond). Letter 0 can now be completed. Games earn through economy
  (toast, outbox, guest carry, invite); `lua/reward.lua` is gone. `lua/text_input.lua` is the shared text
  entry (page fields on html5, `edit()` on native); chat uses it. On html5 the invite, house button and keep
  stamp open the account card (sheets render order 5). Color Recall's best is `tm:colorrecall:best`; the help
  cat earns `help`, the atelier `atelier`. Not done: tidy's room-clean; seasonal-items (nothing emits on the
  web).

### P2 wave 1 (2026-11-29)

- **Pond P2a, the fishing view** (merge `80303a7`): bait pouch with counts and inline pack buying (POST
  /api/pond/bait; pearls come from pond state, as on the web, no wallet call); the Call your shot picker
  (tier, stake 5-100 step 5, daily cap, odds and payout from state) and the wager chip with its win burst or
  miss line; live-bait chains (cast `{chain:true}`, POST /api/pond/bait-chain, offer line, chain chip and
  bonus burst); rod/net toggle and scoop (`lua/pondrisk.lua` ports risk.ts and net.ts; POST
  /api/pond/scoop, 2.5 s cooldown); streak (fresh/lost animation), lucky, pearl and sign-in chips; Easy reel
  and the first-hook tip, saved on the device (`sys.save 'pond'`); fish shadow, splash, chest, reel-bar
  icons, bucket pile; the LEGENDARY stamp; Today's special and keepsake cards; 15 pond-* effects rendered
  from sfx.ts, the catch sound by tier (`game.project` `[sound] max_component_count = 64`); `spot_lost`
  handling. Bait and chip emoji are atlas art. The house button hides under a full-screen cover. Lab:
  `scripts/pond-lab-fishing.mjs` on the test-hooks build (all passed, 3 runs); web reference shots from
  `tools/pond-web-shots.mjs`; pairs in `out/p2a/{web,defold}/`. Not done: `ui.font` lacks "-" ("DIGICAM");
  no bold display-number font; the reveal card does not clip its rays; the picker's close button is filled,
  not outlined; the overlay is flat, not the web's radial gradient; the streak chip updates a beat earlier
  than the web's. For P2b: post `spot_lost` (no payload) to `gui#fishing` when another visitor takes the
  spot.
- **Rooms, part 2** (merge `e5a8d51`): the room-lab now plays the drawer's Shop (things and finishes bought
  through the economy), wallpaper try-on, knock-through to the next size, New! badges, build timers with
  rings, tidying (broom, paid cleans, repairing wear by tapping bare wall, the quick free first clean, All
  clean -> room-clean), puffs, edge markers, the visitor at 30% while decorating, the keys (Ctrl/Cmd+Z,
  Delete/Backspace, F, arrows, Esc), move/flip/put away/undo, a 409 from another tab, offline backoff with an
  immediate retry when back online, and the pagehide keepalive save (html5 only; native needs a shared pause
  hook). Visitors arrive under the owner's plaque with the iris; the signs dim with the room's dark; the Open
  sign turns. A room that cannot load shows "This room could not open. Back to the museum" (private rooms
  too: the API answers 404). The hall arranger (`main/room/arranger.gui_script`, an instance in
  `hall.collection`, `lua/arranger.lua`) is for the hall-owner artist and works only on same-origin html5,
  where the studio session cookie is sent. Labs: `scripts/room-lab.mjs` (70 ok), `scripts/arranger-lab.mjs`
  (16 ok); web references: `scripts/room-notice-ref.mjs`, `scripts/arranger-web-ref.mjs`; pairs in
  `out/compare-rooms/`. Not done: the private-room card (needs a server signal: owner's decision), the
  signed-out house card (`home.gui_script`), letters pushed live from another tab, sparkles over mess, room
  presence, studio doors. Labs whose fake servers lack `/api/rooms/hall` log a 404 in the hall.
- **Atelier, part 2** (merge `1effdbb`): Bruce's booth past the entrance (its form tries the tutu on, glints
  and beacons until opened, the kept seal); mirror neighbours (five reflections clipped to the glass by a
  `clip` constant in `painted.fp` and `clip_sprite.material`, which the rigs' sprites now use); the entrance
  mirror's live reflection (a second Figure as far behind the wall as the visitor stands before it, x0.92);
  the closet pop; keep-stamp drop, breathe, nudge, shake, thunk and the hint ring; unkept things flying home
  before the room goes; the guest's device outfit claimed into the member's slot on sign-in
  (`OutfitStore.claim`); the loading curtain and its error (`main/atelier/loading.gui`); the sparkle on each
  change. Characters: `tools/export-characters.mjs` bakes `walk_blink` (lids closing at walk phase 0.5) and
  `jump` (9 rises x the walk cycle, cursor = (level x 1.01 + phase) / 9.08). `Rig.clip` picks the clip (a
  blink stride every 2.2-5.7 s, the jump pose while airborne, 0.08 s blends) and `Figure.play` plays it in
  the hall and the atelier. The floor shadow shrinks and fades as a foot lifts (`Rig.foot_lift` from the feet
  points the export writes into `<kind>_rig.lua`). Lab: `scripts/lab-atelier.mjs` 58 ok (was 30). The closet
  blur's `draw_kept` resubmits the world's model and tile predicates each frame while the closet is open, and
  semi-transparent stage sprites blend twice (slightly stronger than the web). Not yet: atelier paintings in
  the viewer and the hung spot paintings (webp), the leaving curtain (hall), crouch ear dip, atelier presence
  and NPCs.

### P2 wave 2 (2026-11-29)

- **Pond P2b, the room, panels and gadgets** (merge `8e42464`): the rules sign, the noticeboard (bounties,
  claim, records), the fish journal and Marlow's shop (bait, net, pearl exchange that refreshes the wallet,
  odds), laid out by `lua/pondpanels.lua` and drawn by `main/pond/ops.lua`; characters a font lacks come from
  the body font, and "→" is drawn. Room HUD (`main/pond/hud.gui_script`): loading curtain, error page, pearl
  purse, the noticeboard's bounty "!", big-catch ticker (GET /api/pond/feed every 15 s). The museum's house and settings
  buttons stay up and live over a panel, as on the web. The visitor walks as
  their own rig and outfit and jumps with Space or a tap on them. Presence joins as "pond"; a ripple's spot
  (`pond-spot-N`) is claimed before fishing, taken ripples hide, a lost spot posts `spot_lost` to the fishing
  view (`presence.script` gained `Here.want/blocked/owns/place`). Studio-placed pond doors come from GET
  /api/bootstrap?pond=1, with arrival beside the door that leads back; leaving sets `Session.from = "pond"`.
  The album deletes photos (Delete / Keep); the Ipod dock shows "Song coming soon". Labs:
  `scripts/pond-lab.mjs` (97 ok; `ONLY=p2b` skips P2a's passes) and `scripts/pond-lab-presence.mjs` (12 ok,
  needs wrangler); pairs in `out/p2b/{web,defold}/`, composites in `out/p2b/pairs/`. Not done: Marlow as a
  character (needs his own rig export), ambience, pond music (needs streamed tracks), gadgets outside the
  pond, the blur behind panels, a drawn ">"
  for the Ipod's play glyph.
- **Presence, part 2** (merge `c37b4bd`): sending chat (text box, Send, the refusal notes, Enter opens chat,
  history kept per room for the tab). Player cards (`lua/presence_card.lua`, `main/presence/card.lua`):
  tapping a visitor who has a room shows its window (wallpaper), hearts and door, from GET
  /api/rooms/<home>, laid out as the web's at 390x844; the lit door calls `Session.visit`.
  `main/presence/page.lua` (html5): while the tab is hidden the engine ticks about once a second (the whole
  game, not only presence); tab-turn runs on the web's `tiny-presence-turn` channel, so web and game tabs
  take turns; a polite live region says "Another visitor is here." `lua/presence.lua` leaves after 60 s
  hidden or when another tab has the turn. The presence clock is wall time. The atelier (`atelier`) and
  members' rooms (`r-<slug>`) add `presence.go`; `Here.covered` hides the presence interface under a
  full-screen close-up. Installed-app guests get native tickets (no Origin, no session). Checks:
  presence_test, presence_card_test, presence_chat_test; `scripts/lab-presence.mjs` (cards, tab turn, 60 s
  hidden, announcer, personal room; the atelier on test-hooks builds). Waiting: sit/helm/cup poses and item
  claims (need hall part 2's beanbag, helmet and cup), the native extension-websocket build, a lab check of
  the close-up cover, web shots of visitors in the atelier and rooms.
- **Hall and economy, part 2** (merge `3f5816f`): hall lighting (spotlights, dust, landing puffs, edge
  shade, petals, prop shadows, tree glow, statue notes, the cafe cat's loop); painting titles and plaque
  lines; the matcha cup in the paw; hop on an upward flick, jump on a tap on the character, the wheel walks,
  the pointer over links, display_view events and the visit report. Guided doors: a door with a guide stays
  shut, its guide stands by it, shows "…" when near and talks through GuideTalk's card line by line
  (`lua/guide_talk.lua`, `main/gui/guidetalk.*`); a guest also hears the account invite. The minimap
  (`lua/hall_minimap.lua`, `main/gui/minimap.*`; folded state in localStorage
  `tiny-museum:minimap-collapsed`). The hall's board carries its first page of notes
  (`main/gui/guestboard_pins.*`, nodes shared via `main/gui/guestboard_note.lua`). The guest board fades in,
  out and between screens, and its compose card rises over a phone keyboard on html5. The beanbag
  (`lua/hall_sitting.lua`, traversal hold/follow) and helmets on pedestal-4 (`lua/hall_helm.lua`); the hall
  writes `Here.self.sit/helm/cup` and claims `seat` / `helm-N` through `Here.want/blocked`. The camera
  reaches the gift shop counter (`Hall.camera_max_x`). The quality governor's ratio step waits for pointer
  release (it ate the smoke test's first tap). Labs: `scripts/lab-hall.mjs` (51 ok), `lab-economy.mjs` on
  the test-hooks build; web references `scripts/{guide,minimap,guestboard}-web-ref.mjs`. Not done: the
  atelier minimap, the map's rounded clip, drawing other visitors' sit/helm/cup poses, the purse on the
  account card, paste/cursor in installed apps; the minimap assumes the atelier's "gallery" door
  (bootstrap sends no `toDoor`). Flaky since before this wave: lab-economy "tapping the invite opens the
  account card" (the press at (195,38) sometimes never reaches economy's on_input).

### P2 wave 3 (2026-11-29)

Run as DeepSeek `dsh headless` workers in worktrees `.claude/worktrees/w3-*` (owner's request); briefs in
`.omc/handoffs/wave3/`. The workers cannot write the main `.git`, so they commit to a repo or bundle inside their
worktree; the orchestrator fetches those commits, resets the author, verifies and merges.

- **Painting viewer, part 2** (merge `93dc6e3`): the artist's wall loads first behind the web's
  "Fetching the rest of the wall…" line (Inspiratiq 16 px, .8 alpha, content-box centre), and a second open within
  60 s reuses the cached wall (`pieces.ts`). A step plays the click and slides the outgoing and incoming framed
  pieces 50 px from the step's side, fading over 0.7 s (GUI out-quad, not the web's spring), each on the
  `.wt-frame` drop shadow (9-sliced `assets/ui/frame-shadow.png`). A horizontal swipe past a fifth of the width or
  a 0.4 px/ms flick steps one: the web viewer has no swipe (the rule is the atelier mirror's `settle`), so this is
  beyond parity pending the owner. The pieces either side are fetched after each show (next then previous,
  wrapping). The open piece's title goes to a polite html5 live region; native skips it. `view-artwork` is
  reported once per shown piece. `scripts/lab-viewer.mjs` (19 ok, release build), web reference
  `scripts/viewer-web-ref.mjs`, pairs in `out/w3/`. Not done: artist links (the atelier does not open the viewer
  and its works carry no `artistLinks`); the "…" does not draw, because Inspiratiq has no U+2026 (nor – —) and
  the browser borrows it from a fallback font (the fonts part of the audio stream).

Resumed as Kimi K3.1 Pro `dsh headless` workers when the DeepSeek balance ran out (overlay
`.omc/handoffs/wave3/kimi.patch.yml`). The workers leave their work uncommitted; the orchestrator reviews, checks
and commits it in the worktree, then merges.

- **First visit and settings** (merge `e0d1ddc`): the settings Audio, Volume and Entrance rows; the opening curtain
  and ready gate; the walk-in intro and swipe hint; the floor dip over a room change and one trip at a time; the
  sideways-phone prompt; the hall-fails alert; the landing page as a room. `scripts/lab-firstvisit.mjs` runs its
  release checks by default; the passage and failure checks need `HOOKS=dist/html5-hooks/TinyMuseums`. Following
  an artist stays on the web (owner, 2026-11-29: `n/a-native`).
- **Account, mini-games and support, part 2** (merge `605b283`): the purse and bold name, Walk alone, export my
  data, the signed-out house card, page fields with caret and paste, the unsaved-changes warning, the help guide's
  spring; Sketch Guess's clue zoom and blur easing (the web's cubic-beziers), star burst, bunny poses, pulsing
  buttons, sharing through `navigator.share` then the clipboard. sketch_open/start/finish/share/surprise go in
  `POST /api/visit` features, as the web's `track()` does (`/api/events` takes only display_view and piece_view).
- **Audio, NPCs, motion and errors** (merge `3101ae6`): the atelier, pond and room tracks are html5 page audio
  served beside index.html, outside the main archive (3.24 MB of Ogg; pond-song 1.90 MB); the Ipod holds and
  resumes the pond track; footsteps loop above walking speed 0.12; NPCs in the atelier, pond and personal rooms
  with 250 ms fades and pond work spots clamped to the bank; `lua/motion.lua` reduced motion for NPCs and the
  atelier and pond effects; `lua/announce.lua`, one polite live region for keeps, loading and guide lines;
  failed hall pages retry with capped backoff; Sniglet fallback glyphs merged into the Inspiratiq fonts. Not done:
  native side-room tracks, Ipod progress and seeking, reduced motion in other streams' GUI files (listed in
  PARITY), ASCII folding left in `lua/decor_draft.lua`, `main/pond/hud.gui_script`, `lua/pondpanels.lua`.
- **Fixed while merging:** the account branch had tracked the worktrees' `toolchain/jre` and `toolchain/luajit`
  links, which replaced the main checkout's LuaJIT with a self-link (ELOOP); untracked and ignored as links
  (`cf51abf`). Checks on gamma after all three: Lua, three builds, smoke, npm test 617/0, typecheck, labs
  firstvisit (+hooks), sheets, mini-games, room, viewer, hall-retry, motion, hall, pond, economy, atelier all pass.
  `tools/parity.mjs` reports 32326 tap differences on the help-center cat through the booth's transparent area;
  the same on `b5c4a83`, so it predates wave 3 (open).

### Parity 2, stream S7 (2026-12-02)

Cursor and keyboard focus (cause #11), the hall door passage (H2-7), boot requests (H2-31), the pond
panels' backdrop blur, review 7 and the Home dim.

- `lua/cursor.lua` owns the canvas's CSS cursor (one owner wins by priority, written only on change, a
  no-op on native) and the keyboard focus: owners list their stops (the web's focusable elements, in
  document order), Tab and Shift+Tab walk them, Enter presses, Space presses a button, a press drops
  the focus. The ring (the web's `:focus-visible` outline) is drawn by `main/gui/home.gui_script` as
  four flat GUI boxes. The hall lists its door cues, the cafe poster, the gift shop link and door
  guides; the screen chrome and the other GUIs still have to list theirs.
- While a stop has the focus the page keeps Enter from the engine (`window.__tmFocusStop`, template
  TM KEYS) and counts it for the stop's owner, who takes it once a frame with `Cursor.poll(owner)`:
  otherwise the chat's own Enter (main/presence) opened over a focused link. A press anywhere while
  focused drops the focus the same way, even when another script takes the press.
- The hall's cursor is the web's `.hall-canvas`: `grab`, `grabbing` while pressed, `pointer` only over
  the elements the web lays over the stage (door cues with their 12 px/4 px `::before`, door guides,
  the cafe poster, the gift shop link). A guided door's cue is disabled and out of the Tab order on the
  web but still shows the pointer over its door, so it is a hover target and not a stop. The web's Tab
  also stops on placards' artist links parked off screen; that is not copied.
- Known gap (review 7 L3): an address's `?from=<door>` places the arrival only for the default doors
  (`lua/route.lua` `HALL_DOOR_ROOM`: the hall's atelier door). A custom door's `?from=` is kept on the
  address but the hall cannot place the visitor at it until `GET /api/bootstrap` sends each door's
  `toDoor`; the visitor then arrives at the hall's entrance instead.
- The wheel's `preventDefault` follows the web (review 7 M2): only while the hall's walk is not locked
  (`window.__tmWheelLive`, set through `lua/wheel.lua` `live()`). Elsewhere a pinch zooms the page and a
  two-finger swipe goes Back, as on the web, including over the pond panels (a native scroller there).
- The template inserts a `<base>` only for `/museum/r/<slug>`, `/museum/atelier` and `/museum/pond`
  (review 7 M1); a bundle served from a `museum/` folder at `/museum/` resolves where it is. It still
  routes, so its first address is rewritten to `/museum`, and a reload there resolves at `/`.

## Commands

From `apps/visitor-defold`:

```sh
scripts/test.sh                                            # 52 Lua tests
scripts/build.sh html5
SETTINGS=bench/defold/test-hooks.settings scripts/build.sh html5 dist/html5-hooks
TEST_SWITCHES=1 scripts/build.sh html5 dist/html5-gamma        # gamma: Settings shows Admin mode
node scripts/smoke-html5.mjs dist/html5/TinyMuseums out/smoke
OUT=out/art/x node bench/defold/art-cases.mjs              # BUNDLE defaults to dist/html5-hooks
BASE=http://127.0.0.1:3457 OUT=out/compare/x node bench/defold/compare2.mjs 5
python3 bench/defold/analyze2.py out/compare/x
```

From the repo root: `node apps/visitor-defold/tools/export-fixture.mjs`,
`BASE=http://127.0.0.1:3457 node apps/visitor-defold/tools/export-hall-pages.mjs` (needs the local old
player and database; writes the tiers for all 26 pieces to the gitignored `out/fixture-media/`), and
`node apps/visitor-defold/tools/parity.mjs`.
