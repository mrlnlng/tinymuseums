# Parity: the Defold player against the web player

The single measure of the migration (HANDOFF.md section 3). One row per player-visible feature or rule,
built from the web code (`apps/web/src/features/*`, the museum page, each room, panel and `/api` route the
player calls) at `gamma` `0dfd43a`, then matched to the Defold source.

Status: `done` (with evidence), `partial`, `missing`, `n/a-native` (a web feature an installed app can't
have; needs the owner's agreement). Size for partial/missing rows: S (hours), M (a day), L (several days).
Evidence: a lab check (its printed text), a Lua test (its `test("...")` name), or a screenshot pair path.

**How this was built (2026-11-29):** three read-only passes that read the code. Nobody has played the two
players side by side yet. A `done` row with no evidence is a claim read from the code. Many `partial`
rows are partial only because no lab plays them yet. Streams update their rows' status and evidence. The
P3 sweep plays every area on both players and records screenshot pairs in `out/parity/`.

## Summary

| Area | done | partial | missing | n/a-native |
|---|---|---|---|---|
| Hall | 48 | 4 | 0 | 0 |
| Painting viewer | 16 | 0 | 1 | 0 |
| Characters & costumes | 16 | 0 | 0 | 0 |
| Atelier | 24 | 3 | 1 | 0 |
| Presence | 22 | 3 | 0 | 0 |
| NPCs | 11 | 0 | 0 | 0 |
| Audio | 10 | 1 | 0 | 0 |
| Settings | 9 | 0 | 0 | 1 |
| Accessibility | 3 | 2 | 2 | 0 |
| Onboarding / first visit | 5 | 1 | 1 | 0 |
| Errors & offline | 9 | 1 | 0 | 1 |
| Personal rooms | 71 | 3 | 2 | 0 |
| Letters | 17 | 1 | 0 | 2 |
| Economy | 31 | 1 | 1 | 0 |
| Guest board | 18 | 1 | 0 | 0 |
| Account | 18 | 0 | 0 | 1 |
| Help guide | 6 | 0 | 1 | 0 |
| Bug reports | 6 | 0 | 0 | 0 |
| Mini-games | 27 | 0 | 0 | 1 |
| Pond: getting there, room, walking | 20 | 1 | 2 | 0 |
| Pond: casting, bite, hook, reel | 23 | 0 | 0 | 0 |
| Pond: catches, rarity, reveal, guest vs member | 17 | 2 | 0 | 0 |
| Pond: bait, wagers, live-bait chains, net, scoop | 9 | 0 | 0 | 0 |
| Pond: panels (noticeboard, journal, fishmonger) | 13 | 0 | 0 | 0 |
| Pond: room HUD, ticker, music | 4 | 0 | 0 | 0 |
| Pond: camera, album, gadgets | 6 | 3 | 0 | 0 |
| **All** | **459** | **27** | **11** | **6** |

## Owner decisions

Decided 2026-11-29:
- Presence chat reuses the guest board's text entry, made into a shared module (P1.5).
- The account card gets an export-my-data button (`GET /api/me/export`), although the web has none.
- `lua/pondtables.lua` is to be generated from `apps/web/src/features/pondgame/lib/tables.ts` by an export tool,
  like `catalog.lua`. (The inventory found it matches today, table by table.)
- `debug.keystore.pass.txt` is gitignored.
- `n/a-native` agreed: admin tools row, service worker cache, a guest's letter progress, the old local
  letters record, and installed apps signing in through the system browser. The upright prompt is ported
  (html5 build).
- Scope: the first-visit flow is ported in full, including the landing page in the game, and so are the
  artist tools (Arrange hall, follow an artist).

## Part A: Hall, viewer, characters, atelier, presence, NPCs, audio, settings, accessibility, onboarding, errors

Web paths are under `apps/web/src/`; Defold paths under `apps/visitor-defold/`. Evidence names a lab check (by its printed text), a Lua test (by its `test("...")` name) or a smoke probe. Built from the web code at `gamma` 0dfd43a, read-only.

### Hall

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Paintings load page by page (`GET /api/hall?stable=1&after=`) as the camera nears the known end | rooms/hall/room.ts:162 | main/hall.script:154, lua/hall.lua:227 | done | | hall_test "next page wanted near the known end, once at a time" | |
| A page from another epoch resets the walk | features/hall/lib/slice.ts | lua/hall.lua:87 | done | | hall_test "a page from another epoch resets the walk" | |
| A withdrawn slot keeps its place with an empty frame, not tappable | hall/scene/scene.ts | lua/hall.lua:131 | done | | hall_test "a withdrawn slot keeps its place..." | |
| Hall layout: rooms tiled from the entrance, paintings/pedestals/landmarks step round doors | hall/scene/layout.ts | lua/layout.lua | done | | layout_test (7 tests) | |
| Pedestals cycle five sprites; painting over the pond door hangs higher | hall/scene/pedestal.ts | lua/hall.lua:196 | done | | hall_test "the painting over the pond door hangs higher..." | |
| Painting plaque: title written in script (seen being written) and the artist's line under it | hall/scene/overlay.ts:55 (Placards) | lua/hall.lua, main/hall.script | done | M | lab-hall (e2d0174) | Title in script above each painting, artist line on its plaque |
| Spotlight beam over each painting | hall/scene/spotlight.ts | main/hall_fx.script, lua/hall_fx.lua | done | M | lab-hall (5248198) | |
| Ambience: valance light, drifting dust, edge shade | hall/scene/ambience.ts | main/hall_fx.script, lua/hall_fx.lua | done | M | lab-hall (5248198) | |
| Dust puff where the visitor lands a jump | rooms/hall/room.ts:604 (ambience.puff) | main/hall_fx.script, lua/hall_fx.lua | done | S | lab-hall (5248198) | |
| Petals drifting in front of the pond door | hall/scene/petals.ts | main/hall_fx.script, lua/hall_fx.lua | done | S | lab-hall (5248198) | |
| Lobby: tree with topper glow, rug, Visitor Center plaque, help-center booth | hall/scene/lobby.ts | main/fixture.lua, main/signs/ | partial | S | signs_test "Visitor Center on the lobby plaque..." | Tree glow and shadow under the skirt not checked |
| Wallpaper, floorboards and valance follow the camera | hall/scene/backdrop.ts | main/hall.script:226 sync_backdrop | done | | screenshot walk (MIGRATION Phase 2) | |
| Soft contact shadows under props | hall/scene/shadow.ts | main/hall_fx.script, lua/hall_fx.lua | done | S | lab-hall (5248198) | Only the visitor's shadow exists |
| Café: counter, sign, poster, menu, thanks board, cat | hall/scene/cafe.ts | lua/hall.lua:149 | done | | hall_test "the cafe, guest board, gift shop and doors stand where the layout puts them" | |
| Café cat's four-frame loop | hall/scene/cafe.ts | main/hall_fx.script, lua/hall_fx.lua | done | S | lab-hall (5248198) | Holds frame 1 (shortcut comment) |
| Tap the café cat: `cafe-hello`, earns secret cafe_cat | rooms/hall/room.ts:271 | lua/hall_taps.lua | done | | hall_taps_test "what each item earns, sounds and opens" | |
| Tap the matcha: click, earns secret matcha | rooms/hall/room.ts:520 | lua/carried.lua, main/hall.script | done | M | lab-hall (5be05bc) | Cup carried in the paw |
| Tap a pedestal statue: its voice, the chime animation, earns secret statue | rooms/hall/room.ts:512 | lua/hall_taps.lua, main/hall_fx.script | done | S | hall_taps_test; lab-hall "the statue sings and its notes rise" (out/lab-hall/statue-notes.png) | |
| Tap a pedestal with a helmet: wear it (presence-claimed), earns secret helm | hall/scene/helm.ts, room.ts:506 | lua/hall_helm.lua, main/hall.script | done | M | hall_helm_test; lab-hall "flies onto the head", "takes it home" | Claims helm-N via Here.want/blocked; stand drawn bare |
| Beanbag: tap to sit (hop on, seat claimed via presence), earns secret beanbag | hall/scene/sitting.ts, room.ts:281 | lua/hall_sitting.lua, main/hall.script | done | M | hall_sitting_test; lab-hall "hops on and sits", "another tap gets up" | Claims seat via Here.want/blocked |
| Hidden coin peeks from one random painting (or pedestal) per visit | hall/scene/coin.ts | lua/hall.lua:70,204 | done | | hall_taps_test "hall coin: chosen once..." | |
| Tap the coin: coin sound, earn, CoinFound card | room.ts:484, CoinFound.tsx | main/hall.script:648 | done | | lab-economy "CoinFound opens", "the coin has left the wall" | |
| Coin spins away when collected | hall/scene/coin.ts | main/gui/economy.gui_script | done | S | lab-hall "and then spins away" | |
| Tap the help-center cat: open sound, help guide, earns secret help | rooms/hall/room.ts:205 | lua/hall_taps.lua:6, hall.script:666 | partial | S | smoke "TM_SHEET help" | Defold never earns secret `help` (hall_taps has no earn for it) |
| Tap the front (entrance) door: click, leave to the landing page `/` | rooms/hall/room.ts:197 | lua/hall_taps.lua, main/hall.script `Session.enter("landing")` | done | S | lab-firstvisit "the front door leads to the landing page" | |
| Hall doors are drawn by style (gallery/forest/front), inset doors behind the floor | lobby-gallery-door.ts, rooms/door-art.ts | lua/hall.lua:182 | done | | hall_test "live doors replace the bundled ones..." | |
| Live doors from `GET /api/bootstrap` replace the bundled ones | rooms/doors.ts | main/hall.script:349 | done | | smoke "TM_BOOT doors=2" | |
| Tap a door: click, walk through into its room | room.ts:145 | main/hall.script:663 | done | | lab-atelier "the camera starts at the door end"; room-lab | |
| A door kept by a guide does not open; its guide stands by it and talks (GuideTalk), offers "go" | hall/scene/door-guide.ts, GuideTalk.tsx | lua/guide_talk.lua, main/gui/guidetalk.* | done | M | lab-hall "the guided door does not open", "a tap on the guide starts the talk", "the offer takes the visitor through" | Defold opens a guided door directly |
| A guest's door guide adds the account invite line | room.ts:96 withAccountInvite | lua/guide_talk.lua | done | S | guide_talk_test; lab-hall "a guest hears the account invite last" | |
| Walking into a doorway covers the room change (room passage) | hall/scene/room-passage.ts, lib/floor-transition.ts | main/rooms.script, main/gui/hud.gui_script passage | partial | S | lab-firstvisit (hooks build) "the dip covers the change and lifts on arrival"; out/w3/part4/defold-dip.png | Dip #3a0707 over 0.45 s, lifted when the next room is enabled. Not yet: the bunny walking up to the door first (hall.script enter_door, outside this stream) |
| Back from a room, the visitor steps out of that room's door | app/museum/(hall)/page.tsx `?from=` | main/hall.script:461 | done | | lab-atelier "the door goes back to the hall" | |
| Door name plaques over labelled doors | lobby-gallery-door.ts | main/hall.script | done | S | lab-hall shot guide-door | No labelled door in fixtures, never seen on screen |
| Gift shop: counter, note, sign, button opens the shop site in a new tab | hall/scene/giftshop.ts | lua/hall.lua:173 | done | | lab-economy "https://www.inspiratiq.art/" | |
| Visitor can walk up to the gift shop counter | room.ts:540 cameraBounds | lua/hall.lua (Hall.camera_max_x) | done | S | lab-hall "the walk ends at the gift shop counter" | Stops short (MIGRATION economy note) |
| Guest board computer opens the game desktop | room.ts:276 | lua/hall.lua:234 computer_at | done | | hall_test "the guest board's computer answers taps over its screen only" | |
| Minimap in the corner, following the visitor across rooms | rooms/minimap.ts, stage.ts:176 | lua/hall_minimap.lua, main/gui/minimap.* | partial | M | hall_minimap_test; lab-hall "draws the plan", "follows the visitor", "folds the map, and does not walk" | Hall only; no atelier map; square clip, not 7px rounded; assumes the atelier gallery door |
| Camera bounds: stop at room ends, short room centred, portrait grows taller | rooms/camera-bounds.ts, hall/scene/cameras.ts | lua/camera.lua | done | | camera_test (5 tests) | |
| Walk by keys (arrows, A/D), jump by Space/Up/W | hall/scene/traversal.ts:57 | main/hall.script:623 | done | | traversal_test | |
| Drag to walk, no fling after focus loss/resize | traversal.ts:104 | lua/traversal.lua, lua/pointer.lua | done | | input_test (6 tests) | |
| Fourth moving jump flips higher and farther | traversal.ts:311 | lua/traversal.lua | done | | traversal_test "the fourth moving jump is higher..." | |
| Upward flick on the character hops (sideways flick walks) | rooms/flick.ts, stage.ts:437 | lua/hall_input.lua | done | S | lab-hall (13c533f) | Logic ported, no input wiring in hall.script |
| Tap on the character jumps | stage.ts:455 | lua/hall_input.lua | done | S | lab-hall (13c533f) | |
| Mouse wheel / trackpad walks | traversal.ts:121 | lua/hall_input.lua | done | S | lab-hall (13c533f) | traversal.lua header: not ported |
| Hover shows a pointer cursor over tappable things | stage.ts:464 | lua/hall_input.lua | done | S | lab-hall (13c533f) | html5 build only |
| Frame-rate independent movement (short steps, no catch-up after pause) | rooms/frame-clock.ts | lua/traversal.lua M.steps, lua/clock.lua | done | | traversal_test "eight seconds of walking covers the same ground..." | |
| Resolution governor steps down on slow frames | hall/scene/quality.ts | lua/quality.lua, hall.script:470 | done | | quality_test (7 tests) | |
| `display_view` event for the nearest artist's display | room.ts:461 | main/hall.script | done | S | lab-hall (13c533f) | |
| Visit progress beacons (`/api/visit`: reached painting/landmark, taps tracked) | shared/lib/visit.ts, room.ts:453 | main/hall.script | done | S | lab-hall (13c533f); last report counts beanbag/helm | Analytics; INVENTORY lists `/api/visit` |
| "Arrange hall" for a hall-owner (canEdit from `/api/rooms/hall`) | Museum.tsx:166, decorate/HallArranger.tsx | - | done | L | arranger-lab "the hall-owner artist may arrange the hall", "it opens the arranger"; pair out/compare-rooms/arranger-hall.png | Owner: port it. Duplicate of the Personal rooms arranger row; that row owns it |
| `?paintings=N` test switch repeats the hall | Museum.tsx:28 | main/hall.script | done | S | lab-hall (13c533f) | Gamma/dev only |
| Hall pauses (no walking, hint hidden) while any overlay is open | Museum.tsx:84 isSuspended | main/hall.script | done | S | lab-hall (5248198) | Not checked for every overlay (help, coin, games) |

### Painting viewer

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Tap a painting: `painting-open`, earn art, viewer opens on that piece | room.ts:493, Walkthrough.tsx | main/hall.script:668, main/gui/viewer.gui_script | done | | smoke "TM_VIEWER show"; hall_taps_test | |
| Curtain and beam backdrop, title, framed piece, plaque, owl column, no-photos mark | Walkthrough.tsx:237 | viewer.gui_script, lua/viewer.lua | done | | viewer_test "a portrait piece on a 390x844 phone lands where the web viewer puts it" | |
| Landscape piece takes full width, hides the column | Walkthrough.tsx | lua/viewer.lua | done | | viewer_test "a landscape piece takes the full width..." | |
| Plaque text scrolls, "more" arrow | Walkthrough.tsx:291 | viewer.gui_script:89 | done | | | Screenshot only |
| Step through the artist's wall (arrows, Left/Right keys, wraps) | Walkthrough.tsx:109 | viewer.gui_script, lua/viewer.lua | done | | viewer_test "the wall is in orderIndex order..." | |
| Click sound on each step | Walkthrough.tsx:112 | viewer.gui_script step() | done | | lab-viewer "the step plays the click" | Already posted before this stream; the row was stale |
| Slide animation between pieces | Walkthrough.tsx:26,263 | viewer.gui_script slide_in() | done | | viewer_test "a step slides in from the direction it heads"; lab-viewer "the step slides in from the right"; pair out/w3/02-slide/ | 0.7 s spring, bounce 0 |
| Swipe to step | Walkthrough.tsx (none); hall/scene/mirror.ts settle | viewer.gui_script on_input, lua/viewer.lua M.swipe | done | | viewer_test "a swipe steps one piece past a fifth of the width or a quick flick"; lab-viewer "a leftward swipe steps on", "a short drag does not step"; pair out/w3/03-swipe/ | The web viewer has no swipe; the threshold is the web mirror's: 20% of width or a 0.4 px/ms flick after 6 px |
| Drop shadows on frame/column | museum.css .wt-frame filter | viewer.gui_script, assets/ui/frame-shadow.png | done | | lab-viewer "the framed piece casts its drop shadow"; pair out/w3/04-shadows/ | .wt-column has no filter on the web; the shared pedestal asset already draws it |
| "Fetching the rest of the wall…" while the wall loads | Walkthrough.tsx:249 | viewer.gui_script show_loading() | done | | lab-viewer "the wall still loading shows the loading line"; pair out/w3/05-loading/ | Inspiratiq 16 px, .8 alpha, content box centre; body.font has U+2026 |
| Neighbouring pieces prefetched | Walkthrough.tsx:130 | viewer.gui_script prefetch(), lua/viewer.lua M.around | done | | viewer_test "the neighbours either side are prefetched, next then previous, wrapping"; lab-viewer "the neighbours are prefetched" | Next then previous, wrapping, 1024 PNG; one when n=2 |
| Shop print / Get wallpaper open the browser | Walkthrough.tsx:301 | viewer.gui_script:133 | done | | | |
| Artist links (Instagram, Website) for atelier works | Walkthrough.tsx:327 | - | missing | S | blocked | The atelier does not open the viewer and its works carry no artistLinks; needs atelier collections in the viewer first |
| Close with X, Escape, Android Back | Walkthrough.tsx:121 | viewer.gui_script BACK | done | | smoke "TM_VIEWER close" | |
| `piece_view` event posted | Walkthrough.tsx:148 | viewer.gui_script:143 | done | | | |
| `view-artwork` quest event (letters) | Walkthrough.tsx:147 | viewer.gui_script report() | done | | lab-viewer "the open piece reports view-artwork", "view-artwork is reported once for the piece" | Was already posted; now once per shown piece, not again when the wall arrives |
| Hall pieces served as PNG tiers (640/1024) | artwork/lib/frame.ts | lua/art.lua | done | | art_test "tier: the smallest at least as long as drawn..." | |

### Characters & costumes

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Four bodies (bunny, cat, otter, Bruce), the slot's body loaded | hall/scene/rig.ts | main/hall.script:299, main/characters/ | done | | smoke "a member wearing the ${character}" | |
| Flat sprite stands in until the rig loads | hall/scene/character.ts | main/hall.script:440 | done | | | |
| Walk cycle blends in over 0.18 s at hall speed | rig-motion.ts | lua/rig.lua | done | | rig_test "walking blends in over 0.18 s..." | |
| Turn passes edge-on with a hop | rig-motion.ts | lua/rig.lua | done | | rig_test "a turn runs from 1 to -1 in 0.18 s..." | |
| Jump squash and stretch keep the feet line | rig-motion.ts JumpPose | lua/rig.lua | done | | rig_test "a jump squash keeps the feet line..." | |
| Jump pose (limbs) | rig.ts | - | done | S | lab-atelier "a jump poses the limbs"; rig_test "the clip: ..."; out/lab-atelier/guest-jump.png | the crouch ear dip is not baked; the rise moves in 9 baked steps |
| Idle: breathing, head sway, ear twitches, blinks | rig.ts | baked idle clip (tools/export-characters.mjs) | done | | | Screenshot/visual only |
| Blinks while walking | rig.ts blink | - | done | S | lab-atelier "walking, the visitor blinks"; rig_test "the clip: ..." | |
| Floor shadow narrows in a turn, fades in the air | hall/scene/shadow.ts | lua/rig.lua Rig.shadow | done | S | rig_test "the floor shadow narrows...", "the higher foot's lift..." | Shrink with foot lift missing |
| Chest bow spring | rig.ts | lua/rig.lua Rig.bow | done | | rig_test "the bow trails a chest turn..." | |
| Costumes show by dress/bow/top and hide what they replace | costume-visibility.ts | lua/rig.lua, lua/outfit.lua | done | | rig_test "costumes show by dress, bow or top..." | |
| Layer conflicts (cape vs cardigan swap) | hall/scene/layers.ts | lua/wardrobe.lua | done | | wardrobe_test "the cardigan goes over a dress, the cape and cardigan swap..." | MIGRATION still lists `layers.ts` as not yet: stale |
| Outfit read from `GET /api/me/slots` (v1-v3 upgrade, device merge) | shared/lib/slots | lua/outfit.lua, hall.script:375 | done | | outfit_test (7 tests) | |
| Guest's outfit kept on device under the web's key | features/economy, slots | main/outfit_store.lua | done | | lab-atelier "after a reload the guest is still the cat" | |
| Sparkle around the visitor on an outfit change | rooms/atelier/room.ts:93 sparkle | - | done | S | lab-atelier "the change sparkles about the visitor"; out/lab-atelier/guest-sparkle.png | |
| Carrying (cup), seated and helmeted poses for self | carried.ts, sitting.ts, helm.ts | lua/hall_sitting.lua, lua/hall_helm.lua, lua/carried.lua | done | M | hall_sitting_test, hall_helm_test; lab-hall | See hall rows |

### Atelier

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Enter by the hall's gallery door, leave by its own door | rooms/atelier/room.ts | main/atelier/atelier.script | done | | lab-atelier "the door goes back to the hall" | |
| Loading curtain (AtelierLoading) entering/leaving | AtelierLoading.tsx, Museum.tsx:285 | - | partial | S | lab-atelier "the loading curtain covers the atelier", "the curtain lifts"; atelier_test "the loading curtain lays out as the web's at 390x844"; out/lab-atelier/loading.png | entering done; leaving is drawn by the hall's opening curtain on the web (Hall row "Opening curtain") |
| "The atelier could not open. Back to the museum" error | Atelier.tsx:74 | - | done | S | code only: main/atelier/loading.gui_script (the rig failing to load is the only failure; a tap goes back to the hall) | |
| Entrance plaque text and title | hall/scene/atelier.ts:496 | main/atelier/plaque.go, title.go | done | | | Screenshot |
| Collection rooms past the entrance (try-on pieces, buttons, price tags) | hall/scene/atelier.ts:503 | - | done | L | lab-atelier "the camera walks on into Bruce's booth", "a tap on the form tries the tutu on" | MIGRATION not-done |
| Collection paintings open in the viewer among their room's works | Atelier.tsx:24 onPainting | - | missing | M | | webp rooms paintings: needs PNGs via custom_resources, a viewer change and spots from GET /api/bootstrap?atelier=1; the booth frames do not show hung paintings yet |
| Wardrobe tap opens the closet; glass opens the mirror | atelier/room.ts:180 | atelier.script, lua/atelier.lua | done | | lab-atelier "the wardrobe opens the closet", "the glass opens the mirror" | |
| Glints on wardrobe and mirror until first opened (localStorage seen) | hall/scene/atelier.ts:427,477 | - | done | S | aaa6ded (glints and beacons until opened); code only | |
| Closet: tabs, two wheels, surprise me, wear this | ClosetView.tsx | atelier.gui_script, lua/wardrobe.lua | done | | atelier_test "the closet lays out as the web's at 390x844"; wardrobe_test "the wheels turn..." | |
| Closet pop animation on each change; podium spotlight | ClosetView.tsx:183 | atelier.gui_script | partial | S | atelier.script closet pop; visual only, no lab check | podium spotlight not confirmed |
| Wear this: close sound and `change-outfit` quest event | ClosetView.tsx:239 | atelier.gui_script:315 | done | | lab-atelier 30 ok; atelier.script dress posts quest |  |
| Mirror: turn or swipe through four characters, tap to become | MirrorView.tsx | atelier.gui_script | done | | atelier_test "the mirror lays out..."; lab-atelier "the reflection becomes the cat" | |
| Mirror shows neighbouring characters | MirrorView.tsx, hall/scene/reflection.ts | - | done | M | lab-atelier "the cat stands in the glass between its neighbours"; out/lab-atelier/guest-mirror.png | MIGRATION not-done |
| Mirror swipe hand hint (once per session) | MirrorView.tsx:17 | - | done | S | lab-atelier "the first mirror of the session shows the swipe hint" | |
| Entrance mirror's live reflection | hall/scene/mirror-reflection.ts | - | done | M | lab-atelier "the visitor is reflected in the entrance mirror"; out/lab-atelier/guest-reflection.png; parity-fix atelier #10 (opacity 0.8, sheen and blue wash) | no saturate(.8) brightness(1.06) filter |
| Blur behind close-ups | globals.css | atelier.script build_stage (dim only) | partial | S | parity-fix atelier #8: the dim covers the whole window (extruded atlas; edge strips 80,46,43 -> 51,22,20 vs web 40,6,6) | the web blurs the room under its dim; needs a render script with a blur pass and `render =` in game.project; the HUD and purse are hidden, not dimmed (shared with hall) |
| Gems on kept characters; seal on kept pieces; price tag under an unkept piece | MirrorView.tsx:137, ClosetView.tsx:340 | lua/owned.lua | done | | owned_test "the price tag shows under an unkept piece only" | |
| Keep stamps: one per unkept thing, hold 0.9 s to buy (`POST /api/wallet/buy`) | AtelierKeeps.tsx | lua/keeps.lua, keeps.gui_script | done | | lab-atelier "holding it keeps the otter", "letting go early keeps nothing" | |
| Keep stamp ring fill, purse shake on insufficient, kept flash | AtelierKeeps.tsx:145 | keeps.gui_script:227 | done | S | keeps_test "the stamps' animations follow globals.css keep-*"; lab-atelier "holding it keeps the otter"; out/lab-atelier/member-keep.png | Error sound yes; shake and ring animations missing |
| Guests see a lock and "Sign in to keep what you're wearing." | AtelierKeeps.tsx:235 | keeps.gui_script:98,197 | done | | keeps_test "...guests see a lock" | |
| First keep-stamp hint (once per session) | AtelierKeeps.tsx:19 | - | done | S | lab-atelier "the first stamps of the session show how to keep" | |
| Leaving takes off what is not kept, and it flies home | atelier/room.ts:113 flyHome | lua/owned.lua | done | S | lab-atelier "what is not kept flies home"; out/lab-atelier/guest-fly-home.png | Fly-home animation missing |
| Each change writes `PUT /api/me/slots/outfit`, restamping only changed places | atelier/room.ts, wardrobe.ts | lua/wardrobe.lua | done | | wardrobe_test "a change restamps only the places that changed"; lab-atelier "the server keeps the cat" | |
| Entering earns secret `atelier` | atelier/room.ts:183 | - | done | S | lab-atelier "entering earns the atelier secret" | |
| Atelier shares a presence room (`atelier`) | atelier/room.ts:177 | main/atelier/atelier.script, main/presence/presence.go | done | S | lab-presence (test-hooks) "TM_PRESENCE join atelier", both see each other | Only the hall joins presence |
| NPCs in the atelier | atelier/room.ts:169 npc info | lua/npc_places.lua, main/npcs/npcs.script | done | M | lab-atelier "the atelier mounts the room NPCs", "an NPC stands in the atelier" | Same base cast as the hall. |
| Atelier wallet via economy (`Session.wallet`) | economy/store.ts | atelier.script:96,125 (own fetch/buy) | done | | lab-atelier 30 ok | MIGRATION "to join" |
| Guest's device outfit merged into the member slot on sign-in | economy/slots | - | done | S | lab-atelier "the guest's outfit is merged into the member's slot", "the device copy is cleared once claimed" | MIGRATION not-done |

### Presence

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Ticket (`POST /api/presence/ticket`), hello, welcome; native ticket without Origin | presence/lib/presence.ts, join-room.ts | main/presence/presence.script:33, lua/presence.lua | done | | presence_test "ticket, hello, welcome..."; lab-presence (3 clients) | |
| State every 200 ms moving with company, else 4 s heartbeat | presence.ts | lua/presence.lua:18 | done | | presence_test "with company, moving sends every 200 ms..." | |
| Others drawn 200 ms behind, interpolated, then extrapolated | presence/lib/peers.ts | lua/presence_peers.lua | done | | presence_test "presence peers: drawn 200 ms behind..." | |
| Others drawn as their characters in their outfits (8 nearest) | scene/remote-visitors.ts | main/presence/figure.lua | done | | lab-presence screenshots | |
| Name tags over visitors | remote-visitors.ts | presence.gui_script | done | | lab-presence | |
| Speech bubbles | remote-visitors.ts | presence.gui_script:150 | done | | presence_test "others' states, chat and leaving" | |
| Full room moves to the next instance; lost socket retries with backoff | presence.ts | lua/presence.lua | done | | presence_test "a full room moves to the next instance..." | |
| Chat button with how many are here | ChatButton.tsx | main/presence/chat.lua | done | | | |
| Chat panel: last 20 lines within 30 min | ChatButton.tsx, chat-history.ts | chat.lua:107 | done | | | |
| Chat history survives moving between rooms in the tab | lib/chat-history.ts | main/presence/chat.lua | done | S | lab-presence a-history-after-reload | Presence lives in the hall collection only |
| Mute chat / mute one visitor | ChatButton.tsx:202 | chat.lua:119 | done | | | |
| Visit alone (saved on device): leave the room, hide others | WalkAlone.tsx | chat.lua:75, lua/presence.lua | done | | presence_test "walking alone leaves the room, and coming back joins again" | |
| Offline / visiting-alone status lines | ChatButton.tsx:190 | chat.lua:160 | done | | | |
| People list "Here with you" | ChatButton.tsx:255 | main/presence/chat.lua | done | S | pair web-chat-panel / a-panel | Present in code; not checked against web layout |
| Sending chat (text box, IME, Enter) | ChatButton.tsx:241 | main/presence/chat.lua | done | M | lab-presence (07f04b5) | Economy's text entry can be reused |
| Refusal notes (empty, long, contact, blocked, too-soon, closed) | ChatButton.tsx:62 | main/presence/chat.lua | done | S | lab-presence notes too-soon, empty, contact, blocked; out/presence-web/web-chat-note-*.png | Rules ported, no notes shown (no sending) |
| Enter opens chat | ChatButton.tsx | main/presence/chat.lua | done | S | lab-presence "TM_CHAT open 2 lines" | |
| Player card over a visitor: name, their room's wallpaper and hearts, Visit button | scene/player-card.ts | lua/presence_card.lua, main/presence/card.lua | done | M | presence_card_test "laid out as the web's at 390x844"; lab-presence open/closed card, door visits | `Session.visit(slug)` exists for it |
| Hidden tab leaves the room after a limit | presence.ts:21 HIDDEN_LIMIT_MS | lua/presence.lua, main/presence/page.lua | done | S | presence_test "a tab hidden over 60 s leaves..."; lab-presence "B left after 60.1 s hidden" | |
| One tab at a time joins (tab-turn) | lib/tab-turn.ts | lua/presence.lua, main/presence/page.lua | done | S | lab-presence second tab takes the room, focus gives it back | Uses the web's tiny-presence-turn channel |
| Seat / helmet / cup poses on others | remote-visitors.ts, room.ts:558 | lua/presence.lua (sends sit/helm/cup from Here.self) | partial | M | - | Hall writes Here.self.sit/helm/cup and presence sends them; drawing other visitors' sit/helm/cup poses not done |
| Item claims (helmet, seat) | presence.ts | main/presence/presence.script (Here.want/blocked/owns), lua/hall_sitting.lua, lua/hall_helm.lua | partial | S | pond-lab-presence (pond spots) | Claims work end to end after the wave-2 merge (seat, helm-N, pond-spot-N); other visitors' sit/helm/cup poses not drawn |
| Screen-reader announcer "Another visitor is here." | remote-visitors.ts:112 | main/presence/page.lua | done | S | presence_chat_test "arrivals..."; lab-presence live region | |
| Presence in atelier, pond and personal rooms | join-room.ts (`atelier`, `pond`, `r-*`) | main/atelier/atelier.script, main/room/room.script, main/pond/pond.script | done | M | lab-presence (test-hooks) atelier + personal; pond-lab-presence "sees the bot as a cat" | Hall only |
| Native build check of extension-websocket | - | game.project | partial | S | | MIGRATION not-done |

### NPCs

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Cast and day schedule match the web sample for sample | npcs/schedule.ts, cast.ts | lua/npc_schedule.lua, npc_cast.lua | done | | npc_schedule_test "matches the web schedule's output sample for sample" | |
| At most four NPCs in the hall, residents nearest the entrance first | npc-layer.ts | lua/npc_layer.lua | done | | npc_layer_test "the hall draws at most four NPCs..." | |
| Wander: stops only at their kinds, keep clear of neighbours and player | npcs/wander.ts | lua/npc_wander.lua | done | | npc_wander_test (14 tests) | |
| Greets the player once per visit; work and meet emotes | wander.ts | lua/npc_wander.lua, main/npcs/emotes.lua | done | | npc_wander_test "greets only when the player enters range..." | |
| Places: paintings, desks, boards, seat, doors | npcs/places.ts, room-places.ts | lua/npc_places.lua | done | | npc_places_test (5 tests), including pond-bank clamping | |
| Walk/idle sheets streamed as each nears view; floor shadows | npc-layer.ts:150 | main/npcs/npcs.script | done | | smoke "TM_NPC ready" | |
| New cast sheets (Bram colourways, Percy spruce/white) | public/assets/npcs/ (untracked) | lua/npc_cast.lua, tools/export-npcs.mjs | done | S | cast.ts names only `npcs/bram-walk` and `npcs/percy-walk` (grep) | The colourway PNGs are not referenced on gamma, so the game keeps the base sheets; none of the PNGs were committed from apps/web. |
| Fade in/out (250 ms) entering side rooms | npc-layer.ts FADE_MS | lua/npc_layer.lua | done | S | npc_layer_test "a side room fades a face in over 250 ms; the hall draws it at once" | Residents and wanderers fade over 250 ms in atelier/pond/personal; the hall draws them at once. |
| Reduced motion holds idle cels still | npc-layer.ts:133 | lua/npc_layer.lua, main/npcs/npcs.script, lua/motion.lua | done | S | npc_layer_test "...still"; motion_test; lab-motion still.png | npcs.script passes `still` from lua/motion.lua and re-reads the media query every second. |
| NPCs in atelier, pond, personal rooms | rooms/*/room.ts npc | lua/npc_places.lua, main/npcs/npcs.script, main/{atelier,pond,room} collections | done | M | npc_places_test (4 new); lab-atelier "an NPC stands in the atelier"; pond-lab "an NPC stands in the pond"; room-lab "the personal room mounts its NPCs"; pairs out/w3/part4/{web,defold}/{atelier,pond}.png | Pond NPCs walk in depth with the web's scale and lift, with every work spot clamped onto the bank; a personal room lists the furniture it actually stands. |
| Door guides standing at their doors | hall/scene/door-guide.ts | lua/guide_talk.lua, main/npcs/npcs.script | done | M | lab-hall "the guided door does not open" | See hall |

### Audio

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Nothing sounds before the first gesture | sound/lib/gesture.ts | lua/audio.lua, audio.script | done | | audio_test "silent until the first gesture..." | |
| Muted or hidden page: silent; settings saved | useSoundEffects.ts | lua/audio.lua | done | | audio_test "muted, or with the page hidden, nothing sounds..." | |
| First run imports the web's `tm_sound`/`tm_volume` | useBackgroundMusic.ts | audio.script:28 | done | | audio_test "...the web player's settings import" | |
| 24 effects at their own levels | useSoundEffects.ts:9 | main/audio/effects.lua | done | | smoke `TM_AUDIO play` | |
| Hall music: fades in to 0.38 of volume, pauses on blur/hidden, resumes | useBackgroundMusic.ts | lua/audio.lua music_step | done | | audio_test "music waits for the gesture, then fades in..." | |
| Atelier track | SoundProvider.tsx:21 | main/atelier/atelier.script, main/audio/audio.script, tools/export-audio.mjs | done | S | lab-atelier "the atelier asks for its own track", "the page plays the atelier track" | Exported to assets/audio/music/atelier.ogg and fetched as page audio on html5; not in the first download. |
| Pond and room tracks | SoundProvider.tsx:22 | main/pond/pond.script, main/room/room.script, main/audio/audio.script, tools/export-audio.mjs | done | S | pond-lab "the page audio track is the pond"; room-lab "the page plays the personal-room track" | atelier/pond/room.ogg are served beside the bundle and fetched when each room loads; the hall track stays in the archive. Native has no room tracks yet. |
| Footsteps loop while walking | useSoundEffects.ts:45 setWalking | lua/audio.lua walking, main/audio/audio.script, main/{hall,atelier,pond,room} scripts | done | S | audio_test "footsteps run only above the walking speed and on the floor"; lab-motion "walking starts the footsteps loop" | The loop stops on a jump, a stop, mute, a hidden page and a room change; WALKING_SPEED 0.12 as stage.ts. |
| Click on any clickable button (global) | useSoundEffects.ts:248 | per-GUI `play` calls | partial | S | lab-firstvisit "the gear plays the click sound", "the account row plays the click sound" | HUD gear/rows click now; viewer steps still silent |
| Music held while another player (pond iPod) plays | SoundProvider.tsx:63 holdMusic | lua/audio.lua set_held, main/audio/audio.script, main/pond/camera.gui_script | done | S | audio_test "holdMusic fades the track out..."; pond-lab "the pond track is held while it plays", "the pond track comes back" | The dock plays pond-song.ogg and holds the pond track; the progress bar and seeking are not ported. |
| Jump sound once per jump that leaves the floor | stage.ts | hall.script:535 | done | | | |

### Settings

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Gear button top right, panel opens/closes, press outside closes | SettingsMenu.tsx | main/gui/hud.gui_script | done | | lab-sheets "the account row opens the sign-in card" | |
| Escape closes the panel and returns focus | SettingsMenu.tsx:17 | main/gui/hud.gui_script | done | S | lab-firstvisit "Escape closes the settings panel" | No DOM focus to return; the panel consumes the key |
| Account row | SettingsMenu.tsx:61 | hud.gui_script:105 | done | | lab-sheets | |
| Bug Report row | SettingsMenu.tsx:71 | hud.gui_script:108 | done | | lab-sheets "the bug row opens the report" | |
| Entrance row (back to the landing page) | SettingsMenu.tsx:90 | main/gui/hud.gui_script | done | S | lab-firstvisit "the settings Entrance row leads to the landing page"; out/w3/part1/{web,defold}-settings.png, out/w3/part7/defold-landing-settings.png | Left out on the landing page itself, as ScreenChrome.tsx does |
| Audio row: speaker icon, "Audio", On/Off | SoundToggle.tsx:46 | main/gui/hud.gui_script | done | S | lab-firstvisit part1 screenshot pair; hud_settings_test | |
| Volume slider | SoundToggle.tsx:54 | main/gui/hud.gui_script, audio.script set_volume | done | S | hud_settings_test "the volume slider fills the web's track and clamps"; lab-firstvisit "the volume slider drags without a script error" | |
| My room house button | ScreenChrome.tsx:40 | main/gui/home.gui_script | done | | room-lab "the house leads to the owner's room" | |
| One trip at a time (repeat taps ignored while loading) | ScreenChrome.tsx:9 | main/rooms.script | done | S | lab-firstvisit (hooks build) "one trip for three taps" | A repeat of the trip under way is dropped; a different room asked for meanwhile still queues, so no request is lost |
| Admin tools row (ADMIN_MODE) | AdminTools.tsx | - | n/a-native | | | Proposal: dev/admin only, not in the game |

### Accessibility

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Screen reader: artworks in view listed with their artist | (web: hall-index nav, placards DOM) | lua/a11y.lua, main/a11y/a11y.script | done | | a11y_test "artworks in view are listed left to right with their artist" | html5 only |
| Artist index nav ("Artists in the museum", links) for crawlers/readers | app/museum/(hall)/page.tsx:27 | - | missing | S | | |
| Every button has an accessible name (aria-label) | all components | - | missing | M | | Canvas GUI; needs a DOM mirror on html5 |
| Keyboard focus/Tab through buttons; modal focus trap | shared/hooks/useModalFocus.ts | sheets only (`tab`) | partial | M | | Only sheet fields tab |
| Reduced motion (intro, petals, ambience, NPCs, close-ups) | 18 files use prefers-reduced-motion | lua/motion.lua, main/npcs/npcs.script, main/atelier/atelier.script, main/pond/pond.script | partial | S | motion_test; lab-motion still.png / moving.png; reduced lab-atelier "suppresses the change sparkle", "skips the fly-home animation"; pairs out/w3/part5/{web,defold}/{hall-still,hall-moving,atelier-still}.png | Done for NPCs; atelier piece fades, glints, beacons, sparkles, close-up slides/pop and fly-home; pond framing, ripples, sparkles and gate sign; the fishing view (float bob and jitter, sway, rays, reveal capped at 1.3 s). Still theirs: native hall/minimap; atelier loading/mirror/keep GUIs; presence bubbles; room decor; minigames. Hall intro and landing are not ported. |
| Open piece read out in the viewer | Walkthrough.tsx (h2) | viewer.gui_script aria-live | done | | lab-viewer "the open piece is read out" | html5 only: a polite live region says the piece title; the web has no live region, native skipped |
| Status announcements (keep stamps, loading, guide lines) | AtelierKeeps.tsx:236, GuideTalk.tsx:49, AtelierLoading.tsx:17 | lua/announce.lua, main/audio/audio.script, main/atelier/atelier.script, main/pond/pond.script, main/gui/guidetalk.gui_script | done | S | announce_test; lab-atelier "the loading curtain is announced", "the keep stamp is announced"; lab-hall "the guide line is announced" | One html5 role=status aria-live=polite region (off-screen); native prints the same text. |

### Onboarding / first visit

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Landing page (cat peeks, sign-in/up, enter) | features/landing/*, app/page.tsx | main/landing/ (a room), lua/landing.lua | partial | L | landing_test; lab-firstvisit "Create your account opens the account card", "Start visit goes back into the hall", "Enter on the landing page goes into the hall"; out/w3/part7/{web,defold}-landing.png | Stage, plaque and tagline are one exported picture (cover-fitted), so their entrance animations and LandingFx (glints, mist, pokes, mouse parallax) are not drawn; the leaving iris is a plain fade to dark |
| Opening curtain (HallSkeleton) opens when the hall is ready | Museum.tsx:279, HallSkeleton.tsx | main/gui/curtain.gui_script, lua/hall_opening.lua | done | S | hall_opening_test "the curtain eases open and its note fades and pulses"; lab-firstvisit "the curtain opens once the hall is ready"; out/w3/part2/{web-curtain,defold-curtain}.png | "…" is missing from ui.font |
| Opening walk-in intro from the front door | traversal.ts:223 playIntro, room.ts:580 | lua/traversal.lua play_intro, main/hall.script | done | S | traversal_test "the opening intro starts the bunny at the door and walks it to the entrance"; lab-firstvisit "the opening intro walks in from the front door", "the intro ends at the entrance" | Input is locked during it and a press ends it, as traversal.ts locked |
| Swipe hint once per session after the intro, gone on first move | SwipeHint.tsx | main/gui/swipehint.gui_script, lua/first_visit.lua | done | S | first_visit_test; lab-firstvisit "the swipe hint shows once after the intro", "the hint goes on the first move"; out/w3/part3/{web,defold}-hint.png | No drop shadow |
| Ready gate: waits for fonts and the art in view | room.ts:567 hallIsReady | lua/hall_opening.lua, main/hall.script view_art | done | S | hall_opening_test "waits for fonts and the art in view", "the art in view, as scene.ts viewArt"; lab-firstvisit TM_READY | Fonts are bundled, so always ready |
| Help guide: booth, tips, bug-report link | HelpGuide.tsx | lua/help_guide.lua | done | | smoke "TM_SHEET help"; sheet_test | |
| Atelier first-time glints and hints | atelier.ts, MirrorView.tsx, AtelierKeeps.tsx | - | missing | S | | See atelier |

### Errors & offline

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Hall fails to start: message (role=alert) | Museum.tsx:194, stage.ts:222 | main/hall.script init, main/gui/curtain.gui_script | done | S | lab-firstvisit (debug build, ?fail=1) "a hall that cannot start says why", "the reason is a role=alert for screen readers"; out/w3/part6/defold-fail.png | The error is the Lua error text, as the web shows String(error) |
| Offline start: hall still walks on bundled first page and doors | - (web needs the server) | main/hall.script:466, hall-pages/ | done | | smoke run without art ("404 for ...") | Defold better than web |
| A page that fails is retried/skipped without breaking the walk | slice.ts; rooms/hall/room.ts fetchNextSlice | lua/net.lua page_retry_delay, main/hall.script request_page | done | S | net_test "a failed hall page retries in 0.5 s doubling..."; lab-hall-retry "the retry waits about 1 s: 1006 ms"; out/w3/part7/hall-retried.png | 500 ms doubling, cap 10 s, reset by a page that lands; the visitor keeps walking. |
| A painting that fails to load keeps its empty frame | hall/scene/placeholder.ts | lua/art.lua | done | | art_test "queue: failures are terminal and never retried" | |
| An expired session token signs the app out | member-session.ts | hall.script:368 | done | | | |
| HTTP retry rules per route (safe GETs back off) | shared/lib/* | lua/net.lua | done | | net_test | |
| Keep stamp failure: error sound | AtelierKeeps.tsx:146 | keeps.gui_script:236 | done | | | |
| Presence lost: "Finding the other visitors…", reconnect with a fresh ticket | ChatButton.tsx:194 | chat.lua:161, lua/presence.lua | done | | presence_test "reconnect takes a fresh ticket" | |
| Slow/metered connection defers optional prefetch | shared/lib/connection.ts | lua/connection.lua, main/npcs/npcs.script | partial | S | connection_test; lab-motion "a metered connection defers the optional NPC prefetch" | The game's optional prefetch is the NPC sheet a screen ahead; art and pages the visitor needs are never deferred. Frame preloading has no Defold equivalent. |
| Service worker caches versioned media | public/sw.js, ServiceWorker.tsx | - | n/a-native | | | Proposal: installed apps cache differently; html5 build could keep the SW |
| "Turn your phone upright" prompt for sideways phones (html5) | ScreenChrome.tsx:57 | main/gui/turn.gui_script, lua/first_visit.lua | done | S | first_visit_test "the upright prompt shows on a sideways phone and turns the phone"; lab-firstvisit "a sideways phone is asked to turn upright", "turned upright, the prompt goes"; out/w3/part5/{web,defold}-sideways.png | Native builds never show it |

## Part B: Rooms, letters, economy, guest board, account, help, bugs, mini-games

Built from the web code at `gamma` (`0dfd43a`). Paths are repo-relative and short: `web/` = `apps/web/src/`, `df/` = `apps/visitor-defold/`. PR = `web/features/hall/components/PersonalRoom.tsx`, DD = `web/features/rooms/decorate/DecorDrawer.tsx`.
Evidence names a lab check (quoted check text), a Lua test (quoted test name) or a screenshot folder. "Unit only" means only a Lua test covers it and no lab plays it.

### Personal rooms

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Visit a member's room by slug (`/museum/r/<slug>`) | `web/app/museum/r/[slug]/page.tsx` | `df/main/gui/home.gui_script` (`?room=`), `df/main/room/room.script` load_room | done | | room-lab "a guest sees r-cozy" | Only on html5, through `?room=`. |
| Deep links into the installed apps (`/museum/r/<slug>`) | same | none | missing | M | | Native gets no slug. Already listed in MIGRATION. |
| `Session.visit(slug)` from a player card | presence player card (web) | main/presence/card.lua | done | S | lab-presence card door leads into the room | The hook is there, but nothing calls it yet (no player cards). |
| Private room shows the "This room is private" card | `HomeSignIn.tsx` variant private | `room.script` load_room fail | partial | S | | Defold plays the error sound and jumps back to the hall. No card, no copy. |
| Room not found shows a 404 or "This room could not open" + Back link | `page.tsx` notFound; PR `error` | `room.script` load_room fail | done | S | room-lab "...leads back to the hall"; pair out/compare-rooms/failed.png | private rooms show the same line: the API answers 404 for both |
| House button ("My room") opens your own room, hidden while you are in it | `shared/components/ScreenChrome.tsx` | `df/main/gui/home.gui_script` | done | | room-lab "the house leads to the owner's room" | `POST /api/rooms/home`. |
| House while signed out shows "Sign in to get your own room" with a Sign in button, and refreshes after sign-in | `app/museum/home/page.tsx`, `HomeSignIn.tsx` | `home.gui_script` go_home | done | S | lab-sheets "the signed-out house opens its sign-in notice", "the house asks again after signing in"; sheet_test "the house's sign-in notice"; out/lab-sheets/home-signin.png | Html5: HomeSignIn copy (title, body, Open account, Back to the museum) in the account card, not a full page; after sign-in the house asks again. |
| Arrival plaque "<owner>'s room" over the door for visitors | PR `room-arrival` | none | done | S | room-lab "a visitor arrives under the plaque"; pair out/compare-rooms/arrival.png; parity-fix room #23: room-lab "under reduced motion it runs 1.4 s" | |
| Door back to the hall | `rooms/personal/room.ts` hitTest | `room.script` on_input door | done | | room-lab "the door leads back to the hall" | |
| Door brass plate "Museum", the owner's name board (shrinks for long names), the Open/Closed sign | `personal/room.ts` DOOR_SIGN/NAME_SIGN/OPEN_SIGN | `room.script` place_signs/show_open | done | | room-lab screenshots `df/out/room-lab-gamma` | |
| Signs dimmed by the room's darkness (sign filter) | `personal/room.ts` signFilter | none | done | S | room-lab "the signs take the room's dark"; room_test; parity-fix room #1: the signs draw above the shade (room_test "signs take the dark once") | |
| Owner turns the Open sign: unlock/lock sound, reverts with the error sound on failure | `personal/room.ts` setOpen, PR setOpen | `room.script` turn_sign | done | | room-lab "the owner turns the sign to Closed" / "and back to Open" | The web's card-flip animation is not ported. |
| Open sign flip animation | museum.css `.room-open-sign-card` | none | done | S | room_test flip; turning played in room-lab; parity-fix room #23: no turn under reduced motion | |
| Room art: cozy backdrop, ceiling, side walls, wallpaper/baseboard, props, silhouettes, contact shadows, cords | `rooms/themes/cozy.ts` | `df/lua/room.lua`, `room.script` show_arrangement | done | | `test/room_test.lua`; `tools/room-web.mjs` / `scripts/room-web-ref.mjs` screenshot pairs | |
| Room light: gloom grows with dirt, attic-window sun, bare-bulb glow | `personal/room.ts` gloomFor/lightOf, `themes/room-light.ts` | `lua/room.lua` gloom/light/shade, `room.script` paint_shade | done | | `test/room_test.lua` | |; parity-fix room #2: additive bulb halo/core and dirty-air motes (room_test "bulbs breathe", "dirty-air motes")
| Messes and wear drawn (cobweb, stain, peeling, dust, old canvases, wall/floor wear, boards at the far end) | `cozy.ts` canvases, pose | `lua/room.lua` WEAR, pose | done | | `test/room_test.lua` | |
| Room length from the page (`width`) | `page.tsx` width | `room.script` build `view.width` | done | | room-lab "width=12" / "width=20" | |
| Removed procedural fish filtered out of the arrangement | PR keptPlacements | `lua/room.lua` Room.kept, decor.lua enter | done | | decorate_test "the procedurally drawn fish are gone; the artist-asset fish stay" | |
| Room music track | `sound/SoundProvider.tsx` ROOM_TRACK | `room.script` init music room, `main/audio/audio.script`, `tools/export-audio.mjs` | done | S | room-lab "the personal room asks for its own track", "the page plays the personal-room track" | room.ogg is served beside index.html, outside the Defold archive; native has no room track yet. |
| Decorate button (owner only, not while editing) | PR `decor-enter` | `df/main/room/decor.gui_script` idle | done | | decor_ui_test "the Decorate button and the mailbox sit where the web puts them" | |
| Decorate loads the server draft and version, plays the open sound; on failure shows "could not be opened for decorating" | PR enterEdit | `df/main/room/decor.lua` enter | done | | room-lab "Decorate opens the drawer on the draft" | |
| Double tap on Decorate does not load twice | PR isEditingRef | decor.lua `entering` | done | | | |
| The view lowers so the floor clears the drawer | PR setEditing / controller rise | decor.lua target_rise | done | | room-lab screenshots | |
| The visitor fades to 30% while decorating | PR setCharacterOpacity(0.3) | none | done | S | room-lab (visitor at 30%); pair out/compare-rooms/drawer.png | |
| Drawer chips: All, Furniture, Wall, Small things, Trophies, Room, In room, Shop | DD TABS | decor.gui_script TABS | done | M | room-lab; pair out/compare-rooms/drawer.png | The Shop chip and its stamp balance are missing. The "In room" n/40 bubble is there. |
| Room stars meter (stars, caption, bar, screen-reader text) | DD decor-meter, logic roomStars | decor.gui_script layout_drawer | done | | decor_ui_test "the drawer, its head, chips, hint and cards match the web drawer"; decorate_test "room stars map the six levels onto 1-5" | |
| Save status dot and label (Saved / Saving… / Not saved yet / Offline, will retry) | PR SAVE_LABELS | `lua/decor_draft.lua` LABELS | partial | S | decor_draft_test; font_test "names every character in the copy it has to draw"; parity-fix room #16: offline label after the dot, the meter narrows (decor_ui_test "offline, the status words follow the dot") | The glyph now exists; room owner must change `saving = "Saving..."` to the web's ellipsis. |
| Tap a card to place it (middle of the view, nearest free spot, small things on a table first) | PR placeNew, logic restInView/freeX | decor.lua place_new, decorate.lua placeNew | done | | room-lab "a card tap places the thing"; decorate_test "tap to place finds a free spot on a surface in view" | |
| Drag a card up to carry it into the room (a sideways swipe scrolls the cards instead) | PR carryMove | decor.gui_script carry → decor.lua carry | done | | room-lab "a card carried up lands in the room" | |
| Carry ghost: lifted, tilting, landing shadow, highlighted band | `decorate/controller.ts` ghost/highlight | decor.lua show_ghost | done | | room-lab screenshots | |; parity-fix room #14/#15: band tinted, not darkened (tints straight, the material premultiplies), floor band on select (room_test "the landing band")
| Pick up and move a placed thing; things resting on it ride along | PR carryEnd move, logic moveWithRiders | decor.lua carry_move/carry_end | done | S | room-lab "dragging it moves it" | Unit only, no lab check. |
| Drop a carried thing on the drawer to put it away | PR overDrawer | decor.lua over_drawer | done | S | room-lab "dropped on the drawer, it is put away"; parity-fix room #13: room-lab "carrying it shows \"Drop here to put it away\"" | Unit only. |
| Selection: dashed outline and a toolbar (Flip, Put away) riding above the thing | PR decor-toolbar | decor.lua draw_outline, toolbar msg | done | S | room-lab "the toolbar flips it"; out/room-lab/selected.png | Not played in a lab. |
| Flip; put away (things on top drop to the floor) | PR flip/putAway | decor.lua flip/away | done | S | room-lab "the toolbar flips it" | Unit only. |
| Undo, up to 40 steps | PR undo HISTORY_LIMIT | decor_draft.lua undo | done | S | room-lab "Ctrl+Z undoes" | Unit only. |
| Keyboard while decorating: Ctrl/Cmd+Z, Delete/Backspace, F, arrow nudges, Escape | PR onKey | none | done | S | room-lab "F flips it back", "an arrow nudges it", "Delete puts the selected thing away" | |
| Drag empty space to pan the room while decorating | PR onSurfaceMove panBy | decor.lua pan | done | | | |
| "In room" list: tap a placed thing to find it (glide and select) | DD tab room, PR focusPlaced | decor.gui_script focus → decor.lua glide | done | | | "Nothing is out yet. Place something from All." matches. |
| Edge markers "‹ n" / "n ›" for things out of view; tapping pans to the nearest | PR decor-edge, panToward | art only (`lua/decor_art.lua` edge) | done | S | room-lab (edge markers); e51d9cf | The art is exported but nothing draws it. |
| Landed thing bounces | controller bounce | decor.lua self.bounce | done | | | |
| Dust puffs when a thing lands or is built, big puffs for a new star level or a knock-through | PR puffAt/puffs | none | done | S | room-lab (puffs) | |
| Build job: a new thing takes `buildSecondsFor(ref)` with a countdown ring, then settles with a puff and the jump sound | PR startJob('build'), decor-work | none | done | M | room-lab "a new thing takes its build time", "Done waits while something is being built" | Defold places things at once. |
| New star level toast "Your room is a N-star room now!" with the harp | PR apply | decor.lua apply | done | | | Unit only. |
| 40-thing limit notice | PR canPlaceNew | decor.lua place_new | done | S | Lua test only (not played in a lab) | No lab. |
| Room tab: wallpaper and baseboard you own; tap one to apply it | DD walls tab, PR applyFinish | decor.gui_script walls → finish | done | S | room-lab "a wallpaper you own goes up from the Room tab"; pair out/compare-rooms/walls.png | Unit only. |
| Room tab: room size card (current) and next-size Knock through card with its price | DD walls size cards | none | done | M | room-lab "Knock through buys room:storeroom and the room grows to 15" | |
| Knock through: buy `room:<size>`, the room grows at once, harp, toast "You knocked through! Welcome to your …", pan and puff | PR knock-through effect, DD knockThrough | `lua/decorate.lua` ROOM_SIZES/nextRoomSize only | done | M | room-lab "Knock through buys room:storeroom and the room grows to 15"; out/room-lab/knocked.png | The size rules are ported, but there is no UI or purchase. Defold keeps the page's width until a reload. |
| Shop tab: buy props (`prop:<ref>` via `/api/wallet/buy`), "Buy · N stamps", greyed when short, "…" while buying | DD shop tab, purchase | none | done | M | room-lab "Buy pays for the mirror through the wallet"; pair out/compare-rooms/shop.png | Rules only. |
| Shop tab: buy finishes (`finish:<id>`) and apply them | DD keepFinish | none | done | S | room-lab (finishes bought through economy) | |
| Wallpaper/baseboard try-on: Try/Trying toggle that previews on the room, undone when leaving the Shop tab or the drawer | DD tryOn, PR previewFinish | none | done | S | room-lab "Try shows a shop wallpaper...", "leaving the shop puts the room back"; pair out/compare-rooms/shop-trying.png | |
| Shop notes: "Not enough stamps for that yet." / "That could not be bought just now." / "…is yours" note / "Sign in to shop for your room." / "You have everything in the shop. What a collection!" | DD shopNote, justBought, empties | none | done | S | room-lab; pair out/compare-rooms/shop.png | |
| New! badge on owned things not yet placed (tm:room:seen), cleared on placing, set again on buying | PR newRefs/markSeen/unseeBought | none | done | S | room-lab "the bought mirror waits under All" | |
| Hint while there is dirt: "Messes are for the broom…" | DD decor-hint | decor.gui_script hint | done | | | |
| Draft autosave 700 ms after a change, with the version | PR saveSoon | decor_draft.lua | done | | room-lab "the draft saves itself (PUT draft)"; decor_draft_test | |
| One save at a time, always of the newest arrangement | PR saveNow | decor_draft.lua | done | | decor_draft_test "a change made while saving is saved next, offline retries back off" | |
| Offline or 429/5xx: back off 2/4/8/15/30 s and show "Offline, will retry" | PR RETRY_MS | decor_draft.lua RETRY | done | S | room-lab "it is retried 2 s later"; out/room-lab/offline.png | Unit only, not played in the room. |
| Coming back online retries at once | PR `online` listener | none | done | S | room-lab "back online, it saves at once..." | |
| 409 conflict: show the server's draft and the "changed in another tab" notice, unless the conflict was our own lost save | PR sendDraft | decor_draft.lua | done | S | room-lab "a 409 shows the newest draft, with the notice"; out/room-lab/conflict.png | Unit only. |
| 409 member mismatch: "You signed in as someone else in another tab…" | PR sendDraft | decor_draft.lua SIGNED_ELSEWHERE | done | S | Lua test only (not played in a lab) | Unit only. |
| 400: put back only the refused thing, with reasonLabel | PR withoutRejected | decor_draft.lua, decorate.withoutRejected | done | S | Lua test only (not played in a lab) | Unit only. |
| Changes sent as you leave (pagehide/visibility keepalive PUT) | PR flush | none | done | S | room-lab "leaving the page sends the unsaved change" | html5 keepalive; native needs a shared pause hook |
| `X-TM-Member` on room writes | PR roomHeaders | room.script net.member | done | | room-lab "the member header on writes" (header comment) | |
| Done: saves what is left, then publishes; harp, "Saved! Visitors will see your room like this." | PR done | decor_draft.lua finish, decor.lua | done | | room-lab "Done publishes" / "the published room has the two new things" | |
| Done while a job or payment is running: "Hold on, still working: about Ns to go." / "Hold on, still paying for that." | PR done | none | done | S | room-lab "Done waits...", "the broom waits for the work in hand" | No jobs in Defold yet. |
| Done offline / publish 409 notices | PR done failure copy | decor_draft.lua finish | done | S | Lua test only (not played in a lab) | Unit only. |
| Broom button (only while there is mess), first-time spark, the "Tidy up" tooltip | PR room-broom | none | done | M | room-lab "the broom opens tidying"; out/room-lab/broom.png; parity-fix room #4: gold pulse halo (decor_ui_test "the broom has the web's 2.4-second scale and golden-halo pulse") | the hover-only "Tidy up" tooltip is not ported |
| Sparkles over each mess while the room is dirty | PR room-mess-sparkle | none | missing | S | | |
| Tidy mode: no drawer, messes glow, tap a mess to pay and clean it (`clean:<id>` via buy) | PR enterEdit('tidy'), cleanNow, controller.glow | none | done | L | room-lab (tidy pay and clean); out/room-lab/tidy.png; parity-fix room #3: mess halos breathe in tidy mode (room_test "tidy halos breathe") | This is why letter 0 cannot finish. |
| Repair badges (hammer) on damage; tap bare wall or floor to fix all of its wear | PR repairs, offerWear | none | done | M | room-lab "a tap on bare wall repairs its wear (15 s)"; out/room-lab/repairing.png | |
| Clean job ring and countdown, the mess removed for good (undo never brings it back), puff | PR finishJob | none | done | M | room-lab (clean job ring); out/room-lab/cleaning.png | |
| First clean: free and 2 s, "Your first tidy-up!…" / "Lovely! One mess down…", tm:room:first-clean | PR celebrate | none | done | S | room-lab "the first clean takes two seconds" | |
| Each clean published quietly; the last one closes tidy mode with "All clean!…" | PR keepChain, done('', true) | none | done | S | room-lab "the clean room is published and tidying closes"; out/room-lab/all-clean.png | |
| Tidy notices: "Not enough stamps to clear/repair that yet.", "could not be opened for tidying" | PR cleanNow/enterEdit | none | done | S | room-lab "too few stamps..."; parity-fix room #17: placed above the broom, under no badge | |
| Room presence (other visitors in a member's room) | `web/features/rooms/personal/room.ts` via useRoom | main/room/room.script, main/presence/presence.go | done | M | lab-presence a-personal.png | Belongs with the presence rows. Listed so it isn't lost. |
| Hall arranger (the hall-owner artist arranges the hall's paintings in the museum) | `web/features/rooms/decorate/HallArranger.tsx`, Museum.tsx `/api/rooms/hall` | none | done | M | arranger-lab 16 ok (open, Down, Save as hallPlacements, Remove, Add, refused save, Publish, reload, close); arranger_test; pairs out/compare-rooms/arranger-*.png | same-origin html5 only (studio session cookie) |
| Studio-placed doors and door guide lines in the hall | `web/features/studio/components/DoorEditor.tsx`, `rooms/doors.ts` | hall doors from `GET /api/hall` | partial | M | | The hall stream owns this. The pond's studio-placed doors are on MIGRATION's not-done list. |

### Letters

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Mailbox button with "Letters" label, shown to the owner when not decorating | `web/features/letters/components/LetterMailbox.tsx`, PR | decor.gui_script layout_idle | done | | decor_ui_test "the Decorate button and the mailbox sit where the web puts them" | |
| Mailbox badge with the count of unopened letters | LetterMailbox `letter-mailbox-badge` | decor.gui_script letters_changed | done | | room-lab "the first letter waits in the mailbox" | |
| Letter 0 arrives on the first visit to your own room (ensureLettersStarted) | `letters/progress.ts` ensureLettersStarted | decor.gui_script load_letters | done | | room-lab "the letters slot is started (letter 0 delivered)"; letters_test "the first visit delivers letter 0 once" | |
| Mailbox opens the first waiting letter, else the latest | LetterMailbox open | decor.gui_script latest_letter/open_letter | done | | room-lab "the mailbox opens the letter" | |
| Letter sheet: kicker "A letter from Wally", title, body with the name filled in, "Wally" signature | LetterMailbox sheet | decor.gui_script open_letter | done | | decor_ui_test "the letter sheet stacks kicker, title, paragraphs, signature and quest"; font_test covers its copy; pair out/w3/part8/web/web-letter.png / out/w3/part8/defold/letter.png | Web name = visitor name ?? owner name ?? "friend". Defold uses owner name ?? "friend". |
| Letter texts byte-identical | `letters/letters.ts` LETTERS | `df/lua/letters.lua` | done | | letters_test "all eight letters are data, available flags and chain are explicit" | |
| Quest line: QUEST label, quest text, n/count, "Done!" | LetterMailbox QuestLine | decor.gui_script quest box | done | | letters_test "a plain quest view caps at one" | |
| "Next letter (n waiting)" button | LetterMailbox openNext | decor.gui_script next | done | | room-lab "with \"Next letter (1 waiting)\"", "Next letter opens letter 2", "both openings are saved" |  |
| Close by X or a tap on the scrim; open/close sounds | LetterMailbox close | decor.gui_script hide_sheet | done | | | |
| Opening a letter is recorded and saved | `progress.ts` markLetterOpened | decor.gui_script save_letters | done | | room-lab "opening it is saved" / "the slot has letter 0 opened" | |
| Chain: completing letter N delivers N+1; stops at the first unavailable letter; letter 7 on opening 6 | `progress.ts` settle/recordEvent | `lua/letters.lua` | done | | letters_test "cleaning the room completes letter 0…", "the chain stops at the first unavailable letter" | Unit only past letter 0. |
| Counted quests count distinct details (view-artwork ×3, seasonal-items ×3) | progress.ts COUNTED | letters.lua | done | | letters_test "viewing artwork counts distinct pieces and needs three" | |
| Early events kept and credited when their letter arrives | progress.ts recordEvent | letters.lua | done | | letters_test "an early event is kept and completes as soon as its letter arrives" | Only works if Defold records the events, and it mostly doesn't (see the emit sites below). |
| Member progress in the `letters` slot, merged by unions and maxima | `letters/sync.ts`, progress.ts memberSlot | decor.gui_script save_letters, letters.lua merge_slot | done | | letters_test "a member's local letters become a slot doc…", "repeating an upload changes nothing" | |
| Server merge pushed live from another tab or device | progress.ts slot.subscribe | none (read once when the room opens) | partial | S | | Defold re-reads only on the next visit. |
| Quest events recorded anywhere in the museum, not only in the room | `letters/events.ts` reportQuestEvent (global store) | decor.gui_script `quest` message (personal room only) | done | | quests_test; room-lab "placing a thing is a quest step kept in the slot" | Needs a bootstrap-level letters service that every room can post `quest` to. |
| Guest progress kept on the device (tm:letters:guest) | progress.ts write guest | none | n/a-native | | | Proposal: not needed. Only owners see the mailbox, and the web never merges a guest record into a member's, so nobody can see this state. |
| Legacy per-member localStorage record merged into the slot once | progress.ts imported | none | n/a-native | | | Proposal: no legacy Defold record exists. |
| Letter rewards (letter 1: "starter-decoration" potted plant) | letters.ts reward | letters.lua data | done | | | The web grants no reward either ("shows without it rather than pretending", progress.ts:8). MIGRATION's "letter rewards not built" is the same on both. |
| Unlock notes (east gallery, wardrobe, calendar) | letters.ts unlocks | letters.lua data | done | | | Recorded only, unenforced on both. |

### Economy

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Wallet for the member: balance, items, bait, today (`GET /api/wallet?tz`) | `web/features/economy/store.ts` refreshWallet | `df/lua/economy.lua`, `df/main/gui/economy.gui_script` | done | | lab-economy "the member's wallet arrives" | |
| Member found again after sign-in or sign-out; carry claimed on joining | store.ts memberChanged/claimCarryOver | economy.gui_script load_member (Account.version) | done | | economy_test "signed out, earnings are carried and claimed in a batch on joining" | No lab joins mid-run. |
| A claim names a source and the server prices it; claim keys | `economy/lib/claim.ts` | economy.lua build_claim | done | | economy_test "claims carry the server's claim keys and refuse what it would" | |
| Signed-in outbox: retry with backoff, survives a restart, 400 drops, 401 keeps | `lib/outbox.ts`, store.ts flushOutbox | economy.lua | done | | economy_test "an outbox survives a restart", "400 drops a claim; 401 keeps it for later" | |
| Back online: flush the outbox at once | store.ts onOnline | lua/economy.lua update() | done | S | by equivalence: due claims are sent every frame | The web flushes only claims already due |
| Signed-out carry (today's, plus once-only ones, cap 200) | `lib/carry.ts` | economy.lua carry_* | done | | economy_test "carry and outbox helpers match lib/carry.ts and lib/outbox.ts" | |
| Join invite toast once per session: "Members collect stamps for this. Join to keep them." | CoinToast invite, store.ts maybeInvite | economy.gui_script show_toast | done | | lab-economy "a guest is invited to join for the stamps" | Once per run, not per sessionStorage session. Same in practice. |
| Tapping the invite opens the account sheet | CoinToast `openAccount` | economy.gui_script on_input | partial | S | | Native signs in. Html5 does nothing; the comment predates the html5 account card in `main/sheets`. |
| Earned toast "+N stamps" with the coin sound; nothing for a repeat | CoinToast | economy.gui_script | done | | lab-economy "the stamps toast"; economy_test "the toast shows earnings, the cap once per source, nothing for a repeat" | |
| Daily cap toast "Your stamp book is full for today", once per source | CoinToast capped | economy.lua toast_for | done | | economy_test (same) | |
| Earn: hidden coin (10, daily) | `rooms/hall/room.ts:487` | `lua/hall_taps.lua` | done | | lab-economy "the coin's claim" | |
| Earn: painting viewed (art, 5, once per piece) | hall/room.ts:496 | hall_taps.lua | done | | | |
| Earn: statue voice (secret statue) | hall/room.ts:514 | hall_taps.lua | done | | | |
| Earn: café cat (secret cafe_cat), "cafe-hello" sound | hall/room.ts:271 | hall_taps.lua | done | | lab-economy "the café cat" | |
| Earn: matcha (secret matcha) | hall/room.ts:522 | hall_taps.lua | done | | lab-economy "the matcha" | |
| Earn: help-center cat (secret help) | hall/room.ts:206 | hall_taps.lua SOUND only | done | | hall_taps_test | Defold opens the guide and earns nothing. One line in hall_taps.react. |
| Earn: helm on a pedestal (secret helm) | hall/room.ts:509 | lua/hall_helm.lua | done | S | hall_helm_test; secret helm earned (lab-hall) | Needs the helm prop (hall area). |
| Earn: beanbag sit (secret beanbag) | hall/room.ts:283 | lua/hall_sitting.lua | done | S | hall_sitting_test; secret beanbag earned (lab-hall) | The beanbag isn't built (MIGRATION). |
| Earn: entering the atelier (secret atelier) | `rooms/atelier/room.ts:183` | none | done | | atelier.script init earn | |
| Earn: guest note posted (secret guest_note_posted) | `guestboard/components/GuestBoard.tsx:73` | `guestboard.gui_script:311` | done | | lab-economy "the note is pinned up" | |
| Earn: games (colorrecall, sketch) go through `earn()`: toast, outbox, guest carry and invite | ColorRecall.tsx:67, SketchGuess.tsx:323 | `minigames.gui_script` claim, `lua/reward.lua` | done | | lab-minigames "Sketch Guess earns through the economy" | Defold posts `/api/wallet/claim` itself. Members get no toast, no retry and no outbox. Guests' rewards are dropped. It should post `earn` to economy. |
| Buy: ok / insufficient (402) / error; the wallet updates | store.ts buy | economy.lua buy, `buy`/`buy_result` msgs | done | | economy_test "buying updates the wallet; 402 is insufficient; signed out is an error" | |
| One wallet for every room (atelier, decorate) | store.ts singleton | atelier and `decor.lua` enter fetch `/api/wallet` themselves | done | | lab-atelier 30 ok; room-lab "Decorate opens the drawer" | MIGRATION's "To join" item. Decorate reads items once and never sees later purchases. |
| One shop catalogue | `packages/core/src/economy/catalog.ts` | `lua/catalog.lua` and `lua/economy_items.lua` | done | | economy_test "one catalogue, in catalogue order, prices the atelier and the drawer" | Two generated copies. |
| Hidden coin on one random wall per visit | `hall/scene/coin.ts` | `lua/hall.lua` coin_items | done | | lab-economy "the coin is tapped" | |
| CoinFound card: urn, "You found a coin!", code text, the coin spinning in; a tap or Escape closes | `hall/components/CoinFound.tsx` | main/gui/economy.gui_script | done | S | lab-hall "and then spins away" | The spring spin-in and the spin-away are missing. |
| Matcha cup carried in the paw after the tap | `hall/scene/carried.ts`, matcha.ts | lua/carried.lua, main/hall.script | done | S | lab-hall (5be05bc) | |
| Gift shop link opens the shop site | `hall/scene/giftshop.ts`, CafeLink | hall_taps url | done | | lab-economy "the gift shop" | |
| Walking right up to the gift shop counter | web traversal | lua/hall.lua (Hall.camera_max_x) | done | S | lab-hall "the walk ends at the gift shop counter" | The visitor stops short. |
| Purse (balance) on the account card | `economy/components/Purse.tsx` in AccountSheet | none | done | S | lab-sheets "the purse shows the wallet's balance"; out/lab-sheets/account-menu.png |  |
| Stamp label "1 stamp" / "N stamps" | `economy/lib/stamp.ts` | economy.lua stamp_label | done | | economy_test "ownership and labels" | |
| Analytics: coins_earned, daily_cap_reached, coins_invite_shown (`track`) | store.ts emitEarned/maybeInvite | main/gui/economy.gui_script | done | S | lab-hall last report includes coins_invite_shown | Defold posts no `/api/visit` events at all. Cross-cutting. |
| Admin unlock-everything / undo | `shared/components/AdminTools.tsx`, store.ts unlockEverything | none | missing | S | | Admin mode only. Propose leaving it out of the player (owner decision). |

### Guest board

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Tap the hall's board to open it (open sound) | hall/room.ts cafeRoom tap | hall_taps guest-board | done | | lab-economy "the guest board opens" | |
| Board screen: heading "Leave your mark on the wall", board art, pinned notes in NOTE_PLACES, intro, "Add a note" | `guestboard/components/BoardScreen.tsx`, PinnedNotes | `df/main/gui/guestboard.gui_script`, `lua/guestboard.lua` | done | | guestboard_test "the board screen matches the web at 390x844" | |
| Notes fetched by page (`GET /api/guestboard?limit&cursor`), invalid notes dropped | `hooks/useGuestNotes.ts` | guestboard.gui_script load_page | done | | lab-economy "its first page of notes arrives"; guestboard_test "pages flatten once each, invalid notes dropped" | |
| First page refreshed every 30 s while open | useGuestNotes refreshInterval | guestboard.gui_script REFRESH | done | | | |
| Read screen: tap a pinned note to read it up close | ReadScreen | guestboard.gui_script read | done | | lab-economy "a pinned note opens up close" | |
| Carousel: prev/next arrows, swipe, the neighbours a slide away, more loaded near the end | ReadScreen embla, onNeedMore | guestboard.gui_script step/drag, LOAD_AHEAD | done | | lab-economy "the next note"; guestboard_test "…the carousel's snap…" | |
| Arrow keys step notes on the read screen | ReadScreen onKey | main/gui/guestboard.gui_script | done | S | lab-economy "the left arrow steps back a note", "the right arrow steps on" | Not checked whether left/right reach the board. |
| Compose: message and name fields, max lengths, placeholders, the note's colour | ComposeScreen | guestboard.gui_script compose | done | | lab-economy "the note to write"; guestboard_test "the read and compose screens match the web at 390x844" | |
| Publish only once both fields are filled (trimmed) | ComposeScreen canPublish | lua/guestboard.lua | done | | guestboard_test "message length classes, characters and trimming" | |
| Publish: back to the board, pinned first at once, taken out again if the post fails | GuestBoard publish, useGuestNotes post | guestboard.gui_script | done | | lab-economy "the note is pinned up"; guestboard_test "a posted note is pinned first, and taken out again when the post fails" | |
| Server refusal shows its reason; network failure "Your note could not be pinned up. Check your connection and try again."; back to compose with the draft | GuestBoard publish catch | guestboard.gui_script | done | | lab-economy "the server turns a note away and says why"; guestboard_test "what a failed post says…" | |
| Posts never retried | useGuestNotes | guestboard.gui_script | done | | | |
| Confirm sound and earn on success; error sound on failure | GuestBoard publish | guestboard.gui_script:311 | done | | | |
| Escape: from read or compose back to the board, from the board closes it; scrim tap does the same | GuestBoard onKey, scrims | guestboard.gui_script back | done | | lab-economy "Escape closes the board" | |
| Text entry on html5 (phone keyboard, IME, paste) | native inputs | guestboard.gui_script page fields | done | | | |
| Text entry in installed apps: paste and moving the cursor | native inputs | Defold text input | partial | S | text_input_test "the installed-app cursor" | Cursor: arrows, Home/End, tap to place. Paste needs a clipboard native extension (not added). |
| Keyboard lift (the card rises above the phone keyboard) | `hooks/useKeyboardLift.ts` | lua/guestboard.lua, main/gui/guestboard.gui_script | done | S | guestboard_test; lab-economy "the card rises over the keyboard", "and settles back" | No web pair (needs a real visualViewport) |
| Fades between board screens | GuestBoard AnimatePresence | main/gui/guestboard.gui_script | done | S | lab-economy green with fades | |
| Pinned notes drawn on the board in the hall itself (clear of the sit area) | `hall/scene/guestboard.ts` GuestBoardNotes, PinnedNotes avoidSitArea | main/gui/guestboard_pins.*, main/gui/guestboard_note.lua | done | M | lab-economy "TM_GB pins 11"; pair board-pins | |

### Account

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Opens from the settings panel's Account row | `shared/components/SettingsMenu.tsx` | `df/main/sheets/sheets.gui_script` | done | | lab-sheets "the account row opens the sign-in card" | |
| Export my data (GET /api/me/export), Defold only by owner decision 2026-11-29 | none on web (`exportData` unused) | `main/sheets/` | done | S | lab-sheets "Export my data downloads the JSON"; sheet_test "Export my data" | Html5 downloads tiny-museum-data.json; native writes it to the save folder and says where. |
| Opens from the join invite and the room sign-in card | CoinToast, HomeSignIn openAccount | economy.gui_script / home.gui_script | done |  | lab-economy "tapping the invite opens the account card"; lab-sheets "the signed-out house opens its sign-in notice" |  |
| Sign in (email, password) against the cookie routes on html5, with the web's errors | `account/components/AccountSheet.tsx` | `lua/account_flow.lua` | done | | lab-sheets "sign-in posts the typed email with the page", "signed in, the menu shows"; sheet_test "account: a web guest signs in and up against the cookie routes, with the web's errors" | |
| Create account toggle ("New here? Create account" / "Have an account? Sign in"), with its error copy | AccountSheet mode create | account_flow.lua | done | | sheet_test (same) | Html5 only. |
| Installed apps: sign in and sign up in the system browser | n/a on web | account_flow.lua IN_BROWSER, `/native/sign-in?mode=create` | n/a-native | | sheet_test "account: an installed app's guest goes to the browser for both…" | Proposal: keep the browser flow (in-app sign-up can't get a token). |
| "Walk alone" switch on the sign-in card and the member menu | AccountSheet `<WalkAlone />` | none on the card | done | S | sheet_test "a web guest's sign-in card and its Walk alone switch"; lab-sheets "Walk alone turns on", "and off again"; out/lab-sheets/account-guest.png vs out/web/signin-walk.png | Same setting as the chat panel's Visit alone (Here.alone and the presence save). |
| Guest name note "In the museum you're X. With an account you can choose your own name." | AccountSheet | account_flow.lua:80 | done | | | |
| Member menu: email, purse, "In the museum you're X" | AccountSheet menu | account_flow.lua | done | S | sheet_test "the member's menu…", "a sentence with a bold name wraps"; out/lab-sheets/account-menu.png vs out/web/member-menu.png | Name in Sniglet ExtraBold, also on the guest card. |
| Change name; reserved name refused; "Name saved." | AccountSheet name | account_flow.lua | done | | lab-sheets "the name is saved and the menu says so" | |
| "Pick a name for me" (a random seed) | AccountSheet reroll | account_flow.lua reroll | done | | sheet_test "account: names from a seed match core's" | |
| Change password; "Password changed."; member header sent | AccountSheet password | account_flow.lua | done | | lab-sheets "the password change carries the member header" | |
| Delete account with its password, refused then accepted, back to sign-in | AccountSheet delete | account_flow.lua | done | | lab-sheets "Delete account asks for the password", "the account is deleted and the card is back to sign-in" | |
| Sign out | AccountSheet sign-out | account_flow.lua sign_out | done | | sheet_test "a member changes name, password and deletes the account…" | |
| Unsaved-changes warning before sign-out or delete ("Some of your saved things haven't reached the server yet…", Cancel / Continue anyway) | AccountSheet DIRTY_WARNING, Pending | none | done | M | sheet_test "the unsaved-changes warning guards sign-out and delete"; net_pending_test | Pending = a member's non-GET requests in flight or queued in any Net client (not the web's slot dirty set). No lab check. |
| Close by X, scrim or Escape | AccountHost, AccountSheet | sheets.gui_script back | done | | lab-sheets "Escape closes the card" | |
| Paste and cursor movement in fields | native inputs | sheets.gui_script text/backspace | done | S | sheet_test; text_input_test; lab-sheets types, tabs and submits through the page fields | Html5: page inputs over the canvas (paste, IME, caret). Native: cursor keys and tap to place; no paste. |
| Export my data | `/api/me/export` (no button on web) | none | done | | | Neither has a button. |
| "Keep this on other devices" button | `account/components/KeepOnOtherDevices.tsx` | none | done | | | Not mounted anywhere on the web (dead code). |

### Help guide

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Opens from the help-center cat (open sound) | hall/room.ts lobby tap, Museum.tsx | hall.script:667 | done | | | It doesn't earn the secret (see economy). |
| Booth in three bands, scaled from 1 down to 0.75 to fit | `hall/components/HelpGuide.tsx` | `lua/help_guide.lua`, sheets.gui_script | done | | sheet_test "help guide: on a 390x844 phone the booth stands where the web's does" | |
| Touch tips vs pointer tips (coarse pointer) | HelpGuide TOUCH_STEPS/POINTER_STEPS | sheets.gui_script self.touch | done | | | Texts identical. |
| "Something not working? Tell us" closes the guide and opens the bug report | HelpGuide help-report | sheets.gui_script | done | | | |
| Close by the scrim or Escape | HelpGuide | sheets.gui_script | done | | | |
| Spring drop-in animation | HelpGuide motion.div | help_guide.lua spring, sheets.gui_script render_help | done | S | sheet_test "the booth drops in on motion's spring"; smoke "the help guide opens" (probed at rest) | Entrance only: the booth leaves without the exit fade. |
| The guide cat talking in the hall | `hall/components/GuideTalk.tsx` | none | missing | S | | Hall or NPC area, maybe. Listed so it isn't lost. |

### Bug reports

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Opens from the settings Bug Report row and the help guide link | SettingsMenu, HelpGuide | sheets.gui_script | done | | lab-sheets "the bug row opens the report" | |
| Card: "Something not working?", "What happened?" field, optional contact, device note, max lengths | `feedback/components/BugReportSheet.tsx` | `lua/bug_report.lua` | done | | sheet_test "sheet: the bug report card matches the web's" | |
| Send waits for a message; posts message, contact, page and core's context keys | BugReportSheet, `feedback/lib/bug-report.ts` | bug_report.lua | done | | sheet_test "bug report: Send waits for a message, and the body keeps only core's context keys" | |
| The last 10 script errors sent along | bug-report.ts recentErrors | `sys.set_error_handler` | done | | | |
| Thank-you card "Thank you! We'll take a look and get it fixed." with the confirm sound | BugReportSheet sent | sheets.gui_script | done | | lab-sheets "the card thanks the visitor" | |
| Server error shown with the error sound | BugReportSheet error | bug_report.lua | done | | | No lab check for the failure path. |

### Mini-games

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| The guest board's computer opens the game desktop (open sound) | hall/room.ts hitTestDesktop, Museum.tsx | `Hall.computer_at`, `df/main/gui/minigames.gui_script` | done | | lab-minigames screenshot `hall-computer`, `desktop` | |
| Game desktop: Sketch Guess, Color Recall, Monets Lily Pond cards with blurbs | `minigames/registry.ts`, GameDesktop | minigames.gui_script GAMES | done | | sketchbook_test "the game desktop matches the web's boxes" | |
| Pond card goes to the pond | Museum.tsx pickGame | minigames.gui_script Session.enter("pond") | done | | | |
| Frame: open/close sounds, Escape/Back closes, back to the desktop | `minigames/components/MinigameFrame.tsx` | minigames.gui_script frame/BACK | done | | | |
| Color Recall intro: "A color flashes. Pick it out of four close matches.", "Best streak: N" | `colorgame/components/ColorRecall.tsx` | minigames.gui_script, `lua/colorgame.lua` | done | | sketchbook_test "Color Recall's intro matches the web's boxes" | |
| Color Recall show → mask → pick; "Remember this color…" / "Hold it in your mind…" | ColorRecall phases | colorgame.lua | done | | sketchbook_test "Color Recall's show and pick phases match the web's boxes"; lab-minigames `color-show`, `color-pick` | |
| Color maths, separation and show time tighten with the streak | `colorgame/lib/color.ts`, round.ts | colorgame.lua | done | | colorgame_test "the colour maths matches lib/color.ts", "separation and show time tighten with the streak" | |
| Success/failure sounds; the run ends on the first miss; "Final streak N" | ColorRecall | colorgame.lua | done | | colorgame_test "a run shows, masks, takes picks and ends on the first miss"; lab-minigames `color-over` | |
| Color Recall best streak saved under `tm:colorrecall:best` | ColorRecall BEST_KEY | minigames.gui_script:235 `tiny-museum:colorrecall-best` | done | | minigames.gui_script (old key read as fallback) | Wrong key, so html5 doesn't share the web's best (sketch keys are right). |
| Color Recall reward: streak > 0 earns `game colorrecall` | ColorRecall:67 | colorgame.lua earn, reward.lua | done | | lab-minigames | Members only, no toast. See economy. |
| Sketch Guess chooser: three modes (Sketch, Zoom in, Colour only), difficulties with hints, "Surprise me" with the dice roll | SketchGuess, `sketchguess/lib/modes.ts` | `lua/sketchguess.lua`, minigames.gui_script | done | | sketchbook_test "Sketch Guess's chooser matches the web's boxes"; lab-minigames `sketch-choose` | The dice spins but doesn't hop. Surprise me's dashed border is missing (MIGRATION). |
| Rounds fetched from `GET /api/sketch` (planned, distinct paintings, JPEG `jpgUrl`) | `sketchguess/lib/api.ts`, plan.ts | sketchguess.lua plan | done | | sketchguess_test "a plan keeps the first round and gives distinct paintings" | |
| Sketch mode: strokes drawn in, "Reveal more" | `sketchguess/lib/reveal.ts` | minigames.gui_script stroke texture | done | | lab-minigames `sketch-guess`, `sketch-more` | |
| Zoom mode: close-up on the busiest cell, "Zoom out" | `sketchguess/lib/focus.ts` | sketchguess.lua focus | done | S | sketchguess_test "the zoom focus lands on the inked cells", "the clue eases as the web's CSS transitions do"; lab-minigames MODE=zoom; part8 `web`/`defold-zoom` `sketch-easing-zoom.png` | |
| Colour mode: blurred colour, "Sharpen" | reveal.ts | minigames.gui_script downsample | done | S | sketchguess_test "the clue eases as the web's CSS transitions do"; lab-minigames MODE=colour; part8 `web`/`defold-colour` `sketch-easing-colour.png` | |
| Scoring: stars by step, a streak of three earns a bonus star with the level-up sound; "Yes! N stars" / "N in a row! Bonus star" / a wrong pick names the painting | SketchGuess choose/message | sketchguess.lua | done | | sketchguess_test "three rounds score by step, a streak of three earns a bonus…", "a wrong pick names the painting…" | |
| Stars row in the header | SketchGuess Stars | minigames.gui_script | done | | sketchbook_test "Sketch Guess's round matches the web's boxes" | |
| Star burst on a correct answer | SketchGuess StarBurst | minigames.gui_script star_burst | done | S | lab-minigames "three in a row bursts the stars"; part8 `web`/`defold` `sketch-burst0..5.png` | |
| Bunny artist moods (drawing, cheering) | `sketchguess/components/BunnyArtist.tsx` | minigames.gui_script bunny | done | S | sketchguess_test "the bunny draws, cheers, is sad, and rests between rounds"; part8 `web`/`defold` `sketch-drawing.png`, `sketch-answered.png` | Web art through export-minigames.mjs; the web's poses and pencil motion. |
| Pulsing buttons | globals.css button-pulse | minigames.gui_script button | done | S | part8 `web`/`defold` `color-intro.png`, `color-pulse-1.png`, `color-pulse-2.png` | |
| Failed round load: "Try again" | SketchGuess error/retry | minigames.gui_script retry | done | | sketchguess_test "…a failed load can be retried" | |
| Last page: total, "Best on <mode>, <level>: N · Best streak: N", Share my stars / Play again / Back to the hall | SketchGuess done | minigames.gui_script | done | | sketchbook_test "Sketch Guess's last page matches the web's boxes"; lab-minigames `sketch-done`; font_test covers `·` | |
| Best per mode and difficulty, and best streak, under the web's keys | SketchGuess bestKeyFor/BEST_STREAK_KEY | sketchguess.lua | done | | sketchguess_test "best keys match the web's localStorage names" | |
| Share: system share sheet, else the clipboard; "Copied!" / "Could not share" | `sketchguess/lib/share.ts` shareResult | minigames.gui_script share | done | S | sketchguess_test "sharing tries the system share sheet, then the clipboard…"; lab-minigames copied/shared/cancelled/failed; part8 `web`/`defold` `sketch-shared.png`, `sketch-share-failed.png` | HTML5 uses navigator.share or the clipboard; native keeps the clipboard fallback. |
| Sketch Guess reward: total earns `game sketch` | SketchGuess:323 | sketchguess.lua earn, reward.lua | done | | lab-minigames | Members only, no toast. Guests' rewards are dropped. |
| Guest finishing a game sees the join invite | earn() → maybeInvite | none | done | | lab-minigames "the guest is invited to join" | Comes free once games post `earn` to economy. |
| Analytics: sketch_start, sketch_finish, sketch_share, sketch_open | SketchGuess track, hall/room.ts | lua/visit.lua, sketchguess.lua, minigames.gui_script, hall.script | done | S | sketch_analytics_test "open, start, finish and share use the web's visit feature payload"; lab-minigames "POST /api/visit carries the game's features" | The web's track() reports these in POST /api/visit; /api/events accepts only display_view and piece_view. |
| Follow an artist by email (FollowForm, confirm/unsubscribe notices) | `audience/components/FollowForm.tsx`, FollowNotice | none | n/a-native | | Owner's call 2026-11-29 | Stays on the web: it lives only on the standalone artist page `/a/<slug>` and `/follow/*`; the game has no matching place (plaques and the viewer don't offer it on the web either). |

### Quest emit sites

Every web call to `reportQuestEvent` (`web/features/letters/events.ts`), and the Defold counterpart. Defold records quests in `bootstrap:/quests#quests` (`lua/quests.lua`), which any room posts `quest {kind, detail}` to.

| Web site (file:line) | Kind | Defold | Notes |
|---|---|---|---|
| `web/features/hall/components/PersonalRoom.tsx:286` | room-clean (a room already clean when the owner loads it) | done: room-lab "letter 0 is completed and letter 1 delivered" | Not even this load-time check exists, so a room cleaned on the web still doesn't complete letter 0 in Defold until the web has synced the slot. |
| `web/features/hall/components/PersonalRoom.tsx:1174` | room-clean (the last mess cleaned) | done: room-lab "All clean reports room-clean (PersonalRoom.tsx:1174)" | tidy mode built (rooms part 2) |
| `web/features/rooms/decorate/controller.ts:197` | place-decoration | done: `df/main/room/decor.lua:107` (apply, a new prop) | The only kind Defold emits. |
| `web/features/artwork/components/Walkthrough.tsx:147` | view-artwork (detail = piece id) | done: viewer.gui_script | The viewer (`df/main/gui/viewer.gui_script`) posts `piece_view` to `/api/events` but no quest. Outside the room, so it also needs a global letters service. |
| `web/features/hall/components/ClosetView.tsx:239` | change-outfit (Wear this) | done: atelier.script | Atelier closet. |
| `web/features/hall/components/MirrorView.tsx:177` | change-outfit (become a character) | done: atelier.script | Atelier mirror. |
| `web/features/sketchguess/components/SketchGuess.tsx:321` | finish-minigame | done: minigames.gui_script | Never reaches the letters. |
| `web/features/colorgame/components/ColorRecall.tsx:65` | finish-minigame | done: minigames.gui_script | Same. |
| `web/features/pondgame/components/FishingView.tsx:151` | finish-minigame (a fish revealed) | done: fishing.gui_script | No quest in `df/main/pond/`. |

Kinds no web code emits yet: `seasonal-items`, `calendar-claim`, `email-signup` (letters 5-7). Nothing emits them on either side.

## Part C: Pond

Paths: web `pg/` = `apps/web/src/features/pondgame/`, `pr/` = `features/pondroom/`, `rp/` = `features/rooms/pond/`, `api/` = `apps/web/src/app/api/pond/`. Defold `d/` = `apps/visitor-defold/`. Lab = `d/scripts/pond-lab.mjs` (check text quoted). Built from the web code at `gamma` 0dfd43a; read-only pass, not played side by side.

### Pond

### Pond: getting there, room, walking

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Hall forest door opens the pond | `rp/room.ts`, hall doors | `d/lua/hall.lua`, `d/main/rooms.script` | done | | lab "the hall's forest door opens the pond", "the pond room loads" | |
| Game desktop's Pond entry enters the pond | `features/minigames/registry.ts` | `d/main/gui/minigames.gui_script` L195 | done | | | no lab check for this route |
| Loading curtain ("Following the forest path to the water…", flower, title, 0.45 s fade) | `pr/PondLoading.tsx` | main/pond/hud.gui_script | partial | S | lab: scripts/pond-lab.mjs (P2b) "loading curtain is up", "curtain fades"; font_test covers `…` | Pond owner must replace `WATER...` in main/pond/hud.gui_script with the web's ellipsis and sentence case. |
| Room failed to open: "could not open. Back to the museum" | `pr/PondRoom.tsx` | main/pond/hud.gui_script | done | S | lab: scripts/pond-lab.mjs "the error page has its link back", "a tap on the error text away from the link stays", "a tap on the link goes back"; out/p2b/defold/room-error.png | Body type in the script colour; only the link navigates (parity-fix pond 1.10). |
| Painted scene, bridge, lily, sparkles, edge, grass below the crop | `rp/room.ts`, `rp/art.ts` | `d/main/pond/pond.script` build() | done | | | |
| Stepping-stone paths to each prop | `rp/stone-path-bake.ts` | pond.script build() | done | | | |
| Gate "Museum" sign swings | `rp/ambience.ts` signSwing | pond.script update() | done | | | |
| Three ripples with arcs and bobbing float | `rp/room.ts` POND_SPOTS | pond.script animate_ripples | done | | | |
| Ambience: grass tufts, petals, butterflies, fireflies/stars, fish shadows, light rays, vignette | `rp/ambience.ts` (createPondAmbience) | `lua/pondambience.lua`, `main/pond/pond.script` build_ambience, `main/pond/water.fp`, `tools/export-pond-ambience.mjs` | done | M | test/pondambience_test.lua, pond-lab | Same seed and draws as the web; textures baked by the web's own painters. Reduced motion holds it still and drops petals, motes, butterflies. Fronts lean by a turn about the root (web shears) |
| Marlow the otter shopkeeper animates at the bait shop | `rp/shopkeeper.ts` | none | missing | M | | baked otter model on the web |
| Tap ground to walk in depth; drag pans | `rp/walk.ts`, `rp/room.ts` | `d/lua/pondwalk.lua`, pond.script | done | | lab "walks along the bank", "a drag pulls the visitor along on the leash", "a flick up and right from the visitor hops that way"; `test/pondwalk_test.lua` | A drag pulls an idle visitor on the 4.8-unit leash and flick-hops walk the bank (parity-fix pond 1.5, 1.6). |
| Keys: arrows/WASD walk, Enter/E use nearest | `rp/room.ts` | pond.script on_input | done | | | |
| Jump/traversal speed in the pond | `rp/room.ts` (traversal.jumpSpeedMultiplier) | main/pond/pond.script, lua/pondwalk.lua | done | S | lab: scripts/pond-lab.mjs (P2b) "Space jumps", "the up arrow ... does not jump" | hall has `lua/traversal.lua` |
| Visitor is their own character and outfit | `rp/room.ts` via shared stage | main/pond/pond.script (main/figure.lua) | partial | M | lab: scripts/pond-lab.mjs (P2b) "stands in the pond as their own character" | Follows Session.outfit and the wallet every 0.25 s (owned_look) (parity-fix 1.8). The fishing view still draws a bunny sprite, not the rig (audit 3.1). |
| Nearby prop warms in lamplight | `rp/room.ts` L774 | pond.script update() | done | | | |
| Narrow screen keeps the walked-to prop in frame | `rp/room.ts` | pond.script update() framing | done | | | |
| Leave by the forest gate back to the hall | `rp/room.ts` leave() | pond.script leave() | done | | lab "walks back to the forest gate and leaves" | |
| Studio-placed extra doors drawn on the bank and walkable | `rp/room.ts` placedDoors, `doorsOf('pond')` | lua/pondwalk.lua, main/pond/pond.script | done | M | lab: scripts/pond-lab.mjs (P2b) "placed door stands on the bank", "through it", "into the atelier"; pondwalk_test | GET /api/bootstrap?pond=1 |
| Arrive through a placed door (`from`) | `pr/PondRoom.tsx` arrival | main/pond/pond.script | done | S | lab: scripts/pond-lab.mjs (P2b) "arrives beside its placed door" | with the row above |
| Presence: other visitors in the pond, names, bubbles | `rp/room.ts` presence | main/pond/pond.script, main/presence/presence.script (Here.place) | done | M | pond-lab-presence "sees the bot as a cat", "hears the bot" | |
| Fishing spots claimed through presence (first come); taken ripple disabled | `rp/room.ts` L438-763 | main/pond/pond.script, main/presence/presence.script (Here.want/blocked/owns) | done | M | pond-lab-presence held spot cannot be fished, claimed one can | |
| Spot lost while fishing: view says unavailable, next press closes | `pg/components/FishingView.tsx` spotUnavailable | main/pond/pond.script, main/pond/fishing.gui_script | done | S | lab: scripts/pond-lab.mjs (P2b) "a spot lost ... is let go", "the fishing view is told" | fishing side done; P2b must post `spot_lost` to gui#fishing when a spot claim is lost |
| Prop taps open their panel (noticeboard, bait shop, journal) | `rp/room.ts` onPanel | main/pond/pond.script | done | S | lab: scripts/pond-lab.mjs (P2b) | walking/approach done, no panel GUI |

### Pond: casting, bite, hook, reel

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Walking to a ripple opens the full-screen fishing view | `pr/PondRoom.tsx` | pond.script fish() | done | | lab "walking to the first ripple opens the fishing view" | |
| Fishing scene, rod, line, float, bucket, signs, hat | `pg/components/Water.tsx`, `Angler.tsx` | `d/main/pond/fishing.gui_script`, `d/lua/pondview.lua` | partial | | `test/pondview_test.lua` (390x844 boxes) | Audit 3.1/3.2: the angler is a bunny sprite and most water life is missing; ripples, the aim marker and the radial reveal dim are in (parity-fix pond). |
| Charge meter sweep, gold sweet zone, Perfect cast pop | `pg/lib/machine.ts`, CastMeter | `d/lua/pondgame.lua`, fishing.gui_script | done | | lab "a tap starts the cast meter", "the second tap casts"; `test/pondgame_test.lua` | constants identical |
| Tap-cast on touch / hold-release on mouse | FishingView press/releasePress | fishing.gui_script press/release_press | done | | | |
| Overcharge lands short | machine.ts landingForPower | pondgame.lua landing_for_power | done | | pondgame_test | |
| Nibbles, spooked if tapped on a nibble | machine.ts | pondgame.lua tick/tap | done | | pondgame_test | |
| Bite "!" and 1.25 s hook window; perfect hook 0.25 s | machine.ts | pondgame.lua, layout_tackle | done | | lab "a fish bites", "tapping the bite hooks it" | |
| Fish shadow under the float while waiting (tiny/small/big/huge) | `pg/components/Water.tsx` shadow | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pair out/p2a/{web,defold}/reel-waiting.png | |
| Splash on landing | Water.tsx | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | code + test/pondview_test.lua layout (no shot) | |
| Reel: tension, progress, runs, puffs, late tell | machine.ts stepReel | pondgame.lua step_reel | done | | pondgame_test | |
| Reel meter status line copy | `pg/components/ReelMeter.tsx` | pondview.lua reel_status | done | | pondview_test | |
| Reel bar icons (fish / chest markers on the bar) | ReelMeter.tsx | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pair out/p2a/{web,defold}/reel-hooktip.png | HANDOFF lists it |
| Treasure on the line: gold band, hold 1.5 s grabs chest | machine.ts | pondgame.lua | done | | pondgame_test | |
| Chest animation in the water | Water.tsx `chest` | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | code + test/pondview_test.lua layout (no shot) | |
| Lost toasts (spooked/missed/snap/escaped) | FishingView LOST | pondview.lua LOST | done | | | |
| Lost with treasure / live bait: "The chest sank with it", "Your live bait is gone" | FishingView L533-538 | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | code + test/pondview_test.lua | |
| Easy reel default on touch | FishingView initialEasyReel | fishing.gui_script `self.easy = self.touch` | done | | | |
| Settings gear with an Easy reel toggle (saved) | `pg/components/Hud.tsx` | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pond-lab-fishing "the settings row turns easy reel off"; pair out/p2a/{web,defold}/member-settings.png | |
| First-time hook tip "Keep holding to stay in the green zone!" once per device | FishingView L659, `pg/lib/copy.ts` HOOK_TUTORIAL_KEY | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pair out/p2a/{web,defold}/reel-hooktip.png | |
| Action button words and colour per phase | FishingView action/hint | pondview.lua words/action_colour | done | | pondview_test | |
| Close button back to the bank; room refreshes state | Hud.tsx, PondRoom closeFishing | fishing.gui_script close(), pond.script | done | | lab "the close button leaves the view", "the room takes the walk back" | |
| Escape closes picker/settings/view | FishingView keydown | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | code: fishing.gui_script on_input BACK (found card, settings, picker, reveal, view); no lab check | no picker/settings to close yet |
| Pond sound effects (cast, splash, nibble, bite, hook, reelTick, plink/chime2/chime3/fanfare by tier, snap, treasure, streak, coin) | `pg/lib/sfx.ts` | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | M | 15 pond-* effects (tools/export-audio.mjs from sfx.ts), catch sound by tier; code only | no tier-scaled catch sound |

### Pond: catches, rarity, reveal, guest vs member

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Member cast: POST /api/pond/cast, armed from ticket | `pg/lib/api.ts`, `api/cast` | fishing.gui_script release_charge | done | | lab "cast and reel reached the pond" | sends only `{bait}`; no wager/chain |
| Member reel report after 1.9 s, landed retried | `pg/lib/reel-report.ts` | pondview.lua report_delay/landed_retry_delay | done | | lab "the server kept one catch"; pondview_test | |
| Cast errors copy (no_bait, insufficient, wager_cap, no_chain…) | FishingView | pondview.lua CAST_ERRORS | done | | | |
| Guest rolls locally, never saved | `pg/lib/guest.ts` rollGuest | `d/lua/pondtables.lua` roll_guest | done | | lab "guest: the catch is revealed"; pondtables_test | |
| Guest NEW!/personal best tracked for the visit | FishingView guest*SeenRef | fishing.gui_script guest_species/best | done | | | |
| `?pondDebug=` tokens for guest rolls | guest.ts debugTokens | pondtables.lua accepts `debug`, never passed | partial | S | | dev only |
| Reveal card: tier pill, rays, art, name, size, trophy crown | `pg/components/RevealCard.tsx` | fishing.gui_script layout_card | done | | lab "the catch is revealed" | |
| Badges NEW!, Personal best!, Trophy size | RevealCard | pondview.lua badges | done | | pondview_test | |
| Pearl count-up and "How it adds up" breakdown | RevealCard | layout_card | done | | | |
| Treasure line on the card | RevealCard | layout_card | done | | | |
| Guest note "Guest catch — pearls and trophies are kept for members." | RevealCard | layout_card | partial | S | font_test covers `—` | Pond owner must stop `lua/pondpanels.lua` ascii() folding the em dash to `-`. |
| Trophy collected line | RevealCard L328 | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pair out/p2a/{web,defold}/reel-reveal.png | |
| Tap to keep, coin sound, kept count on the score sign | FishingView dismissReveal | dismiss_reveal | done | | lab "a tap keeps the catch" | |
| Kept fish pile up in the bucket (last N, bucket hops) | Water.tsx kept/BUCKET | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pair out/p2a/{web,defold}/reel-bucket.png | |
| Fishing HUD pearl chip (members) / "Sign in" chip (guests) | Hud.tsx | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pair out/p2a/{web,defold}/member-idle.png, pair out/p2a/{web,defold}/guest-idle.png | |
| Hot-streak chip, fresh/lost animations, streak sfx | Hud.tsx, `pg/lib/risk.ts` streakChip | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | parity-fix pond 4.1: out/parity-fix/pond/fish/reel-reveal.png shows the chip after a lost streak | The lost fade no longer leaves the icon and label invisible. |
| Lucky charm casts chip | Hud.tsx `lucky` | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pair out/p2a/{web,defold}/member-idle.png | |
| Today's special: "SpecialFound" card after the catch (+pearls) | `pr/keepsakes/SpecialFound.tsx`, `api/special` | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pond-lab-fishing "today's special card follows", pond-lab-fishing "Hooray! closes it"; pair out/p2a/{web,defold}/reel-special.png | |
| Keepsake found card (camera / Ipod from a treasure) | `pr/keepsakes/KeepsakeFound.tsx` | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pond-lab-fishing "Lovely! closes the keepsake card"; pair out/p2a/{web,defold}/reel-keepsake.png | |

### Pond: bait, wagers, live-bait chains, net, scoop

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Bait tray: choose worm/shrimp/berry/cupcake with counts | `pg/components/BaitTray.tsx` | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | M | pair out/p2a/{web,defold}/member-pouch.png | GET state `?bait=` already in pondnet.lua |
| Buy a bait pack from the tray (POST /api/pond/bait) | BaitTray onBuy | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pond-lab-fishing "POST /api/pond/bait sent the berry"; pair out/p2a/{web,defold}/buy-bought.png | |
| Guests see "Worm · Always free" only | BaitTray | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pair out/p2a/{web,defold}/guest-idle.png (web shows guests only Cast; game matches) | no visible label |
| Call your shot: wager picker (tier, stake 5-100 step 5, daily cap 200, odds/payout) | `pg/components/WagerPicker.tsx`, `pg/lib/risk.ts` | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | M | pond-lab-fishing "locking in calls common for 20", pond-lab-fishing "legendary is called for 20"; pair out/p2a/{web,defold}/member-wager.png | |
| Wager chip in HUD; win burst / miss line on reveal | Hud.tsx, RevealCard | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pond-lab-fishing "the cast carries the wager and the chain"; pair out/p2a/{web,defold}/member-locked.png, pair out/p2a/{web,defold}/reel-reveal.png | |
| Use as live bait (POST /api/pond/bait-chain), chain offer line | RevealCard, risk.ts chainOffer | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | M | pond-lab-fishing "use as live bait chains it", pond-lab-fishing "POST /api/pond/bait-chain sent the catch"; pair out/p2a/{web,defold}/chain-reveal.png | |
| Chain chip, chain bonus burst | Hud.tsx, RevealCard | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pair out/p2a/{web,defold}/chain-chained.png | |
| Rod/Net tool toggle (net owners) | FishingView toolToggle | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | S | pond-lab-fishing "the net tool comes out"; pair out/p2a/{web,defold}/member-net.png | |
| Net mode: shadows swim, scoop hit test, 2.5 s cooldown, POST /api/pond/scoop | `pg/lib/net.ts`, Water.tsx | main/pond/fishing.gui_script, lua/pondview.lua, lua/pondrisk.lua | done | M | pond-lab-fishing "the scoop reached POST /api/pond/scoop" (lua/pondrisk.lua, test/pondrisk_test.lua) | |

### Pond: panels (noticeboard, journal, fishmonger)

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Panel chrome: title, subtitle, close, scrim, "← Keep exploring", open/close sfx | `pr/PondPanels.tsx` | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | M | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | |
| Guest footer "Sign in to save catches" opens account | PondPanels signIn | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | S | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | account card exists in `main/account` |
| Pond rules card (4 steps, today's special, buttons: journal, start fishing, noticeboard) | `pr/panels/PondRules.tsx` | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | S | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | |
| "Start fishing" walks to the nearest free ripple | PondPanels startFishing | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | S | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | |
| Noticeboard tabs: Today's bounties / Pond records | PondPanels BOARD_TABS | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | S | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | |
| Bounties list, progress, claim (POST bounties/claim), claimed today, errors | `pr/panels/BountyPanel.tsx`, `api/bounties` | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | M | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | |
| Bounty-ready dot on the noticeboard prop | `pr/PondHud.tsx`, room.ts setBountyReady | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | S | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | |
| Leaderboard: biggest / haul / rarest × week / all time, medals, "You are #N", pass line | `pr/panels/LeaderboardPanel.tsx`, `api/leaderboard` | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | M | pondpanels_test "the board..." (You block on the fixed layer, rows clipped above it); out/p2b/defold/member-leaderboard.png | Only the rows scroll; You, the two above and the pass line stay pinned (parity-fix pond 5.1). |
| Fish journal (Fishdex): 4 families × 5 grades grid, caught/unseen, ★ Today special | `pr/panels/FishdexPanel.tsx`, `FishJournal.tsx`, `pr/lib/journal.ts` | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | M | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | GET /api/pond/dex unused |
| Journal guest state "Sign in" | FishdexPanel | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | S | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | |
| Fishmonger welcome (Marlow line) and Shop tab: worm free, net (100), bait packs, owned/afford states | `pr/panels/FishmongerPanel.tsx` | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | M | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | POST /api/pond/net, /bait |
| Pearl exchange tab: 10 pearls → 1 stamp, 20 a day, stepper, allowance used | FishmongerPanel, `api/exchange` | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | M | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | must refresh wallet (`bootstrap:/economy`) |
| Fishing odds tab: tier odds for bait, variant odds, full moon, "next cast guaranteed a legendary" | FishmongerPanel L345-461 | lua/pondpanels.lua, main/pond/panels.gui_script, main/pond/ops.lua | done | S | lab: scripts/pond-lab.mjs (P2b) panels; pairs out/p2b/{web,defold}/ (member-*, guest-*) | |

### Pond: room HUD, ticker, music

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Pearl purse on the bank (members) | `pr/PondHud.tsx` | main/pond/hud.gui_script | done | S | lab: scripts/pond-lab.mjs (P2b); pair room-hud | |
| HUD hidden while fishing | PondRoom | fishing.gui_script posts HUD `cover` | done | | | |
| Big-catch ticker: poll feed 15 s, legendary/prismatic toasts 4 s, recent legendary on arrival | `pr/PondTicker.tsx`, `api/feed` | main/pond/hud.gui_script | done | S | lab: scripts/pond-lab.mjs (P2b) "toasted on arrival" | Web shot caught no toast |
| Pond music track | `features/audio` track "pond" | main/pond/pond.script, main/audio/audio.script | done | S | pond-lab "the pond track plays as page audio" | assets/audio/music/pond.ogg is fetched when the room loads; the track is page audio on html5, not in the archive. |

### Pond: camera, album, gadgets

| Feature / rule | Web source | Defold source | Status | Size | Evidence | Notes |
|---|---|---|---|---|---|---|
| Gadget button for members with keepsakes, menu | `pr/keepsakes/Gadgets.tsx` | `d/main/pond/camera.gui_script` | done | | lab "a member with the camera gets the gadget button", "the menu opens the viewfinder" | |
| Gadgets available in every room, not just the pond | `app/museum/layout.tsx` mounts Gadgets | pond only | partial | M | | camera GUI lives in `main/pond/` |
| Viewfinder, shutter, polaroid preview | `pr/keepsakes/PondCamera.tsx` | camera.gui_script | done | | lab "the shutter takes a JPEG of the room" | HTML5 only |
| Keep in album with Idempotency-Key, retry once | PondCamera | camera.gui_script keep(), `d/lua/pondphoto.lua` | done | | lab "keeping it saves once…"; `test/pondphoto_test.lua` | |
| Camera errors (album_full, rate_limited, signed_out, focus failed) | PondCamera | pondphoto.lua ERRORS | done | | | |
| Album lists photos | `pr/keepsakes/AlbumPanel.tsx` | camera.gui_script open_album | done | | lab "the album lists the photo" | |
| Delete a photo with confirm (DELETE /api/pond/photos/[id]) | AlbumPanel remove/confirming | main/pond/camera.gui_script, lua/pondphoto.lua | done | S | lab: scripts/pond-lab.mjs (P2b) "Keep leaves the photo", "Delete takes the photo out" | |
| Camera on native builds | PondCamera | "The camera works in the web player for now." | partial | M | | not impossible natively (render target + JPEG encode); not n/a-native |
| Ipod / MP3 player gadget: plays pond-song.mp3 (loop), pause, progress, holds music, "Song coming soon" | `pr/keepsakes/PondMusic.tsx` | main/pond/camera.gui_script, main/audio/audio.script | partial | M | pond-lab "the page plays the song", "the pond track is held while it plays", "the pond track comes back" | pond-song.ogg loops as page audio and holds the room track; the progress bar and seeking are not ported. |

### pondtables check

`d/lua/pondtables.lua` vs `pg/lib/tables.ts` (+ `rollGuest`/`guestTreasure` from `pg/lib/guest.ts`): **matches**. Compared every table and function, not just a sample:
- SPECIES: all four rows identical (weight 45/33/16/6, pearls 2/4/8/40, median 22/18/26/35, min 14/10/15/22, max 40/34/45/60, fight 0-3, names, art).
- VARIANTS: odds 1, 1/4, 1/10, 1/25 (full moon 2/25), 1/60; multipliers 1/1.5/2/3/5; labels identical. RARE_ROLL_ORDER identical. Lucky ×2 scale, new-grade ×2 helper, 4-Basic dry spell and the half-weight repeat family identical (guests track them for the visit).
- BAIT: packs 0/5/5/3, costs 0/20/20/40, boosts crab×3, puffer×3, blobfish×4. POND_NET_COST 100, SIGMA 0.18, TROPHY_Z 2.326.
- streakMultiplier thresholds, catchPearls (size², max(1, round)), SHADOWS bands, nibbles 0-3, treasure 20%, loot 80/15/5 with 10-40 pearls, labels: identical.
- rollGuest: same call order of random() (so seeded tests line up), same debug-token precedence, trophy override 1.7× median, streak+1.
- Not mismatches, just notes: Lua `round` is floor(x+0.5), the same as JS Math.round for these positive values. The machine.ts constants in `lua/pondgame.lua` match too. `pondtables.BAIT[*].glyph` is an emoji with no glyph in the UI/body fonts, so it can't be shown as is when the bait tray gets built.
- Verdict: keep as is. The full review that HANDOFF section 6 asks for is satisfied by this comparison. The server's own tables (packages/core) were not checked.

### Suggested split

Split by file ownership, so each file has one writer:

**Stream P2a: the fishing view.** Owns `main/pond/fishing.gui(_script)`, `lua/pondgame.lua`, `lua/pondview.lua`, `lua/pondtables.lua`, a new `lua/pondrisk.lua` (port of `pg/lib/risk.ts` + `net.ts`), `assets/pond/pond_fish.atlas`, and the pond sfx sounds under `main/audio`. Rows: bait tray + inline buy, wager picker/chips/reveal results, live-bait chains, rod/net toggle + scoop, streak/lucky/pearl/sign-in HUD chips, settings + easy-reel toggle, hook tip, fish shadow, splash, chest, reel-bar icons, bucket pile, trophy-collected line, lost-with-treasure copy, Special/Keepsake found cards, pond sfx, spot-unavailable handling (it reacts to a `spot_lost` message that P2b sends).

**Stream P2b: the room, panels and gadgets.** Owns `main/pond/pond.script`, new `main/pond/panels.gui(_script)` + `lua/pondpanels.lua`, a new ticker/purse GUI, `main/pond/camera.gui_script`, `lua/pondphoto.lua`, `main/pond/pondnet.lua`, `lua/pondwalk.lua`, and `assets/pond/pond_props.atlas`. Rows: loading curtain, error state, ambience, shopkeeper, character rig/outfit, jump, studio doors + arrival, presence + spot claims, all panels (rules, noticeboard bounties/leaderboard + ready dot, journal/dex, fishmonger shop/exchange/odds), pearl purse, ticker, music track, photo delete, Ipod gadget. Moving gadgets to every room touches other rooms' scripts, so leave it to the end of P2b or a P1 slot.

Interface between the two (agree on it before starting): P2b → fishing `open {spot}` (exists) and `spot_lost`. Fishing → room `fishing_closed` (exists). Both only *call* `PondNet.request/refresh/set_state`; P2b owns any edits to pondnet.lua. Each stream extends `scripts/pond-lab.mjs` in its own section, or the lab moves into two files so they never edit the same one.
