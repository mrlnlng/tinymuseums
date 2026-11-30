# Handoff: the Defold migration, from first slices to 1:1 parity

For the next orchestrating Claude session. Goal: by the end of this document's plan, the Defold + Lua
player (`apps/visitor-defold`) does everything the web player (`apps/web`, `/museum`) does, 1:1, in the
web build, and is ready for the device runs that only the owner can do.

Read this first, then `MIGRATION.md` (progress, evidence, per-feature "not done" lists) and
`contracts/INVENTORY.md` (every route the game uses). `STREAM-BRIEF.md` is the brief every worker agent
gets. Branch: `gamma`. The original plan ("Tiny Museums · full production migration to Defold + Lua",
phases 0-7) is not in the repo; the phase table in MIGRATION.md is the working copy of it.

## 1. Owner's standing rules (follow exactly)

- **Commits:** plain messages, no Co-Authored-By or Claude trailers. **Never push** unless the owner asks
  in that message. Never merge to `main`.
- **No DSH workers** (`dsh headless`), even though the repo-root CLAUDE.md describes them. Implement
  directly, or with Claude agents in worktrees ("run in parallel" is the owner's standing request).
  Put "no DSH workers, no subagents" in every agent brief: two agents used DSH before they saw the rule.
- **Never stop the owner's dev server** (`npm run dev`: web on :3000, worker, presence). Restart it if down.
  Use it read-only for screenshots and DOM measurements.
- Check every UI change in screenshots at **390x844 DPR 3 beside the web player's**.
- Run `graphify query` before exploring code. After code changes, `graphify update .`, then commit the graph
  on its own ("Update the code graph"), excluding `graphify-out/cache/last_query_stamp` and `hook_sessions`.
- **Don't commit other sessions' files:** `apps/visitor-defold/REPORT.md`, `apps/web/public/assets/npcs/*.png`,
  `output/`, `skills-lock.json`, `apps/visitor-defold/debug.keystore.pass.txt` (a signing password; it
  should be gitignored, ask the owner), and `toolchain/jre`, `toolchain/luajit`, `db` links in worktrees.
- Never use `.env.gamma`, AWS credentials or any live service. Test DB names contain "test".
- A decision that is the owner's (scope, a product rule, anything in section 6) is asked, not guessed.

## 2. Where things stand (2026-11-29)

All seven feature streams are merged into `gamma` (83 commits ahead of `origin/gamma`, unpushed):

| Feature | Merge | What works (details and gaps: MIGRATION.md "Phase 4 and 5") |
|---|---|---|
| Presence | `c99c4f6` | other visitors with names, smoothing, bubbles, chat panel (read only), Visit alone |
| Atelier | `818671e` | room by the gallery door, closet, mirror, owned vs for sale, keep stamps buy, outfit saved |
| Personal rooms + letters | `4e866d5` | visit by `?room=`/house button, Open sign, decorate and publish, mailbox and letters slot |
| Pond | `46a4c9b` | room by the forest door, fishing for guests and members, camera and album (HTML5 only) |
| Mini-games | `16f3230` | game desktop from the guest board's computer, Color Recall, Sketch Guess (3 modes), member claims |
| Economy + guest board | `122f687` | wallet service, hidden coin, café cat, matcha, gift shop link, guest board read/compose/publish, text entry |
| Account + support | `66d2982` | account card (sign in/up, name, password, delete), help guide, bug reports, NPCs, hall sign text |

Before that: phases 0-3 (builds, engine, the four characters and costumes, the hall, contracts, sign-in for
installed apps, saves), the painting viewer and PNG frame tiers. See the phase table.

**Checks on `gamma` at `23bef83`, all passing:** Lua 341/0, `npm test` 592/0, `npm run typecheck`, the
three html5 builds, smoke 19 ok, labs: sheets 15, room 17, pond 44, atelier 30, economy 23 (3 runs),
mini-games through.

**Code written by DSH workers** before the rule reached the streams: `lua/decorate.lua`, `lua/letters.lua`
and their tests (reviewed line by line against logic.ts/progress.ts since; letter texts byte-identical),
and `lua/pondtables.lua` (only spot-checked against `pondgame/lib/tables.ts`; see section 6).

**Corrections to earlier notes:** the atelier stream reported that the server refuses the installed app's
member writes. It does not: `PUT /api/me/slots/*`, `/api/wallet/buy`, `/api/wallet/claim`, the pond routes
and the rooms editor use `memberMutation`/`checkMemberMutation`, which accept a bearer session without an
Origin (`apps/web/src/shared/lib/mutation-guard.ts`). Whether every route the game writes to does the same
is task P1.4.

## 3. What "1:1 parity" means here, and how you prove it

Parity = a visitor can do everything in the Defold web build (served same-origin, section 7) that they can
do in the web player at `localhost:3000/museum`, with the same rules, server effects, copy and look (to the
390x844 screenshot standard), on guest and member paths.

It is proven by **`apps/visitor-defold/PARITY.md`**, which you create first (task P0) and which is the
single measure of progress:
- one row per player-visible feature or rule, grouped by area (hall, viewer, characters, presence, atelier,
  rooms, letters, pond, mini-games, economy, guest board, account, help, bugs, NPCs, audio, settings,
  accessibility, onboarding/first visit, errors and offline);
- columns: web source (file), Defold source, status (`done` / `partial` / `missing` / `n/a-native`),
  evidence (lab check, test, or screenshot pair path), notes;
- built from the web code, not from the streams' lists: walk `apps/web/src/features/*`, `Museum.tsx`, each
  room, each panel and each `/api` route the player calls (cross-check `contracts/INVENTORY.md`), plus
  `docs/rooms.md` and `docs/pond-room-design.md` for intended behaviour;
- verified by playing both side by side for a sample of rows in each area, not only by reading code.

**Done** = every row `done` (or `n/a-native` with the owner's agreement), each with evidence; all checks in
section 5 green; every lab extended to cover its area's rows; MIGRATION.md's phase table says Phase 5 done.
Device parity (Phase 4 on devices) then needs the owner's hardware: section 8.

## 4. The plan

Run it as waves of parallel Claude agent streams in worktrees, 3 at a time (more hits the 5-hour usage
limit faster; it was hit twice with 3-4 running). One writer per area. Merge one stream at a time.

### P0. The parity inventory (do this before any stream)
Write PARITY.md as section 3 describes. It is judgment-heavy: do it yourself, or as one read-only agent
whose output you check against both running players. Size each `partial`/`missing` row (S/M/L). Then cut the
rows into the streams below; adjust them if the inventory shows areas nobody listed. Commit it.
**Done 2026-11-29:** PARITY.md, 503 rows (245 done, 72 partial, 181 missing, 5 n/a-native), read from the code
by three read-only passes. Nothing has been played side by side yet; P3 does that. Additions it found are
folded into P1 (items 7-9) and the P2 streams below.

### P1. Cross-cutting foundations (one stream, or yourself; before the feature waves)
These touch shared files, so they go first and alone:
1. **One wallet:** the atelier (`lua/owned.lua`, `lua/keeps.lua`, `main/atelier/`) stops fetching
   `/api/wallet` and posting `/api/wallet/buy` itself; it reads `Session.wallet` and buys through
   `bootstrap:/economy#economy` (`buy {item_id}` -> `buy_result {item_id, outcome}`), subscribing for
   `wallet` messages. Keep the atelier lab at 30 ok.
2. **One catalogue:** `lua/catalog.lua` (economy, `tools/export-catalog.mjs`) and `lua/economy_items.lua`
   (rooms, `tools/export-room.mjs`) are both generated from `packages/core/src/economy/catalog.ts`. Keep one
   generator and one module; move `Owned.PRICES` onto it.
3. **Quest recorder:** letters quests only hear place-decoration today. Add one shared recorder (a module
   or a message to the rooms GUI) that every feature posts `quest {kind, detail}` to, as the web's
   `features/letters` progress events do (find every emit site in the web). Wire the existing emitters:
   mini-games (`finish-minigame`, logged only today), outfit changes, artwork views, seasonal items.
4. **Native write coverage:** list every route the game writes to and confirm each accepts a bearer session
   (`memberMutation`/`checkMemberMutation`), with a test where one is missing. Fix server-side only if one
   refuses; keep it additive. Note the result in INVENTORY.md.
5. **Shared text input:** economy's text entry (page fields over the canvas via `html5.run` on the web
   build; Defold text input + `gui.show_keyboard` on native) becomes a reusable module, so chat (P2) and any
   other field use it. Keep the guest board lab green.
6. **Guests' rewards:** keep a guest's earnings on the device and show the join prompt, as the web does
   (economy already carries guest claims; the mini-games drop them). Mini-game rewards post
   `/api/wallet/claim` directly; route them through the economy service (stamps toast, retry, guest carry).
7. **Quest emits the inventory found missing** (PARITY.md "Quest emit sites"): room-clean, including the
   web's check when an already-clean room loads (`PersonalRoom.tsx:286`; without it letter 0 can't finish),
   view-artwork, change-outfit, the pond.
