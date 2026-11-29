# Handoff: the Defold migration (for the next orchestrating session)

Read this first, then `MIGRATION.md` (progress, evidence, phase table) and `contracts/INVENTORY.md`
(every route the game uses). The original plan is the "Tiny Museums · full production migration to
Defold + Lua" handoff (phases 0-7). Branch: `gamma`. Nothing is pushed unless the owner asks.

## Owner's standing rules
- Commits carry no Co-Authored-By or Claude trailers. Never push unless asked in that message.
- Never stop the owner's dev server (`npm run dev`: web on :3000, worker, presence). Restart it if down.
- Check every UI change yourself in screenshots at 390x844 DPR 3 beside the web player's.
- No DSH workers: implement directly, or with Claude agents in worktrees when the owner asks for parallel work
  (they asked for it: "run in parallel").
- Run `graphify query` before exploring code. After code changes run `graphify update .`, then commit the
  graph separately ("Update the code graph", excluding `graphify-out/cache/last_query_stamp` and
  `hook_sessions`).
- Don't commit other sessions' files: `apps/visitor-defold/REPORT.md` (another session),
  `apps/web/public/assets/npcs/*.png`, `output/`, `skills-lock.json`, and
  `apps/visitor-defold/debug.keystore.pass.txt`. The last holds a signing password and should be gitignored.
- Never use `.env.gamma`, AWS credentials or any live service. Test DB names must contain "test".

## Where things stand (Phases 0-3 done; 4 and 5 started)
- **The hall in Defold:** paged paintings, scenery, four characters with outfits, sounds and music,
  settings, the screen-reader list, and installed-app sign-in (iac on phones, loopback on desktop, token in
  `tmsecure`).
- **Builds:** web (no extensions, builds locally), Android (14 MB APK), Windows and iOS (unsigned).
  Every platform except the web uses Defold's cloud build server.
