# visitor-defold

The hall visitor in Defold + Lua, for HTML5, Windows and iOS. Milestone A: one bay of the hall
(the entrance), the bunny walking and jumping on it, and the camera framing it as the web
visitor does on a phone held upright.

## Toolchain (all pinned, downloaded into `toolchain/`, gitignored)

| Tool | Version | Pinned by |
|---|---|---|
| Defold / bob.jar | 1.14.1 stable, engine sha1 `ee283d4dad9fa451dd6399d83602e1dc25133681` | `toolchain/bob.sha256` (sha256 `f47e0d21…b710b45`) |
| Java runtime | Temurin JRE 25.0.4.1+1, per host (Linux and macOS, x64 and arm64) | `toolchain/versions.sh` |
| LuaJIT (tests only) | 2.1 branch, commit `ea9eb7ed` (2026-10-30) | `toolchain/luajit.sha256` |

Bob 1.14.1 is compiled for Java 25 (class file 69); the system Java 21 fails with
`UnsupportedClassVersionError … class file version 69.0 … only recognizes … up to 65.0`, so
`fetch-bob.sh` also fetches a Java 25 runtime. Versions and URLs live in `toolchain/versions.sh`.

```sh
toolchain/fetch-bob.sh      # bob.jar + JRE, sha256-checked
toolchain/build-luajit.sh   # LuaJIT from source (needs gcc, make)
```

Nothing is installed system-wide. These tools were already on the machine and are used as they
are:

| Tool | Version | Used for |
|---|---|---|
| gcc, make | system | building LuaJIT |
| Node | 22.23.2 | `scripts/smoke-html5.mjs` |
| Playwright | 1.63.0 (repo `node_modules`), Chromium build 1243 in `~/.cache/ms-playwright` | headless HTML5 launch; run `npx playwright install chromium` if the browser is missing |
| Wine | 10.0 (Ubuntu package) | launching the Windows bundle in a throwaway `WINEPREFIX` |

Bob platform identifiers accepted by 1.14.1 (each tried with `--platform <id> build`):
`x86_64-win32`, `x86_64-linux`, `arm64-linux`, `x86_64-macos`, `arm64-macos`, `arm64-ios`,
`arm64_sim-ios` (simulator), `armv7-android`, `arm64-android`, `wasm-web`, `wasm_pthread-web`.
Rejected as "not supported": `js-web`, `x86-win32`, `x86_64-ios`, `x86_64-osx`. `wasm-web`
bundles both a plain and a pthread wasm; the loader picks the pthread one only on a
cross-origin-isolated page.

## Build

```sh
scripts/build.sh html5|windows|ios [out-dir]   # release bundle into dist/<platform>/
VARIANT=debug scripts/build.sh html5 dist/html5-debug
SETTINGS=bench/defold/test-hooks.settings scripts/build.sh html5 dist/html5-hooks   # adds the art test hooks
node scripts/smoke-html5.mjs [bundle-dir] [out-dir]   # headless Chromium, 390x844 at DPR 3: taps + screenshots
```

Measurement (from this directory; each run writes to a fresh `OUT`, default `out/compare/<timestamp>`, and
refuses the checked-in `bench/defold/results*/` archives; every server binds to 127.0.0.1):

```sh
BASE=http://127.0.0.1:3457 [BUNDLE=<html5 dir>] [ART_DELAY_MS=2000] OUT=out/compare/x node bench/defold/compare2.mjs 5
python3 bench/defold/analyze2.py out/compare/x       # needs Pillow
[BUNDLE=dist/html5-hooks/TinyMuseums] OUT=out/art node bench/defold/art-cases.mjs   # art-loading cases
```

`BASE` is a local old player (`bench/legacy/BASELINE.md` has the recipe); never a production address.

A release build prints nothing, not even Lua errors; smoke-test the debug bundle to see them. The
one exception is the tap probe: `hall.script` logs `TM_PICK <item>|none` for every tap, straight to
the browser console on the web (via `html5.run`), so the smoke test can check picks on release
builds. The smoke test taps the door, the cat through the booth's window and a painted part of the
booth over the cat, at points it finds by running `main/hit.lua` on the fixture under LuaJIT.
Bundles go to `dist/` because bob reserves `build/` for itself. `.defignore` keeps the toolchain,
tests and tooling out of bob's project scan.

