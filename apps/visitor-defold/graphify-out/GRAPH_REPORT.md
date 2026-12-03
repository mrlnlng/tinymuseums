# Graph Report - visitor-defold  (2026-12-02)

## Corpus Check
- 403 files · ~524,049 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 240 file(s) not represented in the graph (top: .sound 41, .atlas 34, .mask 30)

## Summary
- 3732 nodes · 6381 edges · 262 communities (168 shown, 94 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 101 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `71667ad7`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- pondpanels.lua
- lib-a3.mjs
- decor.lua
- npc_wander.lua
- tmsecure_android.cpp
- room-lab.mjs
- pondtables.lua
- npc_schedule.lua
- rig.lua
- net.lua
- ref_node_fs
- screen.lua
- parity.mjs
- lab-atelier-2.mjs
- lab-room-pool.mjs
- ref_node_path
- lab-viewer.mjs
- lab-viewer-2.mjs
- hallPage
- export-pond.mjs
- guestboard.lua
- export-characters.mjs
- lab-screen.mjs
- lab-views.mjs
- decorate.lua
- economy.lua
- colorgame.lua
- sketchguess.lua
- room.lua
- pondview.lua
- pondwalk.lua
- export-presence.mjs
- lab-chrome.mjs
- pond-lab.mjs
- hall.lua
- lab-hall.mjs
- export-fixture.mjs
- lab-presence.mjs
- pondgame.lua
- presence_wire.lua
- chat.lua
- lab-room-2.mjs
- pond-lab-fishing.mjs
- smoke-html5.mjs
- atelier.lua
- hall.mjs
- lab-probes.mjs
- export-atelier.mjs
- route.lua
- export-hall-fx.mjs
- lab-atelier.mjs
- lab-sheets.mjs
- letters.lua
- traversal.lua
- run.mjs
- landing.lua
- ref_sharp
- lab-admin.mjs
- lab-blur.mjs
- lab-economy.mjs
- lab-room-3.mjs
- floor.lua
- hall_fx.lua
- export-pond-ambience.mjs
- lab-cursor-ui.mjs
- lab-minigames.mjs
- art-cases.mjs
- lab-dim.mjs
- presence.lua
- SecureStore.java
- account_flow.lua
- art.lua
- hall_carried.lua
- arranger-lab.mjs
- Installed apps (added in Phase 3, plan 4.2)
- cursor.lua
- lab-hall-world.mjs
- compare.mjs
- outfit-parity.mjs
- audio.lua
- owned.lua
- text_input.lua
- lab-pond-3.mjs
- decor_ui.lua
- keeps.lua
- outfit.lua
- pondphoto.lua
- lab-wheel.mjs
- compare2.mjs
- config.lua
- M.placeNew
- visit.lua
- lab-route.mjs
- export-sockets.mjs
- wardrobe.lua
- export-room.mjs
- ref_node_http
- bench.mjs
- arranger.lua
- guide_talk.lua
- hall_minimap.lua
- viewer.lua
- Part B: Rooms, letters, economy, guest board, account, help, bugs, mini-games
- export-firstvisit.mjs
- ok
- presence_peers.lua
- M:update
- main
- Legacy visitor baseline (Next.js + three.js hall), mobile portrait, 20x CPU throttle
- M.parse_slot
- pondambience.lua
- quests.lua
- ops.lua
- Defold migration: progress and evidence
- Part A: Hall, viewer, characters, atelier, presence, NPCs, audio, settings, accessibility, onboarding, errors
- lab-hold.mjs
- pond-room-web-shots.mjs
- presence_card.lua
- npc_wander_test.lua
- bug_report.lua
- presence_chat.lua
- wheel.lua
- Part C: Pond
- lab-cursor.mjs
- export-garland.mjs
- export-sheets.mjs
- pond-web-shots.mjs
- analyze2.py
- hall_sitting.lua
- hall_taps_test.lua
- sheet.lua
- visitor-defold
- lab-governor.mjs
- lab-pond-2.mjs
- export-pondtables.mjs
- Defold HTML5 prototype vs legacy Next.js visitor
- Handoff: the Defold migration, from first slices to 1:1 parity
- help_guide.lua
- sketchbook.lua
- verify-lib.mjs
- lab-boot-requests.mjs
- font_test.lua
- export-minigames.mjs
- export-pond-angler.mjs
- export-ui.mjs
- Sources
- Why swiping and walking were slow in the Defold HTML5 build
- Server contract inventory, v1
- at
- npc-golden.mjs
- announce.lua
- first_visit.lua
- motion.lua
- outfit_store.lua
- fixture-hall.mjs
- eq
- latency.mjs
- trace.mjs
- hud_settings.lua
- quality.lua
- signs.lua
- export-viewer-gui.mjs
- traversal_test.lua
- letters_test.lua
- fetch-bob.sh
- M.ridersAfter
- socket.lua
- lab-perch.mjs
- rig_depth.mjs
- analysis2.md
- 4. The plan
- M.merge_slot
- M.paw
- encode_array
- Replay harness contract (fixed by the orchestrator; do not change without asking)
- Hall light, air and props
- bottom_box
- build.sh
- outfit_test.lua
- exportPanels
- Sniglet-Emoji-SOURCES.md
- npcs/SOURCES.md
- ease_out
- idle
- M.landed_retry_delay
- test.sh

## God Nodes (most connected - your core abstractions)
1. `hallPage()` - 43 edges
2. `bootstrap()` - 38 edges
3. `pieceFile()` - 27 edges
4. `sleep()` - 25 edges
5. `defoldChecks()` - 24 edges
6. `run()` - 22 edges
7. `guestNotes()` - 18 edges
8. `M.on_message()` - 17 edges
9. `M.update()` - 17 edges
10. `M.on_input()` - 17 edges

## Surprising Connections (you probably didn't know these)
- `Parity 2, stream S7 (2026-12-02)` --references--> `live()`  [INFERRED]
  MIGRATION.md → lua/art.lua
- `P2 wave 3 (2026-11-29)` --references--> `track()`  [INFERRED]
  MIGRATION.md → main/pond/ops.lua
- `The mini-games from the game (mini-games stream)` --references--> `image()`  [INFERRED]
  contracts/INVENTORY.md → main/pond/ops.lua
- `Personal rooms` --references--> `width()`  [INFERRED]
  PARITY.md → main/presence/chat.lua
- `Letters (added in Phase 3, plan 4.4)` --references--> `seen()`  [INFERRED]
  contracts/INVENTORY.md → scripts/lab-atelier.mjs

## Import Cycles
- None detected.

## Communities (262 total, 94 thin omitted)

### Community 0 - "pondpanels.lua"
Cohesion: 0.06
Nodes (58): button(), chars(), chrome(), code(), cross(), days_from_civil(), frame(), hex() (+50 more)

### Community 1 - "lib-a3.mjs"
Cohesion: 0.08
Nodes (64): ALL, area, CLOSET, closetOn(), MIRROR, open_(), outfitSteps, steps (+56 more)

### Community 2 - "decor.lua"
Cohesion: 0.09
Nodes (63): M.frustum_height(), M.view_width(), M.world_point(), apply(), box_of(), carried_to(), carry_end(), carry_move() (+55 more)

### Community 3 - "npc_wander.lua"
Cohesion: 0.07
Nodes (44): departed_recently(), fade_in(), fade_out(), M.cel(), M:update(), pick_wanderer(), spawn(), spawn_at_door() (+36 more)

### Community 4 - "tmsecure_android.cpp"
Cohesion: 0.06
Nodes (21): Clear(), Env, env, Get(), Random(), Remove(), Set(), Store() (+13 more)

### Community 5 - "room-lab.mjs"
Cohesion: 0.05
Nodes (44): again, all, app, back, backOnline, cards(), chip(), chipX() (+36 more)

### Community 6 - "pondtables.lua"
Cohesion: 0.07
Nodes (30): M.clamp_stake(), M.format_multiplier(), M.net_shadow_hits(), M.net_shadow_point(), M.scoop_hit(), M.step_stake(), M.streak_chip(), M.wager_limits() (+22 more)

### Community 7 - "npc_schedule.lua"
Cohesion: 0.10
Nodes (42): add_dwell_emotes(), add_emote(), add_gap(), add_stand(), add_walk(), along(), build_stay_plan(), can_return() (+34 more)

### Community 8 - "rig.lua"
Cohesion: 0.06
Nodes (24): approach(), M.canvas_x(), M.canvas_y(), M.clip(), M.place(), M.pose(), M.step(), M.walk_weight() (+16 more)

### Community 9 - "net.lua"
Cohesion: 0.06
Nodes (26): M:answer(), M:request(), M.rule(), M:send(), M:update(), retryable(), decode(), encode() (+18 more)

### Community 10 - "ref_node_fs"
Cohesion: 0.05
Nodes (27): d, M, v, app, boxes, fixture, walks, ms() (+19 more)

### Community 11 - "screen.lua"
Cohesion: 0.08
Nodes (34): M.active(), M.off(), M.on(), M.radius(), publish(), radius_for(), remove(), top_owner() (+26 more)

### Community 12 - "parity.mjs"
Cohesion: 0.05
Nodes (37): app, at(), code, firstPage, flatLayout(), hallDoors, hallDoorsJson, halls (+29 more)

### Community 13 - "lab-atelier-2.mjs"
Cohesion: 0.12
Nodes (43): allLines(), app, atelierHits, check(), chromePixels(), closetOpen(), controlRects(), curtainOpaque() (+35 more)

### Community 14 - "lab-room-pool.mjs"
Cohesion: 0.09
Nodes (43): all, allPageErrors, app, cards(), check(), chip(), chipX(), doneRect() (+35 more)

### Community 15 - "ref_node_path"
Cohesion: 0.06
Nodes (28): app, boxes, PARTS, SCENES, app, boxes, items, app (+20 more)

### Community 16 - "lab-viewer.mjs"
Cohesion: 0.05
Nodes (31): app, bare, cameraX(), clickBefore, closeHit, errors, fh, frames() (+23 more)

### Community 17 - "lab-viewer-2.mjs"
Cohesion: 0.13
Nodes (35): f1(), main, ms(), onMain(), pct(), raw, scopes(), swipe (+27 more)

### Community 18 - "hallPage"
Cohesion: 0.11
Nodes (32): server, server, artistPieces(), bootstrap(), guestNotes(), hallPage(), pieceFile(), server (+24 more)

### Community 19 - "export-pond.mjs"
Cohesion: 0.05
Nodes (28): app, arc(), artLines, catches, dimPixels, EMOJI, exportedSizes, fh (+20 more)

### Community 20 - "guestboard.lua"
Cohesion: 0.08
Nodes (23): encode(), M.can_publish(), M.cut(), M.ellipsis(), M.flatten(), M.layout(), M.length(), M.message_length() (+15 more)

### Community 21 - "export-characters.mjs"
Cohesion: 0.09
Nodes (32): addBlinkJoints(), addIdleClip(), addUnderTopParts(), addWalkClips(), app, apply(), ATLAS_PATH, BLINK (+24 more)

### Community 22 - "lab-screen.mjs"
Cohesion: 0.10
Nodes (26): World units, app, centre(), check(), clear(), control(), edges(), ensureClosed() (+18 more)

### Community 23 - "lab-views.mjs"
Cohesion: 0.10
Nodes (33): APP, BOARD, burst(), camera(), check(), COMPUTER, failed, GLYPH (+25 more)

### Community 24 - "decorate.lua"
Cohesion: 0.08
Nodes (18): area_of(), contains(), M.buildSecondsFor(), M.categoryOf(), M.cleanupFor(), M.cozyLevel(), M.cozyWorth(), M.finishOf() (+10 more)

### Community 25 - "economy.lua"
Cohesion: 0.11
Nodes (29): base36(), is_list_of_strings(), is_wallet(), M.allowed_character(), M.build_claim(), M:buy(), M.carry_add(), M.carry_prune() (+21 more)

### Community 26 - "colorgame.lua"
Cohesion: 0.14
Nodes (26): between(), byte(), cbrt(), direction(), distractor(), fallback(), Game:next_round(), Game:start() (+18 more)

### Community 27 - "sketchguess.lua"
Cohesion: 0.11
Nodes (21): Game:earned(), Game:failed(), Game:load(), Game:loaded(), Game:mood(), Game:next(), Game:play_again(), Game:retry() (+13 more)

### Community 28 - "room.lua"
Cohesion: 0.10
Nodes (17): clamp(), floor_depth(), M.backdrop(), M.base_y(), M.bezier(), M.darkness(), M.depth(), M.finish_in() (+9 more)

### Community 30 - "pondwalk.lua"
Cohesion: 0.12
Nodes (19): M.approach_via(), M.depth_at_lift(), M.depth_of(), M.extent(), M.lift_at(), M.path_x(), M.pick(), M.placement() (+11 more)

### Community 31 - "export-presence.mjs"
Cohesion: 0.07
Nodes (27): 10.1 Trace and fix (`bench/defold/TRACE.md`), 10.2 First gallery bay with local paintings, 10.3 Fair rerun (`2c44438`; `bench/defold/analysis2.md`, raw in `bench/defold/results-2/`), 10.4 Later work (another session; see `MIGRATION.md`, uncommitted at the time of writing), 10.5 Recommended next steps, 10. Status and open items, 1. What was built (`apps/visitor-defold/`), 2. Toolchain and versions (+19 more)

### Community 32 - "lab-chrome.mjs"
Cohesion: 0.16
Nodes (29): app, boot(), bugReport(), canvasBox(), check(), controls(), count(), deferral() (+21 more)

### Community 33 - "pond-lab.mjs"
Cohesion: 0.10
Nodes (28): app, camera(), check(), errors, everLines, fh, fishRun(), fixPond() (+20 more)

### Community 34 - "hall.lua"
Cohesion: 0.10
Nodes (18): label(), M:add_page(), M:build(), M:choose_coin(), M:coin_items(), M:complete(), M:known(), M.new() (+10 more)

### Community 35 - "lab-hall.mjs"
Cohesion: 0.09
Nodes (25): app, c, doors, errors, events, fh, frames(), g (+17 more)

### Community 36 - "export-fixture.mjs"
Cohesion: 0.07
Nodes (23): app, BAY, CUTS, EXTRA, HALF, ids, immutable, manifest (+15 more)

### Community 37 - "lab-presence.mjs"
Cohesion: 0.09
Nodes (19): app, failures, randomPid(), repo, ROOM_PORT, ROOMS, server, ticketFor() (+11 more)

### Community 38 - "pondgame.lua"
Cohesion: 0.16
Nodes (24): bite_gap(), clamp(), lost(), M.arm(), M.charge_power(), M.is_perfect_power(), M.landing_for_power(), M.new() (+16 more)

### Community 39 - "presence_wire.lua"
Cohesion: 0.14
Nodes (24): clothing(), contact(), finite(), flag(), is_item(), is_name(), is_pid(), is_seq() (+16 more)

### Community 40 - "chat.lua"
Cohesion: 0.17
Nodes (24): act_control(), art(), control_at(), focus_field(), hide_field(), hide_from(), inside(), layout_panel() (+16 more)

### Community 41 - "lab-room-2.mjs"
Cohesion: 0.13
Nodes (25): app, cards(), check(), decorate(), down(), drag(), editor(), hitBox() (+17 more)

### Community 42 - "pond-lab-fishing.mjs"
Cohesion: 0.12
Nodes (25): app, calls, castAndHook(), castBody, CATCH, check(), errors, frames() (+17 more)

### Community 43 - "smoke-html5.mjs"
Cohesion: 0.10
Nodes (25): absent, app, artDelay, boots, cameraX(), check(), failed, fh (+17 more)

### Community 44 - "atelier.lua"
Cohesion: 0.12
Nodes (14): arc_table(), clamp(), ease(), M.closet(), M.collection(), M.entrance(), M.glints(), M.mirror() (+6 more)

### Community 45 - "hall.mjs"
Cohesion: 0.17
Nodes (22): area, steps, ALL, area, DESK, HELP_CAT, steps, apiList() (+14 more)

### Community 46 - "lab-probes.mjs"
Cohesion: 0.08
Nodes (20): app, BOARD, cameraX(), COMPUTER, computerProbe, errors, fh, lines (+12 more)

### Community 47 - "export-atelier.mjs"
Cohesion: 0.09
Nodes (17): app, CONTROLS, loading, loadingNames, names, out, PIECES, PILL_W (+9 more)

### Community 48 - "route.lua"
Cohesion: 0.18
Nodes (19): decode(), door_of(), encode(), here(), legacy_room(), M.entered(), M.initial(), M.parse() (+11 more)

### Community 49 - "export-hall-fx.mjs"
Cohesion: 0.09
Nodes (20): app, ids, immutable, manifest, out, pieceRows, raw(), repo (+12 more)

### Community 50 - "lab-atelier.mjs"
Cohesion: 0.18
Nodes (22): app, at, booth(), buys, cameraX(), check(), claims, enter() (+14 more)

### Community 51 - "lab-sheets.mjs"
Cohesion: 0.10
Nodes (22): app, bug, c, card(), downloads, errors, frames(), hm (+14 more)

### Community 52 - "letters.lua"
Cohesion: 0.21
Nodes (20): append(), condition_count(), condition_met(), contains(), copy_map(), is_complete(), M.current_letter(), M.empty_progress() (+12 more)

### Community 53 - "traversal.lua"
Cohesion: 0.12
Nodes (13): clamp(), M:clear_jump_chain(), M:hold(), M:is_steered(), M:jump_pose(), M:key_input(), M:move_camera(), M:play_intro() (+5 more)

### Community 54 - "run.mjs"
Cohesion: 0.12
Nodes (22): args, errs, esc(), HERE, idKey(), JOBS, makeEv(), makeShared() (+14 more)

### Community 55 - "landing.lua"
Cohesion: 0.11
Nodes (8): M.bezier(), M.note_alpha(), M.open_at(), ease_out(), M.dark_at(), M.rise_at(), M.walk_at(), M.walk_seconds()

### Community 56 - "ref_sharp"
Cohesion: 0.09
Nodes (14): app, DIP, app, dir, doors, out, pages, published (+6 more)

### Community 57 - "lab-admin.mjs"
Cohesion: 0.21
Nodes (21): adminOf(), api(), app, centre(), check(), hooks, IDS, lastSince() (+13 more)

### Community 58 - "lab-blur.mjs"
Cohesion: 0.12
Nodes (17): app, at(), frameDiff(), frameStats(), frameTimes(), HALL, linesFor(), neighbourMad() (+9 more)

### Community 59 - "lab-economy.mjs"
Cohesion: 0.13
Nodes (19): app, claims, fh, frames(), goTo(), has(), hook(), NOTES (+11 more)

### Community 60 - "lab-room-3.mjs"
Cohesion: 0.11
Nodes (15): app, down(), frames(), hook(), json(), pieceDirs, placements, press() (+7 more)

### Community 61 - "floor.lua"
Cohesion: 0.24
Nodes (21): clone(), closest_on_segment(), cross(), cross_vec(), dist_sq(), dot(), edges_of(), hit_param() (+13 more)

### Community 62 - "hall_fx.lua"
Cohesion: 0.11
Nodes (6): foot(), M.imul(), M.petals(), M.random(), M.shadow_for(), shadow()

### Community 63 - "export-pond-ambience.mjs"
Cohesion: 0.09
Nodes (16): app, repo, web, app, ids, layout, manifest, out (+8 more)

### Community 64 - "lab-cursor-ui.mjs"
Cohesion: 0.25
Nodes (21): app, boxOf(), centre(), check(), chrome(), ctlSize(), defoldCursor(), defoldReady() (+13 more)

### Community 65 - "lab-minigames.mjs"
Cohesion: 0.11
Nodes (19): app, audienceEvents, checks, computer, fh, frames(), lines, pages (+11 more)

### Community 66 - "art-cases.mjs"
Cohesion: 0.11
Nodes (17): APP, BUNDLE, CASES, grey(), held, HERE, mad(), MIME (+9 more)

### Community 67 - "lab-dim.mjs"
Cohesion: 0.17
Nodes (16): d, med(), row(), alike(), app, bright(), button(), defold() (+8 more)

### Community 68 - "presence.lua"
Cohesion: 0.20
Nodes (15): M:dispose(), M:drop(), M:maybe_send(), M:open(), M:receive(), M:reconnect(), M:retry_later(), M:say() (+7 more)

### Community 70 - "account_flow.lua"
Cohesion: 0.17
Nodes (15): btn(), clear_message(), delete_request(), field(), json_string(), M.act(), M.fields(), M.items() (+7 more)

### Community 71 - "art.lua"
Cohesion: 0.17
Nodes (13): current(), fail(), live(), M.tier(), nearest(), Queue:add(), Queue:cancel(), Queue:cancel_all() (+5 more)

### Community 72 - "hall_carried.lua"
Cohesion: 0.12
Nodes (5): ease(), M.between(), M.update(), M.home(), M.update()

### Community 73 - "arranger-lab.mjs"
Cohesion: 0.14
Nodes (16): app, at(), fixture, frames(), ids, json(), order(), press() (+8 more)

### Community 74 - "Installed apps (added in Phase 3, plan 4.2)"
Cohesion: 0.11
Nodes (19): Account and support from the game (account stream), Economy and the guest board from the game (economy stream), Hall arranger from the game (rooms part 2), Hall from the game (part 2), Installed apps (added in Phase 3, plan 4.2), Native write coverage (P1.4), P1 foundations from the game, Personal rooms from the game (rooms stream) (+11 more)

### Community 75 - "cursor.lua"
Cohesion: 0.18
Nodes (14): all_stops(), apply(), M.clear(), M.focused(), M.over(), M.owner(), M.poll(), M.release() (+6 more)

### Community 76 - "lab-hall-world.mjs"
Cohesion: 0.13
Nodes (14): allLines, app, hallCalls, hallRequests, has(), open(), REFS_DOORS, requests (+6 more)

### Community 77 - "compare.mjs"
Cohesion: 0.15
Nodes (15): all, ART_DELAY_MS, cat(), DEFOLD_DIR, HERE, MIME, mkInit(), OUT (+7 more)

### Community 78 - "outfit-parity.mjs"
Cohesion: 0.16
Nodes (13): outfit(), app, cases, diffs, doc(), got, IDS, pick() (+5 more)

### Community 79 - "audio.lua"
Cohesion: 0.16
Nodes (9): audible(), clamp(), M.effects_gain(), M.from_web(), M.music_gain(), M.music_step(), M.new(), M.set_volume() (+1 more)

### Community 80 - "owned.lua"
Cohesion: 0.16
Nodes (7): M.price_of(), M.allowed_character(), M.item_id(), M.owned_look(), M.owns(), M.price_tag(), M.ready()

### Community 81 - "text_input.lua"
Cohesion: 0.20
Nodes (14): chars(), clamp_cursor(), M.backspace_at(), M.cursor_at(), M.escape_js(), M.hide_group_js(), M.hide_js(), M.insert() (+6 more)

### Community 82 - "lab-pond-3.mjs"
Cohesion: 0.14
Nodes (14): app, CATCH, clampRect(), json(), lookDoc(), ODDS, pond, reel (+6 more)

### Community 83 - "decor_ui.lua"
Cohesion: 0.15
Nodes (5): clamp(), M.fonts(), M.lines(), M.sheet(), box()

### Community 84 - "keeps.lua"
Cohesion: 0.17
Nodes (10): bezier(), frames(), M.breathe(), M.column(), M.hint(), M.nudge(), M.price_w(), M.shake() (+2 more)

### Community 85 - "outfit.lua"
Cohesion: 0.18
Nodes (11): count(), encoded(), id_or_null(), is_id(), is_latest(), is_null(), is_stamp(), M.latest() (+3 more)

### Community 86 - "pondphoto.lua"
Cohesion: 0.13
Nodes (4): M.gadget_rows(), M.owns(), M.owns_camera(), ids()

### Community 87 - "lab-wheel.mjs"
Cohesion: 0.18
Nodes (15): app, camAfter(), canvasRect(), CASES, check(), extras(), failures, line() (+7 more)

### Community 88 - "compare2.mjs"
Cohesion: 0.14
Nodes (13): all, ART_DELAY_MS, cat(), DEFOLD_DIR, HERE, MIME, OUT, pct() (+5 more)

### Community 89 - "config.lua"
Cohesion: 0.15
Nodes (4): has_pedestal(), M.compute(), M.cut_rooms(), clear()

### Community 90 - "M.placeNew"
Cohesion: 0.19
Nodes (16): intoSpan(), M.canPlaceNew(), M.clampX(), M.clampY(), M.freeX(), M.newPlacementId(), M.nudged(), M.placeNew() (+8 more)

### Community 92 - "lab-route.mjs"
Cohesion: 0.23
Nodes (15): app, check(), failures, fixture, frameAvg(), frameVisible(), one(), camera() (+7 more)

### Community 93 - "export-sockets.mjs"
Cohesion: 0.15
Nodes (9): app, localOf(), manifest, mul(), out, repo, SOCKETS, trs() (+1 more)

### Community 94 - "wardrobe.lua"
Cohesion: 0.19
Nodes (8): M.choice_at(), M.is_worn(), M.kind_at(), M.layer_of(), M.put_on(), M.take_off(), M.toggle(), wrap()

### Community 95 - "export-room.mjs"
Cohesion: 0.13
Nodes (13): app, aspect, disc, glow, lua(), manifest, names, out (+5 more)

### Community 96 - "ref_node_http"
Cohesion: 0.15
Nodes (8): app, frames(), key(), press(), TYPES, logs, s, T

### Community 97 - "bench.mjs"
Cohesion: 0.19
Nodes (12): all, cat(), HERE, mkInit(), OUT, pct(), RUNS, THROTTLE (+4 more)

### Community 98 - "arranger.lua"
Cohesion: 0.18
Nodes (5): copy(), M.add(), M.encode(), M.move(), M.placements()

### Community 99 - "guide_talk.lua"
Cohesion: 0.15
Nodes (4): M.layout(), find(), measure(), text_op()

### Community 100 - "hall_minimap.lua"
Cohesion: 0.22
Nodes (12): M.brighter(), M.door_defs(), M.door_point(), M.floors(), M.follow(), M.label(), M.linked(), M.pan_to() (+4 more)

### Community 101 - "viewer.lua"
Cohesion: 0.19
Nodes (7): clamp(), M.balanced(), M.button_style(), M.layout(), M.loading_point(), M.swipe(), sign()

### Community 102 - "Part B: Rooms, letters, economy, guest board, account, help, bugs, mini-games"
Cohesion: 0.14
Nodes (13): Account, Bug reports, Economy, Guest board, Help guide, Letters, Mini-games, Owner decisions (+5 more)

### Community 103 - "export-firstvisit.mjs"
Cohesion: 0.14
Nodes (9): side(), app, curtain, icons, landing, manifest, phone, repo (+1 more)

### Community 104 - "ok"
Cohesion: 0.18
Nodes (7): near(), ok(), box(), button(), near(), box(), near()

### Community 105 - "presence_peers.lua"
Cohesion: 0.18
Nodes (4): M:expire(), M:left(), M:visitors(), position_at()

### Community 106 - "M:update"
Cohesion: 0.22
Nodes (13): M:enforce_leash(), M.face(), M:hop(), M:is_airborne(), M:jump(), M:jump_speed_multiplier(), M:locked(), M:press() (+5 more)

### Community 107 - "main"
Cohesion: 0.18
Nodes (10): 1. Owner's standing rules (follow exactly), 5. Running streams: the procedure that worked, Phase 3: contracts and the client side, main(), goto(), Report (your final message, under about 6,000 characters: longer ones arrive cut off), Rules, Setup (do this first) (+2 more)

### Community 108 - "Legacy visitor baseline (Next.js + three.js hall), mobile portrait, 20x CPU throttle"
Cohesion: 0.17
Nodes (11): cold, Commands, Environment, Installs, latency (patched), Legacy visitor baseline (Next.js + three.js hall), mobile portrait, 20x CPU throttle, Method, Not measured / limits (+3 more)

### Community 110 - "M.parse_slot"
Cohesion: 0.24
Nodes (12): count(), distinct(), id_list(), is_array(), is_count(), is_detail(), is_kind(), is_letter_slot_id() (+4 more)

### Community 111 - "pondambience.lua"
Cohesion: 0.23
Nodes (6): clamp(), M.new(), M.update(), ripple(), smoothstep(), static_landmarks()

### Community 112 - "quests.lua"
Cohesion: 0.30
Nodes (8): apply(), changed(), M:open(), M:report(), M:save(), M:set_member(), M:start(), probe()

### Community 113 - "ops.lua"
Cohesion: 0.41
Nodes (9): box(), image(), M.clear(), M.measure(), M.paint(), pos(), text(), track() (+1 more)

### Community 114 - "Defold migration: progress and evidence"
Cohesion: 0.17
Nodes (11): Art cases (`bench/defold/art-cases.mjs`), Art queue (`lua/art.lua`), Commands, Defold migration: progress and evidence, First assignment (section 8), Host, Phase 0, Phase 1 (+3 more)

### Community 115 - "Part A: Hall, viewer, characters, atelier, presence, NPCs, audio, settings, accessibility, onboarding, errors"
Cohesion: 0.17
Nodes (12): Accessibility, Atelier, Audio, Characters & costumes, Errors & offline, Hall, NPCs, Onboarding / first visit (+4 more)

### Community 116 - "lab-hold.mjs"
Cohesion: 0.26
Nodes (11): app, camp0(), canvasBox(), check(), failures, open(), parseDown(), routeDefold() (+3 more)

### Community 117 - "pond-room-web-shots.mjs"
Cohesion: 0.20
Nodes (6): FIX, ODDS, all, click(), MEASURE, panel()

### Community 118 - "presence_card.lua"
Cohesion: 0.22
Nodes (5): Rooms, bezier(), M.door(), M.pop(), placements()

### Community 119 - "npc_wander_test.lua"
Cohesion: 0.27
Nodes (6): Social, context(), imul(), mulberry32(), room(), u32()

### Community 122 - "wheel.lua"
Cohesion: 0.24
Nodes (4): M.parse(), M.read(), M.read_y(), take()

### Community 123 - "Part C: Pond"
Cohesion: 0.18
Nodes (11): Part C: Pond, Pond, Pond: bait, wagers, live-bait chains, net, scoop, Pond: camera, album, gadgets, Pond: casting, bite, hook, reel, Pond: catches, rarity, reveal, guest vs member, Pond: getting there, room, walking, Pond: panels (noticeboard, journal, fishmonger) (+3 more)

### Community 124 - "lab-cursor.mjs"
Cohesion: 0.24
Nodes (5): app, defold(), lines(), waitLine(), where()

### Community 125 - "export-garland.mjs"
Cohesion: 0.20
Nodes (10): app, at(), GARLAND, HEIGHT, length(), manifest, out, repo (+2 more)

### Community 126 - "export-sheets.mjs"
Cohesion: 0.18
Nodes (8): app, art, bands, booth, cut, manifest, names, repo

### Community 127 - "pond-web-shots.mjs"
Cohesion: 0.20
Nodes (6): all, castAndHook(), CATCH, MEASURE, ODDS, tap()

### Community 128 - "analyze2.py"
Cohesion: 0.27
Nodes (4): analyze_B(), bytes_to(), load(), mad()

### Community 130 - "hall_sitting.lua"
Cohesion: 0.31
Nodes (5): M:approach(), M:hop(), M:stand_up(), M:tap(), M:update()

### Community 131 - "hall_taps_test.lua"
Cohesion: 0.27
Nodes (5): M.load(), M.pick(), M.test(), hall(), page()

### Community 132 - "sheet.lua"
Cohesion: 0.29
Nodes (7): chars(), height(), M.layout(), M.shown(), M.type(), M.wrap_runs(), place()

### Community 133 - "visitor-defold"
Cohesion: 0.20
Nodes (9): Characters, idle detail and the hall's scenery (stream B and after), P2 wave 1 (2026-11-29), Phase 2: the bunny in the hall, Build, Layout, Tests, Toolchain (all pinned, downloaded into `toolchain/`, gitignored), visitor-defold (+1 more)

### Community 134 - "lab-governor.mjs"
Cohesion: 0.22
Nodes (6): app, canvasNow(), failures, server, settled(), TYPES

### Community 135 - "lab-pond-2.mjs"
Cohesion: 0.24
Nodes (8): answer(), app, bounties, json(), server, state, types, VPS

### Community 136 - "export-pondtables.mjs"
Cohesion: 0.24
Nodes (7): app, at, current, list(), lua(), out, snake()

### Community 137 - "Defold HTML5 prototype vs legacy Next.js visitor"
Cohesion: 0.22
Nodes (8): Caveats, Defold HTML5 prototype vs legacy Next.js visitor, Files, Medians (n=5 each; every run is in `defold/results/raw.json`), Method (same on both, with the differences stated), Rerun after the trace fixes (`defold/compare2.mjs`, n=5 each, all 40 visits completed), Visual comparison, What each side loads (not like-for-like)

### Community 138 - "Handoff: the Defold migration, from first slices to 1:1 parity"
Cohesion: 0.22
Nodes (8): 10. Stream log, 2. Where things stand (2026-11-29), 3. What "1:1 parity" means here, and how you prove it, 6. Decisions waiting on the owner (ask; don't guess), 7. Testing locally against the dev server, 8. After parity (not reachable by Claude alone), 9. Housekeeping, Handoff: the Defold migration, from first slices to 1:1 parity

### Community 141 - "help_guide.lua"
Cohesion: 0.31
Nodes (6): clamp(), M.booth(), M.fit_width(), M.layout(), box(), widths()

### Community 142 - "sketchbook.lua"
Cohesion: 0.61
Nodes (8): actions(), card(), column(), M.color(), M.desktop(), M.screen_height(), M.sketch(), place_actions()

### Community 143 - "verify-lib.mjs"
Cohesion: 0.25
Nodes (6): APP, open(), OUT, routeDefold(), types, WEB

### Community 144 - "lab-boot-requests.mjs"
Cohesion: 0.25
Nodes (5): app, BOOT_MS, key(), NAMED, record()

### Community 145 - "font_test.lua"
Cohesion: 0.47
Nodes (8): characters(), cmap_of(), codepoints(), copy_chars(), drawn_as_text(), read(), u16(), u32()

### Community 146 - "export-minigames.mjs"
Cohesion: 0.22
Nodes (6): app, manifest, names, out, repo, svgs

### Community 147 - "export-pond-angler.mjs"
Cohesion: 0.22
Nodes (8): app, entry, out, repo, server, tmp, types, web

### Community 148 - "export-ui.mjs"
Cohesion: 0.22
Nodes (6): app, beamW, manifest, repo, ui, valH

### Community 149 - "Sources"
Cohesion: 0.25
Nodes (7): First gallery bay paintings (epoch 33, slots 0-3): the additive PNG derivative, served at runtime, Hall bay sprites (@2x), Hit masks, Painting tiers, Scenery past the entrance: streamed like the paintings, Sources, Tools

### Community 150 - "Why swiping and walking were slow in the Defold HTML5 build"
Cohesion: 0.25
Nodes (7): After: per engine frame during the 3 s drag (`after-release.json`), Before (c2a7ec5): per engine frame during the 3 s drag, Fixes, kept only where the trace pointed, Look, Second cause, found while testing the fix: game time ran at half speed, Why swiping and walking were slow in the Defold HTML5 build, Why the swipe looked like 850 ms

### Community 151 - "Server contract inventory, v1"
Cohesion: 0.25
Nodes (7): Identity and the write guard, everywhere, Letters (added in Phase 3, plan 4.4), Member, Pond, Server contract inventory, v1, Still missing for the native client, Wallet

### Community 152 - "at"
Cohesion: 0.39
Nodes (8): Hall and art, at(), layout_form(), place(), tail_fitting(), width(), X(), Y()

### Community 153 - "npc-golden.mjs"
Cohesion: 0.25
Nodes (3): app, INFOS, rows

### Community 157 - "outfit_store.lua"
Cohesion: 0.46
Nodes (7): flags_path(), M.claim(), M.flag(), M.load(), M.save(), M.set_flag(), save_path()

### Community 158 - "fixture-hall.mjs"
Cohesion: 0.29
Nodes (7): app, dir, fixtureLua(), pages, pieceDirs, slots, toLua()

### Community 159 - "eq"
Cohesion: 0.25
Nodes (3): look_eq(), eq(), look_eq()

### Community 160 - "latency.mjs"
Cohesion: 0.38
Nodes (6): init(), pct(), [root, runs = 3], server, types, visit()

### Community 161 - "trace.mjs"
Cohesion: 0.29
Nodes (5): done, [root, outFile], server, t0, types

### Community 162 - "hud_settings.lua"
Cohesion: 0.33
Nodes (3): M.knob_x(), M.volume_at(), box()

### Community 163 - "quality.lua"
Cohesion: 0.33
Nodes (3): M.governor(), M.steps(), same()

### Community 164 - "signs.lua"
Cohesion: 0.48
Nodes (5): M.doors(), M.lobby(), M.plaque(), sign_label(), near()

### Community 165 - "export-viewer-gui.mjs"
Cohesion: 0.38
Nodes (6): app, backdrop(), dataUri(), immutable(), manifest, repo

### Community 166 - "traversal_test.lua"
Cohesion: 0.33
Nodes (3): run(), distance(), walker()

### Community 168 - "fetch-bob.sh"
Cohesion: 0.33
Nodes (4): build-luajit.sh script, fetch-bob.sh script, sha256(), versions.sh script

### Community 169 - "M.ridersAfter"
Cohesion: 0.33
Nodes (6): copy(), M.baseOf(), M.moveWithRiders(), M.ridersAfter(), M.ridersOf(), M.withoutRejected()

### Community 171 - "socket.lua"
Cohesion: 0.60
Nodes (5): decode(), M.connect(), M.poll(), native_connect(), web_connect()

### Community 172 - "lab-perch.mjs"
Cohesion: 0.40
Nodes (3): app, lines(), waitLine()

### Community 173 - "rig_depth.mjs"
Cohesion: 0.47
Nodes (4): fail(), localOf(), near(), trs()

### Community 174 - "analysis2.md"
Cohesion: 0.40
Nodes (4): defold cold (n=5), defold warm (n=5), legacy cold (n=5), legacy warm (n=5)

### Community 175 - "4. The plan"
Cohesion: 0.40
Nodes (5): 4. The plan, P0. The parity inventory (do this before any stream), P1. Cross-cutting foundations (one stream, or yourself; before the feature waves), P2. Feature parity waves (the PARITY.md rows; 3 streams at a time), P3. Parity sweep

### Community 176 - "M.merge_slot"
Cohesion: 0.50
Nodes (5): M.merge_slot(), maxima(), merge_ids(), sorted_keys(), unions()

### Community 177 - "M.paw"
Cohesion: 0.40
Nodes (5): M.angler_frame(), M.bunny_box(), M.net(), M.paw(), M.rod()

### Community 180 - "encode_array"
Cohesion: 0.67
Nodes (4): encode_array(), encode_map(), M.encode_slot(), quote()

### Community 182 - "Replay harness contract (fixed by the orchestrator; do not change without asking)"
Cohesion: 0.50
Nodes (3): Area files: `scripts/replay/areas/<area>.mjs`, Replay harness contract (fixed by the orchestrator; do not change without asking), Runner: `scripts/replay/run.mjs`

### Community 186 - "bottom_box"
Cohesion: 0.67
Nodes (3): bottom_box(), M.controls(), M.tray()

### Community 189 - "exportPanels"
Cohesion: 0.67
Nodes (3): exportPanels(), medal(), save()

## Knowledge Gaps
- **1 isolated node(s):** `env`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1647 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **94 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Phase 4 and 5: the journey and the features` connect `hall.lua` to `Defold migration: progress and evidence`, `Part A: Hall, viewer, characters, atelier, presence, NPCs, audio, settings, accessibility, onboarding, errors`, `visitor-defold`?**
  _High betweenness centrality (0.200) - this node is a cross-community bridge._
- **What connects `env` to the rest of the system?**
  _1 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `pondpanels.lua` be split into smaller, more focused modules?**
  _Cohesion score 0.06278538812785388 - nodes in this community are weakly interconnected._
- **Why does `tab()` connect `Part A: Hall, viewer, characters, atelier, presence, NPCs, audio, settings, accessibility, onboarding, errors` to `hall.lua`, `ref_node_path`?**
  _High betweenness centrality (0.185) - this node is a cross-community bridge._
- **Should `lib-a3.mjs` be split into smaller, more focused modules?**
  _Cohesion score 0.0776255707762557 - nodes in this community are weakly interconnected._
- **Should `decor.lua` be split into smaller, more focused modules?**
  _Cohesion score 0.08695652173913043 - nodes in this community are weakly interconnected._
- **Should `npc_wander.lua` be split into smaller, more focused modules?**
  _Cohesion score 0.07231638418079096 - nodes in this community are weakly interconnected._