8. **Small correctness fixes:** Color Recall's best uses the web's key `tm:colorrecall:best`
   (`main/gui/minigames.gui_script:235,794`); the help-center cat earns secret `help` (`lua/hall_taps.lua`,
   web `rooms/hall/room.ts:206`) and entering the atelier earns `atelier`; on html5, the join invite, the
   signed-out house button and the room sign-in cards open the account card instead of only beeping.
9. **Generate `lua/pondtables.lua`** from `apps/web/src/features/pondgame/lib/tables.ts` with an export tool
   (as `tools/export-catalog.mjs` does), output identical in behaviour; the pond lab stays at 44 ok.

### P2. Feature parity waves (the PARITY.md rows; 3 streams at a time)
Streams by area. Each owns its PARITY.md sections (named in brackets). Besides the lists below, PARITY.md
added: the minimap, painting plaque text, guided doors (`door-guide.ts`, `GuideTalk.tsx`), flick-to-hop
(tested in `Traversal:hop`, never wired), hall atmosphere (spotlights, dust, puffs, petals, prop shadows),
presence and NPCs in every room (hall only today), gadgets in every room, the pond's ambience and Marlow
the shopkeeper, the pond walker using the visitor's character and outfit, the first-visit flow, the
landing page, the hall arranger and the follow form. The pond splits in two (PARITY.md "Suggested split"):
P2a the fishing view, P2b the pond room, panels and gadgets. A **First visit and artist tools** stream
(landing page in the game, curtain, walk-in, swipe hint, ready gate, upright prompt on html5, Arrange
hall, follow an artist, the export button) is new.
- **Pond, part 2** (`main/pond/`, `lua/pond*`): bounties, Fishdex and journal, leaderboard, fishmonger
  (bait, exchange, odds), shop, wagers, live-bait chains, the net, the ticker, pearl purse, fish in the
  bucket and reel-bar icons, first-time hook tip, deleting photos, the Ipod gadget, studio-placed doors,
  pond music and ambience. Big: split in two streams if the inventory confirms it. Web: `features/pondgame`,
  `features/pondroom`, `features/rooms/pond`, `docs/pond-room-design.md`.
