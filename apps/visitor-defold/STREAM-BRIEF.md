# Shared brief for Defold feature streams (Tiny Museums)

You are porting one feature of the Tiny Museums web player into its Defold + Lua player. Work only in your git worktree (your cwd).

## Setup (do this first)
- Your worktree may start from `main`. Run `git reset --hard gamma` before any work, then confirm `git log -1` is the newest gamma commit (`git log -1 gamma`).
- For TypeScript work in the worktree, `node_modules` must resolve `@tiny/*` to THIS worktree's packages: create `node_modules` as a real folder whose entries link to /home/shan/tiny-museum/node_modules/* except `@tiny`, and make `node_modules/@tiny/<pkg>` link to this worktree's own packages/apps. Link `db` to /home/shan/tiny-museum/db (gitignored migrations). Do not commit these links.
- Before exploring code, run `graphify query "<question>"` (a code graph exists at graphify-out/). Read raw files only for what it locates.

## The project (read these)
- `apps/visitor-defold/MIGRATION.md` (progress and conventions) and `apps/visitor-defold/contracts/INVENTORY.md` (every server route the game uses, with auth rules).
- Patterns to follow:
  - pure Lua modules in `lua/` with LuaJIT tests in `test/*_test.lua` (run `bash scripts/test.sh`). HTML5 runs Lua 5.1: no `goto` or labels, and `%d` is 32-bit.
  - Defold scripts in `main/`; asset export tools in `tools/*.mjs` (sharp/Playwright from the repo's node_modules, recording sources).
  - The painting viewer (`main/gui/viewer.gui_script`, `lua/viewer.lua`, `test/viewer_test.lua`) is the model for an overlay. Its layout was measured from the web's DOM (`getBoundingClientRect`) at 390x844, and a test holds the Lua layout to those boxes. Fonts: `main/gui/title.font` (Beth Ellen), `body.font` (Sniglet), `ui.font` (Inspiratiq). GUI art goes through `tools/export-ui.mjs` into `main/gui/ui.atlas`. `gui.get_text_metrics_from_node` does not exist in Defold 1.14; use `resource.get_text_metrics` as viewer.gui_script does.
- Networking: `lua/net.lua` (retries, member header, bearer token), `main/site.lua` (API base), `main/account.lua` (installed-app token).
- Sound: post `play {name}` to `bootstrap:/audio#audio`; the effects are listed in `main/audio/effects.lua`.
- Rooms: `main/rooms.script` loads one collection proxy per room from `main/rooms.go` (`Session.enter(name)`). Add a room's proxy there and set `Session.rooms.<name> = true`. Hall doors already call `Session.enter(door.to)` when the room exists (`main/hall.script`, TM_DOOR probe). Keep edits to shared files (hall.script, hall.lua, rooms.*, bootstrap.collection, hud) small and additive: other streams edit them in parallel.
- Builds:
  - `bash apps/visitor-defold/scripts/build.sh html5`. The web build has no native extensions; never add any to it.
  - `VARIANT=debug` shows script errors.
  - `node apps/visitor-defold/scripts/smoke-html5.mjs dist/html5/TinyMuseums out/smoke` must keep passing. Extend it, or add your own lab script for your feature.
- Reference: the user's web dev server runs at http://localhost:3000 (the museum at /museum). Use it read-only for screenshots and DOM measurements. NEVER stop or restart it.

## Rules
- Commit to your worktree branch with plain messages: no Co-Authored-By or any Claude trailers. Never push. Never merge gamma into your branch; the orchestrator merges.
- No DSH workers (`dsh headless`) and no subagents, even though the repo-root CLAUDE.md describes DSH delegation: implement the work yourself.
- Commit after every passing sub-part, so a stop (usage limit, session end) loses little.
- Shared files (hall.script, hall.lua, rooms.*, bootstrap.collection, hud, input bindings, game.project, smoke-html5.mjs, fonts): read gamma's current version first (`git show gamma:<path>`), keep edits small and additive. Change rooms only through `Session.enter`/`Session.leave`; a full-screen overlay posts `cover {on}` to the HUD and consumes all input while open; the wallet is `Session.wallet` from `bootstrap:/economy#economy`; check `input/game.input_binding` before adding a key so one key keeps one meaning (`enter` reaches native text fields).
- If you own rows of `apps/visitor-defold/PARITY.md`, report each row's new status and its evidence (lab check, test, screenshot pair).
- Run the smoke test and labs from `apps/visitor-defold` (paths are relative). Labs need their own builds: see HANDOFF.md section 5.
- Never use .env.gamma, AWS credentials or any live service. Use local databases only. A test DB name must contain "test" (e.g. tiny_museum_test_<stream>, for `npm run test:db` via TEST_DATABASE_URL, with your own STORAGE_DIR).
- Server changes (packages/core, apps/web) only if the game needs them. Keep them additive and backward compatible, with tests.
- Do not edit MIGRATION.md or INVENTORY.md: put the text for them in your report.
- Comments: very few, only the non-obvious why.
- Look at every visual change yourself, in screenshots at 390x844 DPR 3 beside the web's, and fix what differs.
- If a decision is genuinely ambiguous (scope, a product rule), stop that part and report it rather than guess.
- Before finishing, these must pass: `bash scripts/test.sh`, the html5 build, the smoke test and, if you touched TS, `npm test` and `npm run typecheck`. Run `graphify update .` and commit the graph changes as a separate "Update the code graph" commit.

## Report (your final message, under about 6,000 characters: longer ones arrive cut off)
- branch and commits;
- files changed;
- what works, as screenshots beside the web's (paths);
- checks run with real output;
- what is not done;
- text for MIGRATION.md and INVENTORY.md.