- **This round:**
  - `ad6566d`: the server renders lossless PNG tiers (640, 1024) beside every frame, because Defold cannot
    decode WebP or AVIF. `GET /api/hall` gives `image.pngUrls`, and artist pieces give `framePngUrls`.
    **Deploying it bumps FRAME_VERSION 6 to 7**, so the worker re-renders every frame once, and the hall
    revision and frame keys change (old files are kept 30 days).
  - `0889829`: the painting viewer (the web's Walkthrough), measured against the web's DOM; the smoke test
    covers it.
  - `e8960fc`: hall doors enter their room once `Session.rooms` (main/rooms.script) lists it.
- **Checks to rerun after any merge:**
  - `bash apps/visitor-defold/scripts/test.sh` (Lua);
  - `bash apps/visitor-defold/scripts/build.sh html5`;
  - `node apps/visitor-defold/scripts/smoke-html5.mjs dist/html5/TinyMuseums out/smoke`;
  - `node apps/visitor-defold/tools/parity.mjs`;
  - `npm test`;
  - `npm run typecheck`;
  - `npm run test:db`, with `TEST_DATABASE_URL` pointing at local `tiny_museum_test` and your own
    `STORAGE_DIR`. One known failure: "starting over puts a full-size room back to a new closet".

## Remaining work: port the website's visitor features (Phase 5) and the journey (Phase 4)
About 26,000 lines of web code, by feature:

| Feature | Web lines |
|---|---|
| pond (room, fishing game, panels, album) | ~10,400 |
| shared room code | ~3,200 |
| NPCs | ~2,500 |
| presence | ~2,100 |
| personal rooms, decorating | ~1,600 |
| mini-games | ~1,750 |
| atelier | ~1,100 |
| economy | ~940 |
| letters | ~740 |
| guest board | ~600 |
| account | ~570 |
| bug reports | ~220 |

The pond and presence finish the Phase 4 journey, so do those first.

Run them as parallel Claude agent streams in worktrees (`isolation: "worktree"`), each briefed with
`apps/visitor-defold/STREAM-BRIEF.md` plus a feature section, as in the stream log below. Review each
diff, merge it into `gamma` with a plain merge commit, rerun the checks, and copy its report text into
MIGRATION.md and INVENTORY.md. Merge one stream at a time. Streams collide on `main/hall.script`,
`lua/hall.lua`, `main/rooms.go`, `main/rooms.script`, `main/bootstrap.collection` and
`main/gui/hud.gui_script`.

Gotchas the streams have hit:
- **Worktree base:** a new worktree starts from `main`; reset it to `gamma` first.
- **node_modules in a worktree:** a plain symlink resolves `@tiny/*` to the main checkout's packages.
  Make `node_modules` a real folder of links with local `@tiny` links.
- **Creating worktrees:** launching many at once can fail ("failed to read ... commondir"). Retry that one.
- **Agents stopping:** agents die with the session that launched them. Check their worktrees for commits
  before relaunching.
- **Defold 1.14:**
  - `gui.get_text_metrics_from_node` is gone; use `resource.get_text_metrics` (see viewer.gui_script).
  - Release builds print no script errors; build with `VARIANT=debug` to see them.
  - `json.encode({})` gives `{}`, not `[]`.
  - Comment lines (#) are not allowed in `game.project`.
- **Input:** a key or mouse press must last more than a frame to be seen (smoke-html5.mjs `press`, `frames`).

## Other open items
- **Phase 4 on devices:** the journey on a real iPhone and a Windows PC, with measurements. It needs the
  hardware. Sign-in has never run on a device.
- **Phase 6:** signing (Play key, Apple account on a Mac, Windows certificate), TestFlight, a Steam branch,
  then the store releases. Owner's accounts.
- **Owner or reviewer:**
  - a second person reviews the server sign-in (`96c0734` plus `native-return.ts`);
  - CDN rules must refuse `members/*` and `artists/*/originals/*`.
- **Engine:**
  - the painting decode stall (260-450 ms) and the one-frame resize flash;
  - streaming the other three bodies' textures (2.5 MB of the download);
  - a passing CI run on GitHub, not seen yet.
- **Music:** only the hall track is shipped. The other rooms' tracks should stream when those rooms exist.
  The system ffmpeg is used, not pinned.

## Stream log (update as streams land)
- 2026-11-29: seven streams launched (pond, presence, atelier, personal rooms, mini-games,
  economy + guest board, account + support). All stopped with the session, with no commits; relaunched
  below.
- 2026-11-29 (later): the same seven agents resumed in their worktrees, reset to gamma `7b2369e`.
  Branches (worktrees under `.claude/worktrees/<name without the worktree- prefix>`):
  - `worktree-agent-a5970f4935cb15818`: pond
  - `worktree-agent-a77a6b7c761bfebd6`: presence
  - `worktree-agent-ab9b33b9dd072ca20`: atelier and outfit saving
  - `worktree-agent-a79fde768bdf9c554`: personal rooms and letters
  - `worktree-agent-a945dbfb9fb622147`: mini-games
  - `worktree-agent-aad029abe16ee794b`: economy and guest board
  - `worktree-agent-a4729e3c5ee496431`: account, help, bug reports, NPCs, sign text

  If this session ends before they report, check each branch with `git log gamma..<branch>`. Review and
  merge whatever was committed, or relaunch with STREAM-BRIEF.md and the feature section from this
  log's first entry.
- 2026-11-29 (third launch): the previous seven again stopped with no commits (their worktrees are empty
  and can be removed). Relaunched as fresh worktrees from gamma `51d3cb7`, told to commit after every
  passing sub-part:
  - `worktree-agent-a13471d356914f5cd`: pond
  - `worktree-agent-ad0c9e865dedc8c8d`: presence
  - `worktree-agent-ab02f32824640d92f`: atelier and outfit saving
  - `worktree-agent-aad006067ccffdde5`: personal rooms and letters
  - `worktree-agent-a756dd1c2c5f69967`: mini-games
  - `worktree-agent-a3f431c73c76c804a`: economy and guest board
  - `worktree-agent-af25568e0a21f8e2d`: account, help, bug reports, NPCs, sign text
- 2026-11-29 (fourth round, another orchestrating session): the third-launch agents had each committed a
  first slice before a rate limit stopped them. They were resumed in their own worktrees (not reset), with
  a resume brief telling them to commit the stopped agent's uncommitted work first, three at a time.
  - presence: merged into gamma (`c99c4f6`), notes in MIGRATION.md and INVENTORY.md. Checks on gamma
    after the merge: Lua 112/0, html5 build, smoke, `npm test`, typecheck all pass. Run the smoke test from
    `apps/visitor-defold` (its dist path is relative to there).
  - running: pond, atelier, personal rooms. Queued: mini-games, economy and guest board, account and
    support.
  - later the same day: all seven streams merged into gamma, one at a time, each followed by the checks
    and its notes in MIGRATION.md and INVENTORY.md: presence `c99c4f6`, atelier `818671e`, personal rooms
    `4e866d5`, pond `46a4c9b`, mini-games `16f3230`, economy and guest board `122f687`, account and support
    `66d2982`. Fixed while merging: the pond's E key reaching the guest board's native text field (now its
    own `use` action), the economy lab's file serving, and the coin losing taps to the pedestal in front
    of it (`hit.pick` tests the coin first).
  - Checks on gamma with everything merged: Lua 341/0, `npm test` 592/0, typecheck, the three html5 builds,
    smoke 19 ok, and the labs: sheets 15, room 17, pond 44, atelier 30, economy 23 (three runs), mini-games
    through. Each lab needs its own build: pond and economy a test-hooks build in `dist/html5-hooks`
    (`SETTINGS=bench/defold/test-hooks.settings VARIANT=debug scripts/build.sh html5 dist/html5-hooks`),
    the atelier a debug build, the others release.
  - DSH workers wrote, before the no-DSH rule reached the streams: `lua/decorate.lua`, `lua/letters.lua`
    and their tests (rooms; reviewed line by line since), and `lua/pondtables.lua` (pond; spot-checked only).
  - Open for the owner: sending chat (economy's text entry can serve it), an export button (the web has
    none), the sign-in review now also covering `nativeSignInMode` and the Create account form, and
    whether `lua/pondtables.lua` gets a full review. Follow-up work: the atelier buying through economy's
    wallet (`bootstrap:/economy#economy` `buy`), one shop catalogue (`lua/catalog.lua` or
    `lua/economy_items.lua`), quest events into the letters, guests' mini-game rewards.