## Tests

```sh
scripts/test.sh   # every test/*_test.lua under the pinned LuaJIT; nonzero exit on failure
```

The `lua/` modules make no Defold calls, so they run off-engine. Defold runs LuaJIT on Windows and
iOS but plain Lua 5.1 on HTML5: keep `lua/` to the Lua 5.1 language (no `goto`, no bit ops).

## Layout

- `main/bootstrap.collection` — loaded all session: `rooms` (`main/rooms.script`, the room
  controller) with one collection proxy per room. It loads, enables, disables and unloads rooms in
  order, holds the input focus and moves `main/session.lua`'s `gen` on every change, so a callback
  from a room that was left drops its result.
- `main/odyssey/` — The Odyssey Dash, the boat mini-game from the artist's hand-off (`odyssey_scene/`),
  the fourth app on the computer's desktop (`main/gui/minigames.gui_script`). `loader.script` (in
  bootstrap) loads its own collection proxy on demand, so its ~7 MB of painted layers are not held all
  session; `odyssey.gui_script` draws the beach, the intro, the three lanes and the result cards;
  `lua/odyssey.lua` holds the rules and `lua/odyssey_data.lua` the artist's numbers (both generated
  or fed by `tools/export-odyssey.mjs`). Landscape-only, like fishing (`lua/orientation.lua`).
  `tools/lab-odyssey.mjs` screenshots every screen at the phone, tablet and desktop sizes.
- `main/hall.collection` — the hall room: `hall` (controller script + `items` factory), `camera`
  (orthographic), `bunny`.
- `main/hall.script` — the hall: a building seen from the front with its walls cut away, walked in four
  directions. It builds the hall when a page of `GET /api/hall` lands, spawns sprites and paintings only near
  the view, and answers taps.
- `lua/hall_plan.lua` (numbers in `hall_plan_data.lua`) — rooms, walls, places for paintings and doors, and the
  extra rooms a longer collection adds. Floor units: x right, y away from the visitor; `Plan.world` turns
  them into the world. `lua/hall_floor.lua` — where one can stand, and routes. `lua/hall_walk.lua` — keys, joystick,
  drag, tap. `lua/hall_camera.lua` — the view. `lua/hall_scene.lua` — everything on the walls and floor.
- `main/hall/shell.script` with `lua/hall_shell.lua` — the building itself, one mesh and one shader.
  `main/signs` — door signs and painting labels. `main/npcs` with `lua/npc_hall.lua` — its residents.
- `lua/hall.lua` — the pages, doors and coin. `lua/layout.lua` — the old straight hall, still what installed games
  show; the door editor keeps a door's `x` valid for them.
- Check it: `scripts/lab-hall-tour.mjs` (visits and taps everything), `bench/hall-shots.mjs` (pictures),
  `bench/hall-speed.mjs` (speed of one build).
- `lua/camera.lua`, `lua/traversal.lua`, `lua/quality.lua` — ports of the web hall's camera, traversal and
  pixel-ratio governor.
- `input/game.input_binding` — `left`, `right`, `jump` (arrows, A/D, Space/W/Up) and `press`
  (left mouse, which touch screens also report for their first finger).

Sprites come from `/assets/hall/hall.atlas` and are `SIZE_MODE_MANUAL`: their `size` is set in
world units straight from the fixture, so the @2x art's pixel size never enters. The wallpaper,
baseboard and floor strips are tiled as one sprite per `tile_w` x `tile_h`, anchored at
`backdrop.pattern_origin_x` (an atlas cannot repeat-wrap); about 130 sprites, so
`sprite.max_count` is 512.

Frame rate on the web: `lua/quality.lua` ports the web hall's pixel-ratio governor
(`quality.ts`); `hall.script` feeds it frame times and applies its ratio through
`Module.getPixelRatio` + a `resize` event, so slow devices draw a smaller canvas. `game.project` sets
`engine.max_time_step = 0.25`: Defold's default (1/30 s) hands `update()` half the real time on a
15 fps device, so the bunny walked at half speed. See `bench/defold/TRACE.md`.