- **Rooms, part 2** (`main/room/`, `lua/decor*`, `lua/letters.lua`): shop buying (things and finishes),
  wallpaper try-on, knock-through room sizes, tidy/broom and repair jobs with build timers (needed for
  letter 0's quest, so letter 1 can arrive), letter rewards and the "Next letter" flow, puffs, "New!"
  badges, edge markers, dimming the character while decorating; lab coverage for move, flip, put away,
  undo, wallpaper, 409 and offline.
- **Atelier, part 2** (`main/atelier/`): the joined collection rooms past the entrance, neighbouring
  characters in the mirror, the entrance mirror's live reflection, the blur behind close-ups, keep-stamp
  animations (drop, breathe, shake, thunk, hint ring, pieces flying home), merging a guest's device outfit
  into the member's slot on sign-in.
- **Presence, part 2** (`main/presence/`): sending chat (on P1.5's input; the refusal messages), player
  cards (tap a visitor; its door calls `Session.visit(slug)`), leaving after a hidden tab (60 s), one tab at
  a time (tab-turn.ts), Enter opening chat, sit/helm/cup poses (once the hall has a seat, helmets and cups).
- **Hall and economy, part 2** (`main/hall.script`, `lua/hall*.lua`, `main/gui/economy*`,
  `main/gui/guestboard*`): matcha cup carried in the paw (carried.ts), the coin's spin away, the hall
  board's in-world pinned notes, the beanbag (sit), keyboard lift, fades between board screens, walking to
  the gift shop counter (traversal `max_x`), the helmets on pedestals if the web has them; Phase 2's open
  items: blinks while walking, the jump pose, shadows, `layers.ts` conflicts, the café cat's four-frame loop.
- **Account, mini-games and support, part 2** (`main/sheets/`, `main/gui/minigames*`): unsaved-changes
  warning before sign-out or delete (needs a pending-saves list), Walk alone and the purse on the account
  card, paste and cursor movement in fields, bold text, tapping a door's sign text, the signpost's shadow;
  mini-games' pulsing buttons, bunny poses, star burst, zoom/blur easing, dice hop, dashed border.
- **Audio and fonts** (small; fold into another stream if light): the other rooms' music tracks, streamed
  when a room loads (only the hall track ships); pin ffmpeg; font glyphs the web uses (… — · curly quotes:
  `body.font`/`ui.font`/`title.font` character sets), so copy matches the web exactly.

### P3. Parity sweep
When PARITY.md shows no `missing` or `partial` rows: play both players side by side through every area as a
guest and as a member, screenshot pairs into `out/parity/`, fix what differs (small fixes yourself, or one
last stream), and update the phase table (Phase 5 done). Ask the owner to look at the result on the local
server (section 7) before calling it parity.

## 5. Running streams: the procedure that worked

**Briefing.** Each agent gets: its worktree, `STREAM-BRIEF.md`, a feature section (goal, web sources,
ordered parts, what to leave for later), the PARITY.md rows it owns, and these lines:
- no DSH workers, no subagents; commit after every passing sub-part; plain messages; never push or merge;
- `gamma` has moved on; do not merge it into your branch; read gamma's version of shared files
  (`git show gamma:<path>`) before editing them; keep those edits small and additive;
- keep the final report under about 6,000 characters (longer reports arrive cut off; you then have to ask
  for the rest by SendMessage).

**Worktrees.** Create with the Agent tool's `isolation: "worktree"`; the agent runs `git reset --hard gamma`
first (a new worktree starts from `main`). `node_modules` must be a real folder of links with `@tiny/*`
pointing at the worktree's own packages (STREAM-BRIEF.md). Launching many at once can fail ("failed to read
... commondir"): retry that one.

**Usage limits.** Agents stop with "You've hit your 5-hour limit". Their worktrees keep committed and
uncommitted work. After the reset, resume each with SendMessage ("resume where you stopped; commit what
passes first") rather than a new agent. If the session itself ended, start fresh agents in the same
worktrees with a resume brief: do NOT reset, take stock with `git log gamma..HEAD` and `git status`, commit
the stopped agent's passing work first, then continue.

**Shared files streams collide on:** `main/hall.script`, `main/hall.collection`, `lua/hall.lua`,
`main/rooms.go`, `main/rooms.script`, `main/bootstrap.collection`, `main/gui/hud.gui_script`,
`input/game.input_binding`, `game.project`, `scripts/smoke-html5.mjs`, the GUI fonts. Conventions now in
place, tell every stream:
- rooms: add a proxy in `main/rooms.go`, `Session.rooms.<name> = true`; change rooms only through
  `Session.enter(name)` / `Session.leave()` (they post `enter` to the controller; calling the controller
  from a room's script made the proxies answer the wrong room). The controller waits a frame after
  `enable` before it may `disable`.
- a full-screen close-up posts `cover {on}` to the HUD; overlays consume all input while open.
- the wallet is `Session.wallet`, owned by `bootstrap:/economy#economy`; the outfit is `Session.outfit`.
- input actions: one key, one meaning across rooms. `enter` (Enter) reaches native text fields; the pond's
  E is `use` for that reason. Check `input/game.input_binding` for a clash before adding a binding.

**Merging (one stream at a time).**
1. Review `git diff gamma...<branch>` on shared files and any server change; check `git log` for trailers.
2. `git merge-tree --write-tree --name-only gamma <branch>` shows conflicts without touching the tree.
3. Merge with a plain merge commit. Two recurring blockers:
   - untracked `graphify-out/cache/ast/*.json` in the main checkout with the same names as the branch's:
     they are content-hashed, so remove the local copy when `cmp` says identical;
   - local edits to `graphify-out/cache/last_query_stamp` / `stat-index.json`: `git checkout --` them.
   Graph-only conflicts: `git checkout --ours -- graphify-out`, commit, then `graphify update .` and an
   "Update the code graph" commit. Code conflicts so far were "both sides added": keep both.
4. Run the checks (below), then copy the stream's MIGRATION.md / INVENTORY.md text in (a section per
   feature under "Phase 4 and 5"; INVENTORY gets a "### <feature> from the game" block before "## Letters").
5. Look for cross-stream interactions neither stream could see (the E key into the text field; a lab that
   did not serve a route another stream added; a pick order that let a pedestal take the coin's tap).

**Checks** (from `apps/visitor-defold` unless noted; long ones with `run_in_background`):
- `bash scripts/test.sh` (Lua);
- `bash scripts/build.sh html5` (release, `dist/html5`);
- `node scripts/smoke-html5.mjs dist/html5/TinyMuseums out/smoke` (run it from `apps/visitor-defold`: the
  path is relative; from the repo root it fails with "no TM_TAP for the calibration tap");
- from the repo root: `npm test`, `npm run typecheck`; and `npm run test:db` with `TEST_DATABASE_URL` at a
  local `tiny_museum_test*` DB and your own `STORAGE_DIR` (known failure: "starting over puts a full-size
  room back to a new closet");
- `node tools/parity.mjs`;
- the labs, each on its own build:
  - release `dist/html5`: `scripts/room-lab.mjs`, `scripts/lab-sheets.mjs`, `tools/lab-minigames.mjs`
    (it reads `/api/sketch` from the dev server);
  - test-hooks: `SETTINGS=bench/defold/test-hooks.settings VARIANT=debug bash scripts/build.sh html5 dist/html5-hooks`,
    then `scripts/pond-lab.mjs dist/html5-hooks/TinyMuseums` and `scripts/lab-economy.mjs dist/html5-hooks/TinyMuseums`;
  - debug: `VARIANT=debug bash scripts/build.sh html5 dist/html5-debug`, then `scripts/lab-atelier.mjs dist/html5-debug/TinyMuseums`;
  - `scripts/lab-presence.mjs` needs the presence server under wrangler dev (see the script).
  Rebuild the release build last, so `dist/html5` (smoke, local server) is the release one.

**Defold 1.14 gotchas:** `gui.get_text_metrics_from_node` is gone (use `resource.get_text_metrics`);
release builds print no script errors (`VARIANT=debug`); `json.encode({})` gives `{}`, not `[]`; no comment
lines in `game.project`; HTML5 runs Lua 5.1 (no `goto`, `%d` is 32-bit); `msg.post` refuses large tables
(rooms passes the draft through `main/room/shared.lua`); Defold decodes PNG/JPEG only, not WebP/AVIF; a key
or mouse press must last more than a frame (smoke-html5.mjs `press`, `frames`); the web build has no native
extensions (`settings/web.settings` drops them).

## 6. Decisions waiting on the owner (ask; don't guess)

Decided 2026-11-29 (also in PARITY.md): chat reuses economy's text entry; the account card gets an
export-my-data button; `lua/pondtables.lua` is generated from `tables.ts`; `debug.keystore.pass.txt` is
gitignored; n/a-native: admin tools, service worker, guest letter progress, the old local letters record,
installed-app sign-in in the system browser (the upright prompt is ported for html5); the first-visit flow
including the landing page, the hall arranger and the follow form are ported.

Still open:
- **Review by a second person** of the server sign-in (`96c0734`, `native-return.ts`, and now
  `nativeSignInMode` + the Create account form on `/native/sign-in`).
- **CDN rules** must refuse `members/*` and `artists/*/originals/*`.
- Any new `n/a-native` row a stream proposes.

Decided later on 2026-11-29: installed-app guests get presence like web guests. Today `POST
/api/presence/ticket` refuses them (403: no session, no Origin); the presence stream adds an additive
server path (for example a guest token the app holds) with tests. Done in `c37b4bd` with the smaller rule: no
session and no Origin gets a 60 s single-use native ticket (`isNativeGuest`). The owner kept this rule
(2026-11-29).

## 7. Testing locally against the dev server

The game calls the API at its own page's directory, so it must be served same-origin with the API. The
previous session used a pass-through server (not in the repo; recreate it if gone): serve
`dist/html5/TinyMuseums` at `/` on `127.0.0.1:8090`, serve `/pieces/<file>` from `assets/pieces/` then
`out/fixture-media/pieces/`, and proxy everything else to `localhost:3000`, rewriting `Host` and `Origin`
(and `Referer`) to `localhost:3000` so `isSameOriginMutation` accepts writes. Both players then share the
dev server's data; sign-ins are separate (cookies are per address). Reload after a rebuild.
`?room=<slug>` opens a personal room.

## 8. After parity (not reachable by Claude alone)

- **Phase 4 on devices:** the journey (hall, viewer, pond, presence) and then every area on a real iPhone,
  an Android phone and a Windows PC, with measurements. Never run so far: installed-app sign-in, the phone
  keyboard, `extension-websocket` 4.2.4 on the native build (Defold's cloud build server), the pond camera
  (needs a native screen grab; HTML5 only today). Deep links (`/museum/r/<slug>`) into installed apps are
  not handled. Claude can prepare: cloud builds that compile, a device test script, the deep-link handling.
- **Engine:** the painting decode stall (260-450 ms), the one-frame resize flash, streaming the other three
  bodies' textures (2.5 MB of the download).
- **Phase 6-7:** signing (Play key, Apple account on a Mac, Windows certificate), TestFlight, a Steam branch,
  store releases. The owner's accounts.

## 9. Housekeeping

- Worktrees under `.claude/worktrees/` from earlier launches can be removed once their branches are merged
  (all seven current ones are merged; the first two launches' worktrees are empty). Check `git log
  gamma..<branch>` is empty first. `/home/shan/tm-cutover` (`phaser-default`) is someone else's: leave it.
- Keep this file current: replace section 2 when waves land, and log each wave in section 10.

## 10. Stream log

- 2026-11-29 (sixth session) **WAVE 3 MERGED. Wave 4 briefs written, NOT launched. Resume here.** The owner now
  allows DSH workers, on **kimi-k3.1-pro** (DeepSeek's balance ran out): `dsh --profile headless --patch
  .omc/handoffs/wave3/kimi.patch.yml --json "<brief>"`; the overlay registers the model, which is not in DSH's
  catalogue. Workers cannot write the shared `.git`, so they leave work uncommitted and the orchestrator reviews,
  checks and commits it. Kimi has no image input: it compares screenshots by pixels only, so a Claude pass must
  look at every visual pair before merging. Merged: first visit `e0d1ddc`, account part 2 `605b283`, audio/NPCs/
  motion `3101ae6`; fix `cf51abf` (toolchain links had been tracked and broke LuaJIT in the main checkout). All
  checks pass on gamma (MIGRATION "P2 wave 3"); `tools/parity.mjs` fails with 32326 help-cat tap differences, also
  on `b5c4a83` (predates wave 3, open). PARITY: 459 done, 27 partial, 11 missing, 6 n/a-native. Owner: following an
  artist stays on the web. **Owner reports the Defold build still looks very different from the web** although
  most rows say done (rows were judged from code and labs, never played side by side). Proposed before wave 4: a
  Claude side-by-side sweep (every area, guest and member, 390x844 pairs) that rewrites PARITY rows, then wave 4
  briefs (`.omc/handoffs/wave4/`: hall, pond, rooms+atelier, presence+landing) extended with what it finds.
  Worktree setup for new streams: the session's `mkwt.sh` (git worktree add from gamma, node_modules links with
  `@tiny/*` to the worktree, `db`, `toolchain/{bob.jar,jre,luajit,java}` links; none of them committed).
- 2026-11-29 (fifth session) **WAVE 2 MERGED. Next: wave 3. Resume here.** Pond P2b `8e42464`, presence
  part 2 `c37b4bd` (presence.script conflict with P2b: kept both, P2b's depth `vb` feeds the card fields),
  hall and economy part 2 `3f5816f`; pond HUD fix `afe0e80` (house and settings
  buttons stay live over panels); PARITY `12ca5c0` + `aa0f6b2`: 416 done, 32 partial, 50 missing, 5 n/a-native. Checks on
  gamma: Lua 439/0, npm test 617/0, typecheck, smoke 19 ok, pond lab, fishing lab, pond-lab-presence 12 ok,
  lab-presence, lab-hall, lab-atelier, room-lab, lab-sheets, lab-minigames all pass; lab-economy fails only
  "tapping the invite opens the account card" + "Escape closes the card" (flaky, fails on pre-wave gamma
  too; cause found in the parity-fix round: the invite lives 1.6 s and the lab took a 3x screenshot before
  tapping it, so the toast could expire first; the lab now taps before the shot). Release build is in dist/html5. Carry into wave 3: drawing other visitors'
  sit/helm/cup poses (claims and state already flow), Marlow's rig, pond ambience and music, gadgets in
  every room, atelier minimap, the lobby tree glow row (needs a web pair). Owner kept the no-Origin guest
  ticket rule.
- 2026-11-29 (fifth session, earlier) all three wave-2 agents stopped on the usage limit with uncommitted work; the
  original briefs were never saved to disk. Resumed with fresh agents in the same worktrees (no reset),
  briefs rebuilt from sections 4-5 and PARITY.md. Still not merged.
- 2026-11-29 (fourth session) **WAVE 2 IN FLIGHT, NOT MERGED. Resume here.** Wave 1 merged into `gamma`:
  pond P2a `80303a7`, rooms part 2 `e5a8d51`, atelier part 2 `1effdbb` (docs `4898182`, `3c0f13a`, `6e65247`).
  Checks after all three: Lua 381/0, smoke 19 ok, room-lab 70 ok, atelier lab 59 ok, `npm test` and
  typecheck green. PARITY.md: 339 done, 45 partial, 114 missing, 5 n/a-native (recount script: the
  summary table is recomputed from the section tables; rewrite one if the scratchpad copy is gone).
  Merge notes: rooms and atelier both added `tint` to `main/materials/painted.fp`; atelier's version (tint +
  clip) is the one kept. Never run two `build.sh html5` builds in one checkout at once: they share
  `build/html5`. Wave 2 streams (launched with `isolation: "worktree"`, forked from `dcd97b2`), briefs in
  this session's transcript:
  | Stream | Worktree id | Owns |
  |---|---|---|
  | Pond P2b (room, panels, gadgets, pond presence + `spot_lost`) | `a588f3e6d10b46e95` | `main/pond/` except fishing, `lua/pondwalk/pondphoto/pondpanels`, pond-lab |
  | Presence part 2 (chat, cards, tab rules, native guest tickets, claims and poses, helmet + beanbag rows, atelier/room presence) | `a2616f0c7b8ecfcb7` | `main/presence/`, `lua/presence*`, ticket route; tiny hooks in hall/atelier/room scripts |
  | Hall and economy part 2 (+ guest board, self poses) | `a0d28955def80740e` | `main/hall.*`, `lua/hall*`, `main/gui/economy*`, `guestboard*` |
  Expect hall.script hunks from both presence and hall: "both sides added", keep both. Wave 3 after this:
  account/mini-games/support/NPCs/help; first visit and artist tools (+ painting viewer, studio doors,
  opening curtain); audio, fonts, settings, accessibility, errors; leftovers (gadgets in every room, room
  sparkles, signed-out house card). Then P3. Owner decisions open: the closet blur (a render script) and
  the private-room card (a server signal); both are kept out of the streams until answered.

- 2026-11-29 (third session) wave 1 in flight (since merged; see the entry above). Three P2 streams, each in
  its own worktree under `.claude/worktrees/` (branch `worktree-agent-<id>`, forked from `b6c1c82`):
  | Stream | Worktree id | State when this session ended |
  |---|---|---|
  | Rooms, part 2 (+ letters, hall arranger) | `a6744fdb5a9b25676` | 4 commits ahead of gamma, some uncommitted |
  | Atelier, part 2 (+ characters) | `a9aad9671f609ec4e` | 1 commit ahead, ~23 uncommitted files (mirror reflection / clip material, mid-edit) |
  | Pond P2a, the fishing view | `ad0ada8661f697be6` | 4 commits ahead, some uncommitted |
  Each stream's original brief is the first message of its transcript in
  `~/.claude/projects/-home-shan-tiny-museum/972b2061-b4fe-4a7c-9c32-00c9521768eb/subagents/agent-<id>.jsonl`
  (the rooms/atelier/pond briefs; reuse them). The first agents stopped at the 5-hour limit; resumed agents
  (account-3 session) were told to commit passing work and continue, and may also have stopped.
  To resume: for each worktree, start a fresh Claude agent (no `isolation`, cwd given as the worktree path)
  with its original brief minus the `git reset --hard gamma` setup, plus: "do NOT reset or merge gamma;
  take stock with `git log gamma..HEAD` and `git status`; finish or repair the uncommitted work, commit what
  passes, then continue the order in the brief". Then merge each one by section 5 and recount PARITY.md.
  Next (wave 2): Pond P2b (room, panels, gadgets), Presence part 2 (installed-app guests get presence),
  Hall and economy part 2.

- 2026-11-29 (second session): P0 PARITY.md written and committed; owner decisions taken (section 6). P1
  ran as two streams and both merged (`52c7030` write coverage and generated pond tables; `92dfb57` the
  rest). PARITY.md after P1: 258 done, 63 partial, 177 missing, 5 n/a-native. Recount the summary after
  each merge (a small script that reads the tables; the previous one lived in the session's scratchpad).

- 2026-11-29: the seven feature streams ran in three launches (the first two stopped with no commits when
  their session ended), then were resumed in their worktrees after a usage limit and merged one at a time
  (section 2). Fixed while merging: the pond's E key reaching the guest board's native text field (now its
  own `use` action); the economy lab's file serving and the presence ticket it did not answer; the coin
  losing taps to the pedestal in front of it (`hit.pick` tests the coin first, as room.ts does).