Paintings stream at runtime, as in the web hall. Each slot first shows its bundled placeholder, the
empty painted frame (`frame` or `frame-landscape` from the hall atlas), so a slot is never blank. From
the second frame `hall.script` queues every painting in `lua/art.lua`'s queue, which hands out work
nearest the camera first:
- fetch `pieces/<id>@<tier>.png`, at most `max_inflight` at once. The tier is the smallest of
  `Art.CONFIG.tiers` (640, 1024 px long edge) at least as long as the painting is drawn now. The
  original is for a close-up view and the hall never loads it;
- in a later frame, decode it (`image.load_buffer`), and in a later frame again create its texture
  and atlas and show it: `jobs_per_frame` such steps per frame, none on a frame with a new press;
- a response over `max_job_bytes` drops to the next smaller tier. A 404, a failed decode or
  `timeout` seconds without a result end the job: the placeholder stays and nothing retries;
- every job carries the queue's generation, and a report from before a leave (`cancel_all`) is
  dropped (`TM_ART_STALE`).

`TM_ART <name> <total ms> fetch= decode= upload= present= tier= size= queued=` is logged on the frame
the painting first draws, `TM_ART_FAIL <name> <why>` otherwise. The base URL is the page's directory on
the web. On native it is `tiny.art_base`, which must be HTTPS; without it the placeholders stay. A build
with `bench/defold/test-hooks.settings` also logs `TM_IN <epoch ms>` for every drag event and reads
`window.__tmHook` (`leave`, `enter`) each frame, for `bench/defold/art-cases.mjs`.
`assets/pieces/` is kept out of the bundle by `.defignore`; serve it at `/pieces/` beside the page.
Defold 1.14.1 logs `ERROR:RESOURCE: Empty resource path` once per `resource.create_atlas` call, even
though the atlas is created and draws.

High-DPI: `window.get_size()` and `action.screen_x/y` are both device pixels, so taps and drags
need no scaling. A fixed orthographic camera, though, measures the window in display-scaled pixels
(CSS pixels on the web), so its zoom is divided by `window.get_display_scale()`. Without that, a
devicePixelRatio-3 phone showed the hall zoomed in 3x.

## World units

Everything is in the web hall's world units, used directly as Defold units: y up, the floor line
at y = 0, an item's x/y its centre, z the web z (bigger = nearer, so it is also the draw order).
The camera sits at z 24 looking down -z, near 0.1, far 200, as in `cameras.ts`.

`lua/camera.lua`
- `frustum_height(w, h)` — visible world height: `max(6.4, 3.6 / aspect)`.
- `view_width(w, h)` — visible world width, never below 3.6.
- `center_y(frustum_height)` — camera y that keeps the floor line 77.66% down the view.
- `zoom(h, frustum_height)` — pixels per world unit, for `orthographic_zoom`.
- `bounded_x(x, view_width, left, right)` — keeps the view inside the bay; centres a short bay.
- `world_point(sx, sy, w, h, cam_x, cam_y)` — screen pixels (origin bottom-left) to world.

`lua/traversal.lua`
- `Traversal.new()`, `:reset(x)`, `:set_view(world_per_pixel, view_width)`, `:set_suspended(b)`.
- Input: `:key("left"|"right", down)`, `:release_keys()`, `:press(sx)`, `:drag(sx)`, `:release()`,
  `:jump()`, `:hop(direction)`.
- `:update(dt, min_x, max_x[, external_velocity])` — one step; run it `Traversal.steps(frame_dt)`
  times (`count, dt`: equal steps of at most 0.05 s; a pause longer than 0.25 s is not replayed).
- State: `.x` (bunny), `.camera_x`, `.height` (off the floor), `:jump_pose()` (squash, lift, flip
  degrees), `:take_jump()`, `:is_airborne()`.
- `Traversal.FIRST_FACING` (1, right) and `Traversal.face(facing, velocity)`.

Not ported yet (unused by one bay): the intro walk, `hold`/following (sitting, doors), the
unleashed camera for decorating, the mouse wheel, and `layout.ts` (the hall's rooms, doors, cafe
and gift shop; the fixture places this bay's items instead).
