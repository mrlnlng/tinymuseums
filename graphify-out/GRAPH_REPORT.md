# Graph Report - tiny-museum  (2026-11-28)

## Corpus Check
- 647 files · ~401,555 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 160 file(s) not represented in the graph (top: .avif 60, .glb 46, .mask 30)

## Summary
- 5689 nodes · 14791 edges · 245 communities (208 shown, 37 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 287 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `c2a7ec56`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- atelier.ts
- Traversal
- SketchGuess.tsx
- traversal.lua
- pond/art.ts
- Walkthrough.tsx
- floor.ts
- Core Asset Manifest
- scene/assets.ts
- BugReportSheet.tsx
- rooms.ts
- Lobby
- Test Fakes and Helpers
- scene.ts
- cozy.ts
- logic.ts
- room-events.ts
- schedule.ts
- logic.ts
- amplify/package.json
- rig.ts
- prepare-models.mjs
- progress.ts
- core/package.json
- machine.ts
- handlers.ts
- SoundProvider.tsx
- round.ts
- ambience.ts
- core/src/index.ts
- Web Package Dependencies
- Gamifying Tiny Museum — genre direction & engagement research
- DoorEditor.tsx
- DecorController
- ticket/route.ts
- amplify/tsconfig.json
- 5. Customization menu — what other people are doing
- RevealCard.tsx
- join-room.ts
- Web TSConfig
- Root Package Manifest
- pond-api.ts
- npc-layer.ts
- actions.ts
- Base TSConfig
- Amplify Build Spec
- createStage
- stage.ts
- Your Room: a room you can freely furnish
- import-fishing-assets.mjs
- Water.tsx
- Worker Package Manifest
- Public Asset Manifest
- pond/room.ts
- steps
- compose-atelier.mjs
- AtelierRoom
- app/page.tsx
- query
- economy/store.ts
- FishingView.tsx
- room.ts
- minimap.ts
- getStorage
- pond-boards.ts
- Sound Effect Assets
- art-cache.ts
- Custom HTTP Headers
- Sharp Layer Package
- SyncStore
- lib/presence.ts
- LandingFx
- Confirmed issues
- personal/room.ts
- Visits SQL Schema
- Bunny Walk Sprites
- Room Mockup Settings
- Service Worker Caching
- HallCallbacks
- import-landing-assets.mjs
- createPresence
- members
- Frame Window Asset
- wander.ts
- presence/package.json
- parity.mjs
- Asset pipeline: fast loading without losing sharpness
- Guest Board SQL Schema
- Landscape Frame Asset
- createAtelierRoom
- Bug Reports SQL Schema
- Vitals SQL Schema
- PerfMeter
- snapshot.ts
- wardrobe.ts
- export-fixture.mjs
- Run-Once Schema
- ClosetView.tsx
- RevealCard.tsx
- bug-reports.ts
- chat-history.ts
- GuestBoard.tsx
- json
- graftCostume
- import-home-assets.mjs
- worker/tsconfig.json
- core/tsconfig.json
- wallet/body.ts
- How to Design for Failures — ByteByteGo Newsletter
- Worker instructions — DSH headless agents
- Backend
- member-route.ts
- Costume gallery doorway
- db.ts
- Fishing forest: painted asset pass
- Audio
- .claude/CLAUDE.md
- The Costume Atelier
- createHallRoom
- sketchguess/lib/api.ts
- room-events.ts
- MuseumStage.tsx
- presence/tsconfig.json
- currentMember
- tsconfig.test.json
- Item
- pond-state.ts
- rules.ts
- createNpcLayer
- domain/guestboard.ts
- performance/page.tsx
- PondRulesProps
- pondgame/lib/api.ts
- react
- player-card.ts
- epoch.ts
- hang-tag.ts
- The Moonlit Pond — design
- Pond rework
- Museum.tsx
- Orchestration contract — you plan, DSH workers execute
- tables.ts
- Tiny Museum v1 · Curator Letters
- useBackgroundMusic.ts
- ticket/route.ts
- FakeServer
- wallet.ts
- smoke-html5.mjs
- AtelierKeeps.tsx
- Walker
- wander.test.ts
- react
- readMemberBody
- themes.ts
- names.ts
- Multiplayer ("other visitors") — plan v2 (Cloudflare)
- nearby.ts
- FilesystemStorage
- MirrorView.tsx
- bench.mjs
- npc-sheet.cjs
- hit.ts
- frame-clock.test.ts
- lib/presence.ts
- Atelier: the dressing mirror, and show-don't-tell keeping
- room-places.ts
- Other visitors
- a/[slug]/page.tsx
- ref_node_assert
- visitor-defold
- visits.ts
- ReadScreen.tsx
- protocol.ts
- compare.mjs
- S3Storage
- schedule.test.ts
- Storyline (draft, saved 2026-11-17)
- backdrop.ts
- bake-pond-path.mjs
- Local end-to-end stress test — 2026-11-06
- pond/room.ts
- draw.py
- defaultStore
- exports
- react
- scripts
- Monets Lily Pond: exploration, UX and multiplayer QA
- walk
- build.sh
- Low
- garlandRibbon
- PondPanels.tsx
- hall/room.ts
- catalog.ts
- test.sh
- Legacy visitor baseline (Next.js + three.js hall), mobile portrait, 20x CPU throttle
- npcs/README.md
- createPixelRatioGovernor
- Milestone A experiment: one-bay Defold hall · report
- confirm/page.tsx
- icons.tsx
- petals.ts
- ktx2-atlases.mjs
- run.ts
- master
- xdog.ts
- scripts
- Defold HTML5 prototype vs legacy Next.js visitor
- doors.sql
- ColorRecall.tsx
- RemoteVisitors
- versions.sh
- share.ts
- painting-open
- slots/store.ts
- ArtCache
- defold/summarize.mjs
- legacy/summarize.mjs
- icon-basket
- createSitting
- ref_node_assert
- bunny-left
- bunny-right
- icon-home
- ticket
- playwright
- rig
- Sources
- hit.lua
- createReveal
- focus.ts
- LiveReflection

## God Nodes (most connected - your core abstractions)
1. `react` - 95 edges
2. `useSound()` - 88 edges
3. `json()` - 81 edges
4. `PersonalRoom()` - 73 edges
5. `query()` - 72 edges
6. `hit()` - 67 edges
7. `limited()` - 61 edges
8. `FishingView()` - 52 edges
9. `three` - 49 edges
10. `next` - 48 edges

## Surprising Connections (you probably didn't know these)
- `E2E-001 — Alternate local origin breaks artwork fallback URLs` --references--> `sameOriginUrl()`  [INFERRED]
  docs/testing/local-e2e-stress-2026-11-06.md → apps/web/src/features/hall/lib/media.ts
- `Code` --references--> `followOutfit()`  [INFERRED]
  docs/costume-atelier.md → apps/web/src/features/hall/scene/wardrobe.ts
- `5.1 Emotes (v1)` --references--> `ScreenChrome()`  [INFERRED]
  docs/multiplayer-plan.md → apps/web/src/shared/components/ScreenChrome.tsx
- `E2E-009 — Room mutations ignore stale account identity` --references--> `memberFromRequest()`  [INFERRED]
  docs/testing/local-e2e-stress-2026-11-06.md → apps/web/src/shared/lib/member-route.ts
- `Where things stand` --references--> `sealEpoch()`  [INFERRED]
  docs/curation-plan.md → packages/core/src/domain/epoch.ts

## Import Cycles
- None detected.

## Communities (245 total, 37 thin omitted)

### Community 0 - "atelier.ts"
Cohesion: 0.05
Nodes (45): AtelierArt, AtelierDoor, AtelierImage, BuiltRoom, Cardigan, CARDIGAN_NAMES, Control, refresh() (+37 more)

### Community 1 - "Traversal"
Cohesion: 0.11
Nodes (4): clamp(), fixture(), jump(), Traversal

### Community 2 - "SketchGuess.tsx"
Cohesion: 0.12
Nodes (29): bestKeyFor(), BURST, clueUrl(), openingPlan(), Phase, pickAtRandom(), PreparedGame, prepareSketchGame() (+21 more)

### Community 3 - "traversal.lua"
Cohesion: 0.07
Nodes (28): M.frustum_height(), M.view_width(), M.world_point(), clamp(), M:clear_jump_chain(), M:enforce_leash(), M.face(), M:hop() (+20 more)

### Community 4 - "pond/art.ts"
Cohesion: 0.15
Nodes (20): colorAt(), decoded(), disposePondArt(), EDGE_BAND, EDGE_BANDS, EDGE_OVERLAP, edgeTexture(), imageOf() (+12 more)

### Community 5 - "Walkthrough.tsx"
Cohesion: 0.11
Nodes (27): BACKDROP_STYLE, MoreArrow(), NavArrow(), Props, SLIDE, Walkthrough(), XIcon(), decodedFrames (+19 more)

### Community 6 - "floor.ts"
Cohesion: 0.13
Nodes (35): onGround(), clone(), closestOnSegment(), contains(), cross(), crossVec(), depthAtY(), depthBounds() (+27 more)

### Community 7 - "Core Asset Manifest"
Cohesion: 0.05
Nodes (41): artworks, audio, file, megabytes, seconds, sourceName, startedAt, bunny (+33 more)

### Community 8 - "scene/assets.ts"
Cohesion: 0.05
Nodes (61): AssetManifest, assetUrl(), bitmapTexture(), blankImage(), CAFE_CAT_FRAMES, CharacterSprites, CompressedLoader, elementTexture() (+53 more)

### Community 9 - "BugReportSheet.tsx"
Cohesion: 0.17
Nodes (16): BugReportHost(), BugReportSheet, BugReportSheet(), Status, collectContext(), inAppBrowser(), onOpenBugReport(), recentErrors (+8 more)

### Community 10 - "rooms.ts"
Cohesion: 0.08
Nodes (54): GET(), dynamic, HomePage(), dynamic, RoomPage(), COPY, HomeSignIn(), RoomNoticeProps (+46 more)

### Community 12 - "Test Fakes and Helpers"
Cohesion: 0.12
Nodes (27): deferredFetch(), deviceSlot, FakeEvents, FakeStorage, fixture, fixtureB, fixtureRegistry, fixtureRegistryBoth (+19 more)

### Community 13 - "scene.ts"
Cohesion: 0.03
Nodes (49): disposeDisplayTexture(), prefersAvif(), createCarried(), Perch, CoinWall, HiddenCoin, Spot, CONFIG (+41 more)

### Community 14 - "cozy.ts"
Cohesion: 0.06
Nodes (59): alphaCanvas(), ATELIER_PROPS, AtelierImage, atticWindowCanvas(), bareBulbCanvas(), boardsCanvas(), canvasTexture(), ceilingGeometry() (+51 more)

### Community 15 - "logic.ts"
Cohesion: 0.09
Nodes (47): errorReason(), overDrawer(), PersonalRoom(), canPlaceNew(), carriedTo(), carryEnd(), carryMove(), finishJob() (+39 more)

### Community 16 - "room-events.ts"
Cohesion: 0.20
Nodes (20): ChatButton(), REFUSED, useVisibleStrip(), getChatHistory(), getPeople(), hasRoom(), isInRoom(), on() (+12 more)

### Community 17 - "schedule.ts"
Cohesion: 0.07
Nodes (55): addDwellEmotes(), addEmote(), addGap(), addStand(), addWalk(), along(), buildRoomTable(), buildStayPlan() (+47 more)

### Community 18 - "logic.ts"
Cohesion: 0.08
Nodes (39): DecorDrawer, DecorDrawerProps, SLOT_LABELS, Tab, TABS, categoryOf(), currentHallOrder(), DrawerCategory (+31 more)

### Community 19 - "amplify/package.json"
Cohesion: 0.08
Nodes (26): amplifyDir, backend, everyMinutes, mediaBucket, missing, repoRoot, REQUIRED, setting() (+18 more)

### Community 20 - "rig.ts"
Cohesion: 0.04
Nodes (88): CrowdPreviewPage(), RigPreviewPage(), CrowdPreview(), draw(), KINDS, Stats, Window, NEXT (+80 more)

### Community 21 - "prepare-models.mjs"
Cohesion: 0.11
Nodes (17): BODIES, bruce, BRUCE_FIT, BRUCE_PLACE, bunny, CARDIGAN, CROWN, CROWN_MIDDLE (+9 more)

### Community 22 - "progress.ts"
Cohesion: 0.09
Nodes (51): latestLetter(), LetterMailbox(), open(), openNext(), LetterMailboxProps, QuestLine(), SERVER_PROGRESS, openCuratorLetter() (+43 more)

### Community 23 - "core/package.json"
Cohesion: 0.10
Nodes (26): dependencies, @aws-sdk/s3-request-presigner@^3.1121.0, bcryptjs@^2.4.3, obscenity@^0.4.6, pg@^8.13.1, sharp@^0.33.5, thumbhash@^0.1.1, devDependencies (+18 more)

### Community 24 - "machine.ts"
Cohesion: 0.12
Nodes (34): CastMeter(), ReelMeter(), armCast(), BITE_WINDOW, biteGap(), CHARGE_PERIOD, chargePower(), createReelState() (+26 more)

### Community 25 - "handlers.ts"
Cohesion: 0.05
Nodes (62): loop(), sleep(), sweepStale(), DrainResult, handler(), repairFrames(), BRAND, AnalyticsSummary (+54 more)

### Community 26 - "SoundProvider.tsx"
Cohesion: 0.09
Nodes (25): bethEllen, inspiratiq, metadata, notoSans, RootLayout(), sniglet, viewport, AccountHost() (+17 more)

### Community 27 - "round.ts"
Cohesion: 0.16
Nodes (26): deltaE(), GAMUT_EPSILON, hexToOklab(), inGamut(), linearRgbToOklab(), linearToSrgb(), Oklab, oklabToLinearRgb() (+18 more)

### Community 28 - "ambience.ts"
Cohesion: 0.12
Nodes (29): blade(), bloom(), BLOOMS, createPondAmbience(), update(), fishTexture(), frond(), FRONT_ROWS (+21 more)

### Community 29 - "core/src/index.ts"
Cohesion: 0.04
Nodes (148): GET(), CatchExtra, clearCatches(), COLUMNS, grantPearls(), insertCatch(), member(), namedMember() (+140 more)

### Community 30 - "Web Package Dependencies"
Cohesion: 0.10
Nodes (27): dependencies, embla-carousel-react@^8.6.0, motion@^13.1.1, next@^15.0.3, react@^19.0.0, react-dom@^19.0.0, swr@^2.5.1, three@^0.169.0 (+19 more)

### Community 31 - "Gamifying Tiny Museum — genre direction & engagement research"
Cohesion: 0.10
Nodes (19): 0.1 The core experience, 0.2 Systems that make gamification cheap to build, 0.3 Constraints that shape any recommendation, 0. What the game is today (the deep dive), 1.1 The landscape (seven candidates, with verdicts), 1.2 Recommendation: a **cozy gallery life-sim** — "the gallery you live in", 1.3 The five design pillars the genre implies, 1. Genre direction (+11 more)

### Community 32 - "DoorEditor.tsx"
Cohesion: 0.07
Nodes (52): hallDoorSpan(), GuideTalk, DoorEditor(), add(), apply(), commitSlide(), nudge(), pick() (+44 more)

### Community 33 - "DecorController"
Cohesion: 0.05
Nodes (14): Carry, Job, PersonalRoomProps, centerYFor(), createDecorController(), targetRise(), DecorController, DecorLive (+6 more)

### Community 34 - "ticket/route.ts"
Cohesion: 0.20
Nodes (13): GET(), PER_MEMBER, PUT(), GET(), PER_IP, POST(), presenceUrl(), memberFromRequest() (+5 more)

### Community 35 - "amplify/tsconfig.json"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, noUnusedLocals, noUnusedParameters, exclude, extends, include (+1 more)

### Community 36 - "5. Customization menu — what other people are doing"
Cohesion: 0.12
Nodes (16): 1. The target: what "Claude Opus 5.5" actually means, 2. Where your harness stands today (live config I read), 3. The honest gap model, 4. Quality levers, ranked by leverage, 5. Customization menu — what other people are doing, 6. Recommended starting kit for *your* profile, 7. What I can apply for you right now (needs your go-ahead), A. Prompt & persona (most common quality customizations) (+8 more)

### Community 37 - "RevealCard.tsx"
Cohesion: 0.11
Nodes (19): CONFETTI_COLORS, ConfettiPiece, makeConfetti(), RevealCard(), RevealCardProps, TIER_MS, useCountUp(), LostReason (+11 more)

### Community 38 - "join-room.ts"
Cohesion: 0.16
Nodes (5): createTabTurn(), TabTurn, tab(), TurnEnv, TurnMessage

### Community 39 - "Web TSConfig"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib (+11 more)

### Community 40 - "Root Package Manifest"
Cohesion: 0.14
Nodes (17): description, devDependencies, concurrently@^9.1.0, esbuild@^0.24.0, maxrects-packer@^2.7.3, @types/node@^22.9.0, typescript@^5.6.3, typescript (+9 more)

### Community 41 - "pond-api.ts"
Cohesion: 0.06
Nodes (84): refreshWalletNow(), gradeLabel(), buyPondBait(), claimPondBounty(), errorOf(), exchangePondPearls(), fetchPondFeed(), fetchPondLeaderboard() (+76 more)

### Community 42 - "npc-layer.ts"
Cohesion: 0.16
Nodes (17): HallGuide, PROJECTED, BY_ID, CAST, FRAME, IDLE, idleCel(), NPC_WALK_SPEED (+9 more)

### Community 43 - "actions.ts"
Cohesion: 0.04
Nodes (101): config, SECURITY_HEADERS, AnalyticsPage(), dynamic, BugReportsPage(), dateFormat, dynamic, summary() (+93 more)

### Community 44 - "Base TSConfig"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, lib, module, moduleResolution (+9 more)

### Community 45 - "Amplify Build Spec"
Cohesion: 0.12
Nodes (16): applications, appRoot, backend, frontend, baseDirectory, files, phases, commands (+8 more)

### Community 46 - "createStage"
Cohesion: 0.13
Nodes (26): revealFloorTransition(), boundedCameraX(), FLICK, flickDirection(), isUpwardFlick(), createNearby(), createStage(), closeEntry() (+18 more)

### Community 47 - "stage.ts"
Cohesion: 0.03
Nodes (54): coverFloorTransition(), CameraRig, Carried, Character, createRoomPassage(), fixture(), Options, Pose (+46 more)

### Community 48 - "Your Room: a room you can freely furnish"
Cohesion: 0.08
Nodes (21): aspectOf(), createPlacementLayer(), applyGlow(), drawOutline(), dropGhosts(), dropHelper(), extrasFor(), silhouette() (+13 more)

### Community 49 - "import-fishing-assets.mjs"
Cohesion: 0.10
Nodes (12): CANVAS, clear, FONT, FRAME, heights, layout, lossless, manifest (+4 more)

### Community 50 - "Water.tsx"
Cohesion: 0.06
Nodes (50): Angler(), AmbientShadow, box(), BUCKET, BUCKET_SPOTS, bunnyBox(), easeOut(), FAR_LEFT_STYLES (+42 more)

### Community 51 - "Worker Package Manifest"
Cohesion: 0.14
Nodes (14): dependencies, @tiny/core@*, exports, ./lambda, @tiny/core, main, name, private (+6 more)

### Community 52 - "Public Asset Manifest"
Cohesion: 0.12
Nodes (15): artworks, bunny, size, floor, size, fonts, icon-no-photos, size (+7 more)

### Community 53 - "pond/room.ts"
Cohesion: 0.14
Nodes (23): water, depthAtLift(), FAR_LIFT, FAR_SCALE, liftAt(), pathHalfWidth(), pathX(), PondPath (+15 more)

### Community 54 - "steps"
Cohesion: 0.08
Nodes (24): run, IDENTITY, P12, P12_PASSWORD, PROVISION, defaults, runs-on, steps (+16 more)

### Community 55 - "compose-atelier.mjs"
Cohesion: 0.12
Nodes (10): body, dressLayer, dressWidth, floralWidth, hanger, MANNEQUIN_CANVAS, mask, root (+2 more)

### Community 56 - "AtelierRoom"
Cohesion: 0.07
Nodes (9): AtelierRoom, createWardrobe(), enqueue(), reflect(), bow, cardigan, dress, setup() (+1 more)

### Community 57 - "app/page.tsx"
Cohesion: 0.16
Nodes (18): Loading(), dynamic, Hall(), MuseumPage(), [BRAND_OWNER, ...BRAND_REST], CurrentlyShowing(), Decor(), dynamic (+10 more)

### Community 58 - "query"
Cohesion: 0.11
Nodes (39): Code, 3.2 Chosen names (members), registry, started(), artistForSession(), createSession(), destroySession(), hashPassword() (+31 more)

### Community 59 - "economy/store.ts"
Cohesion: 0.09
Nodes (50): CARRY_CAP, carryAdd(), CarryEntry, carryPrune(), carryRemove(), chunk(), ClaimRequest, tzOffsetNow() (+42 more)

### Community 60 - "FishingView.tsx"
Cohesion: 0.10
Nodes (33): CAST_ERRORS, coarsePointer(), FishingView(), initialEasyReel(), isTyping(), LOST, PondGameProps, Toast (+25 more)

### Community 61 - "room.ts"
Cohesion: 0.10
Nodes (35): attachmentOf(), socket(), Env, admitted(), Attachment, farewell(), GHOST_MS, HELLO_TIMEOUT_MS (+27 more)

### Community 62 - "minimap.ts"
Cohesion: 0.06
Nodes (40): place(), guides(), museumDoors(), EXITS, isDoor(), linkedDoor(), ROOM_PATH, createMinimap() (+32 more)

### Community 63 - "getStorage"
Cohesion: 0.08
Nodes (38): CONTENT_TYPES, GET(), GET(), PaintingRow, POST(), UPLOADS_PER_ARTIST, POST(), UPLOADS_PER_ARTIST (+30 more)

### Community 64 - "pond-boards.ts"
Cohesion: 0.18
Nodes (16): compare(), DexRow, displayName(), FeedRow, getPondLeaderboard(), NameRow, PondBoardId, PondBoardPeriod (+8 more)

### Community 65 - "Sound Effect Assets"
Cohesion: 0.22
Nodes (9): file, kilobytes, seconds, file, kilobytes, seconds, soundEffects, click (+1 more)

### Community 66 - "art-cache.ts"
Cohesion: 0.21
Nodes (9): ArtCacheOptions, createArtCache(), drop(), expireLater(), hold(), HeldArt, LoadResult, Slot (+1 more)

### Community 67 - "Custom HTTP Headers"
Cohesion: 0.25
Nodes (7): applications, appRoot, customHeaders, headers, pattern, key, value

### Community 68 - "Sharp Layer Package"
Cohesion: 0.33
Nodes (6): dependencies, sharp@^0.33.5, description, sharp, name, private

### Community 69 - "SyncStore"
Cohesion: 0.17
Nodes (5): parseStored(), readStored(), deepEq(), SyncStore, upgrade()

### Community 70 - "lib/presence.ts"
Cohesion: 0.08
Nodes (20): Entry, INTERPOLATION_DELAY_MS, PEER_TIMEOUT_MS, PeerTable, positionAt(), RemoteVisitor, Sample, look (+12 more)

### Community 71 - "LandingFx"
Cohesion: 0.20
Nodes (11): glowSprite(), LandingFx(), onClick(), onVisibility(), psst(), spawnMist(), tick(), Mist (+3 more)

### Community 72 - "Confirmed issues"
Cohesion: 0.11
Nodes (19): Confirmed issues, E2E-001 — Alternate local origin breaks artwork fallback URLs, E2E-002 — Valid edge placement rejected through floating-point precision, E2E-003 — One owned prop can be placed multiple times, E2E-004 — Reload before autosave silently loses the latest placement, E2E-005 — Failed save and failed Done have no visible mobile explanation, E2E-006 — Restoring connectivity does not retry a failed draft save, E2E-007 — Keyboard activation cannot place drawer items (+11 more)

### Community 73 - "personal/room.ts"
Cohesion: 0.09
Nodes (20): createPersonalRoom(), light(), shade(), showArrangement(), signFilter(), DOOR_SIGN, gloomFor(), lightOf() (+12 more)

### Community 74 - "Visits SQL Schema"
Cohesion: 0.47
Nodes (5): visit_period_salts, visit_salts, visits, visits_day_visitor, visits_recorded_at

### Community 75 - "Bunny Walk Sprites"
Cohesion: 0.40
Nodes (5): bunnyWalk, byFacing, size, left, right

### Community 76 - "Room Mockup Settings"
Cohesion: 0.40
Nodes (5): room, floorColor, floorTopRatio, mockupSize, wallColor

### Community 77 - "Service Worker Caching"
Cohesion: 0.70
Nodes (4): cacheable(), cacheFirst(), staleWhileRevalidate(), trim()

### Community 79 - "import-landing-assets.mjs"
Cohesion: 0.18
Nodes (8): CAT, drop, EXPECTED, manifest, manifestPath, masters, root, target

### Community 80 - "createPresence"
Cohesion: 0.19
Nodes (13): createPresence(), drop(), heartbeat(), maybeSend(), onPageHide(), receive(), scheduleRetry(), send() (+5 more)

### Community 81 - "members"
Cohesion: 0.11
Nodes (28): coin_claims, coin_claims_daily, wallet_bait, wallet_items, wallets, member_sessions, member_sessions_member, member_slots (+20 more)

### Community 82 - "Frame Window Asset"
Cohesion: 0.50
Nodes (4): frame, size, window, windowAspect

### Community 83 - "wander.ts"
Cohesion: 0.18
Nodes (27): along(), beginNext(), beginWork(), between(), blockedAt(), chooseStop(), clamp(), doorsIn() (+19 more)

### Community 84 - "presence/package.json"
Cohesion: 0.14
Nodes (16): dependencies, @tiny/core@*, devDependencies, @cloudflare/workers-types@5.20261016.1, wrangler@4.151.1, @tiny/core, name, private (+8 more)

### Community 85 - "parity.mjs"
Cohesion: 0.11
Nodes (18): app, at(), code, inside(), items, [itemText, luaMasks, luaPicks], luajit, manifest (+10 more)

### Community 86 - "Asset pipeline: fast loading without losing sharpness"
Cohesion: 0.22
Nodes (8): Asset pipeline: fast loading without losing sharpness, Character rigs and the Costume Atelier, Completed, Ground rules, Phase 1: fingerprinted files at 2x and 3x, Phase 2: texture atlases for the hall sprites, Phase 3: KTX2 (Basis Universal), built and switched off, Phase 4: ThumbHash placeholders for paintings

### Community 87 - "Guest Board SQL Schema"
Cohesion: 0.67
Nodes (3): guest_notes, guest_notes_visible, rate_limits

### Community 88 - "Landscape Frame Asset"
Cohesion: 0.67
Nodes (3): frameLandscape, size, window

### Community 89 - "createAtelierRoom"
Cohesion: 0.09
Nodes (33): aspectOf(), AtelierActions, createAtelierRoom(), buildCollection(), form(), hang(), buildEntrance(), buildMirror() (+25 more)

### Community 94 - "snapshot.ts"
Cohesion: 0.23
Nodes (15): snap(), composeJpeg(), copyCanvas(), grabLayers(), Layer, loadImage(), paint(), px() (+7 more)

### Community 95 - "wardrobe.ts"
Cohesion: 0.07
Nodes (51): AtelierPage(), dynamic, metadata, Work, allowedCharacter(), OwnedSnapshot, owns(), walletReady() (+43 more)

### Community 96 - "export-fixture.mjs"
Cohesion: 0.13
Nodes (10): app, BAY, immutable, manifest, manifestPath, maskFile, maskRows, maskSource (+2 more)

### Community 104 - "ClosetView.tsx"
Cohesion: 0.11
Nodes (29): ClosetView(), close(), onKeyDown(), shuffle(), tapMiddle(), wearAt(), LISTS, PLACE (+21 more)

### Community 105 - "RevealCard.tsx"
Cohesion: 0.13
Nodes (30): HudProps, HudWagerChip, WagerPicker(), chooseTier(), stepStake(), WagerPickerProps, CastOptions, PondStateView (+22 more)

### Community 106 - "bug-reports.ts"
Cohesion: 0.19
Nodes (14): MAX_BUG_CONTACT, MAX_BUG_ERRORS, MAX_BUG_MESSAGE, BugReport, BugReportDto, BugReportRejected, BugRow, CONTEXT_KEYS (+6 more)

### Community 107 - "chat-history.ts"
Cohesion: 0.19
Nodes (13): appendChatMessage(), CHAT_HISTORY_LIMIT, CHAT_HISTORY_WINDOW_MS, chatHistoryKey(), ChatMessage, ChatStorage, isMessage(), memory (+5 more)

### Community 108 - "GuestBoard.tsx"
Cohesion: 0.20
Nodes (13): ComposeScreen(), ComposeScreenProps, blankDraft(), GuestBoard(), GuestBoardProps, View, fetchPage(), NoteDraft (+5 more)

### Community 109 - "json"
Cohesion: 0.10
Nodes (45): PER_MEMBER, POST(), catchIdOf(), isRecord(), MAX_POND_BODY_BYTES, pearlsOf(), PER_MEMBER, POST() (+37 more)

### Community 110 - "graftCostume"
Cohesion: 0.27
Nodes (14): canvasFit(), compose(), graftCostume(), copyAccessor(), copyMaterial(), copyMesh(), copyTexture(), copyView() (+6 more)

### Community 111 - "import-home-assets.mjs"
Cohesion: 0.06
Nodes (28): BASEBOARD, CURTAIN, drop, EXPECTED, file(), manifest, manifestPath, masters (+20 more)

### Community 112 - "worker/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 113 - "core/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 114 - "wallet/body.ts"
Cohesion: 0.18
Nodes (15): PER_MEMBER, POST(), baitIdOf(), integerOffset(), isRecord(), itemIdOf(), MAX_CLAIM_BATCH, MAX_WALLET_BODY_BYTES (+7 more)

### Community 115 - "How to Design for Failures — ByteByteGo Newsletter"
Cohesion: 0.40
Nodes (4): How to Design for Failures — ByteByteGo Newsletter, Preview, What the article covers, Where the paywall starts

### Community 116 - "Worker instructions — DSH headless agents"
Cohesion: 0.40
Nodes (4): graphify-first codebase navigation, Keep the graph current, Product and design direction, Worker instructions — DSH headless agents

### Community 117 - "Backend"
Cohesion: 0.50
Nodes (3): AWS prerequisites, Backend, Deploying by hand

### Community 118 - "member-route.ts"
Cohesion: 0.20
Nodes (15): roomEditor, PER_EDITOR, PUT(), versionOf(), PER_MEMBER, POST(), PER_EDITOR, POST() (+7 more)

### Community 119 - "Costume gallery doorway"
Cohesion: 0.50
Nodes (3): Costume gallery doorway, Curtain colour edit, Prompt

### Community 120 - "db.ts"
Cohesion: 0.07
Nodes (32): bodyTextures, COATS, { json, bin }, manifest, maps, target, shutdown(), main() (+24 more)

### Community 121 - "Fishing forest: painted asset pass"
Cohesion: 0.10
Nodes (18): Assets, Bruce's collection refresh (2026-11-08), Fishing forest illustrations, Made by hand (not touched by the script), Main hall v2 (2026-11-10), Monets Lily Pond (2026-11-08), 1. Forest doorway, 2. Woodland noticeboard (+10 more)

### Community 122 - "Audio"
Cohesion: 0.50
Nodes (3): Audio, Pond, personal room and MP3 player music, UI effects (`ui/`)

### Community 124 - "The Costume Atelier"
Cohesion: 0.14
Nodes (13): Adding a character, Adding a costume, Art not supplied as files, Bruce's Chronicles, Checked against the mocks (2026-11-07), Code, Costume fit review, Floral collection (+5 more)

### Community 125 - "createHallRoom"
Cohesion: 0.16
Nodes (21): earn(), maybeInvite(), writeSession(), createHallRoom(), buildRoom(), buildRoomContents(), cafeRoom(), tap() (+13 more)

### Community 126 - "sketchguess/lib/api.ts"
Cohesion: 0.21
Nodes (11): sameOriginUrl(), decodeImage(), fetchBitmap(), fetchRound(), guarded(), InkMap, loadInk(), loadRound() (+3 more)

### Community 127 - "room-events.ts"
Cohesion: 0.23
Nodes (20): joinRoom(), STANDING, announceNameChange(), emit(), history, isChatMuted(), isMuted(), leaveRoom() (+12 more)

### Community 128 - "MuseumStage.tsx"
Cohesion: 0.43
Nodes (5): MuseumLayout(), setMuseumDoors(), MuseumDoors(), MuseumStage(), publishedDoors()

### Community 129 - "presence/tsconfig.json"
Cohesion: 0.29
Nodes (6): compilerOptions, types, exclude, extends, include, ../../tsconfig.base.json

### Community 130 - "currentMember"
Cohesion: 0.19
Nodes (16): GET(), GET(), PER_MEMBER, GET(), PER_MEMBER, BOARDS, GET(), oneOf() (+8 more)

### Community 131 - "tsconfig.test.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 132 - "Item"
Cohesion: 0.14
Nodes (3): Room, Presence, Item

### Community 133 - "pond-state.ts"
Cohesion: 0.19
Nodes (17): fetchPondBounties(), PondStateView, PondTier, ensurePondStateStarted(), getPondStateSnapshot(), GUEST, listeners, LOADING (+9 more)

### Community 134 - "rules.ts"
Cohesion: 0.16
Nodes (17): localDay(), at(), EXCHANGE_DAILY_STAMPS, EXCHANGE_PEARLS_PER_STAMP, exchangeClaimKey(), GAME_DAILY_CAP, GameId, GAMES (+9 more)

### Community 135 - "createNpcLayer"
Cohesion: 0.19
Nodes (19): createNpcLayer(), createResidentView(), createView(), departedRecently(), draw(), fadeOut(), glyphWidth(), hideAll() (+11 more)

### Community 136 - "domain/guestboard.ts"
Cohesion: 0.17
Nodes (16): GET(), StickyNoteProps, decodeCursor(), encodeCursor(), GuestNoteInput, GuestNoteRejected, listGuestNotes(), NoteRow (+8 more)

### Community 137 - "performance/page.tsx"
Cohesion: 0.16
Nodes (14): dynamic, format(), grade(), METRICS, PAGES, PerformancePage(), RANGES, DEVICES (+6 more)

### Community 139 - "pondgame/lib/api.ts"
Cohesion: 0.30
Nodes (17): buyPondBait(), buyPondNet(), castPond(), chainPondBait(), errorOf(), fetchPondState(), isRecord(), memberId() (+9 more)

### Community 140 - "react"
Cohesion: 0.07
Nodes (47): AlbumPanel(), remove(), CameraView, onOpenCamera(), openCamera(), AlbumOverlay(), Gadgets(), ToolIcon() (+39 more)

### Community 141 - "player-card.ts"
Cohesion: 0.11
Nodes (14): Door, doorOf(), PlayerCard, wallpaperOf(), cozyLevel, cozyWorth(), Built (2026-11-21), Decisions (+6 more)

### Community 142 - "epoch.ts"
Cohesion: 0.07
Nodes (42): GET(), intParam(), GET(), sketchPool, unavailable(), DoorsPage(), dynamic, hallPaintings() (+34 more)

### Community 143 - "hang-tag.ts"
Cohesion: 0.12
Nodes (8): CARD, createHangTag(), HangTag, HangTagStyle, HOLE, KNOT, What goes, and what replaces it, Refusal

### Community 144 - "The Moonlit Pond — design"
Cohesion: 0.09
Nodes (22): Art the pond needs from the artist, Build contract (decided 2026-11-07), Build phases, Collection and goals, Done, Done, Guardrails, Leaderboards (+14 more)

### Community 145 - "Pond rework"
Cohesion: 0.18
Nodes (10): Baits, Client, Decisions, Done, Notes, Pond rework, Server, Species (+2 more)

### Community 146 - "Museum.tsx"
Cohesion: 0.06
Nodes (48): Loading(), FollowForm(), AtelierLoading(), CoinFound, ColorRecall, GameDesktop, GuestBoard, HallArranger (+40 more)

### Community 147 - "Orchestration contract — you plan, DSH workers execute"
Cohesion: 0.29
Nodes (6): Briefing a worker, Budget hygiene, graphify, Orchestration contract — you plan, DSH workers execute, The worker, When not to delegate

### Community 148 - "tables.ts"
Cohesion: 0.10
Nodes (36): KeptFish, PondCatch, PondCatchReply, CatchView, debugSpecies(), debugVariant(), GuestRoll, guestTreasure() (+28 more)

### Community 149 - "Tiny Museum v1 · Curator Letters"
Cohesion: 0.17
Nodes (11): Letter 0 · Clean up your room, Letter 1 · Place your first decoration, Letter 2 · Visit the first gallery, Letter 3 · Play a mini-game, Letter 4 · Unlock an outfit or character, Letter 5 · Find the seasonal items, Letter 6 · Unlock the daily calendar, Letter 7 · The cliffhanger and email signup (+3 more)

### Community 150 - "useBackgroundMusic.ts"
Cohesion: 0.11
Nodes (27): BackgroundMusic, clampVolume(), isDocumentHidden(), Options, useBackgroundMusic(), VISIBILITY_EVENTS, EFFECTS, EffectSpec (+19 more)

### Community 151 - "ticket/route.ts"
Cohesion: 0.12
Nodes (27): POST(), ALLOWED, PER_VISITOR, POST(), POST(), POST(), GLOBAL, PER_IP (+19 more)

### Community 153 - "wallet.ts"
Cohesion: 0.11
Nodes (30): grantPearls(), member(), now, piece(), randomId(), today, baitOf(), applyClaim() (+22 more)

### Community 154 - "smoke-html5.mjs"
Cohesion: 0.20
Nodes (9): app, errors, fh, picks, points, server, tap(), toScreen() (+1 more)

### Community 155 - "AtelierKeeps.tsx"
Cohesion: 0.08
Nodes (43): Layout, openAccount(), CoinToast(), Toast, Purse(), Stamp(), WalletProvider(), serverSnapshot (+35 more)

### Community 156 - "Walker"
Cohesion: 0.17
Nodes (4): FloorPoint, WalkArea, depthOf(), Walker

### Community 157 - "wander.test.ts"
Cohesion: 0.15
Nodes (11): NpcRoomInfo, NpcFrame, StayContext, BASE_JOB, context(), L_GROUND, mulberry32(), room() (+3 more)

### Community 158 - "react"
Cohesion: 0.12
Nodes (20): openBugReport(), fitWidth(), HelpGuide(), HelpGuideProps, POINTER_STEPS, TOUCH_STEPS, SoundToggle(), ScreenChrome() (+12 more)

### Community 159 - "readMemberBody"
Cohesion: 0.26
Nodes (12): POST(), POST(), GLOBAL, PER_IP, POST(), POST(), PER_MEMBER, PUT() (+4 more)

### Community 160 - "themes.ts"
Cohesion: 0.05
Nodes (38): Catalogue, Data model (core), 1. Items placed against a zone edge fail to save, and the whole draft reverts, 2. One owned item can be placed many times, 3. Any save rejection throws away all unsaved work, 4. Changes made just before leaving are lost, 5. Fish trophies can be claimed without playing, High (+30 more)

### Community 161 - "names.ts"
Cohesion: 0.17
Nodes (15): checkMessage(), INVISIBLE, MESSAGE_MAX, MessageCheck, normalizeMessage(), ADJECTIVES, checkDisplayName(), NAME_LIMITS (+7 more)

### Community 162 - "Multiplayer ("other visitors") — plan v2 (Cloudflare)"
Cohesion: 0.11
Nodes (18): 0. Summary, 10. Decisions, 1. Product contract changes (approved 2026-10-31), 2. What already exists that this builds on, 3.1 Generated names (everyone has one), 3. Names, 4. Transport: Cloudflare Durable Objects, 5.1 Emotes (v1) (+10 more)

### Community 163 - "nearby.ts"
Cohesion: 0.18
Nodes (5): Nearby, NearbyReach, RoomSpan, reach, strip

### Community 165 - "MirrorView.tsx"
Cohesion: 0.21
Nodes (12): MIRROR_SRC, MirrorView(), close(), move(), onKeyDown(), onPointerUp(), Props, CHARACTER_NAMES (+4 more)

### Community 166 - "bench.mjs"
Cohesion: 0.21
Nodes (10): all, cat(), HERE, mkInit(), pct(), RUNS, THROTTLE, version (+2 more)

### Community 167 - "npc-sheet.cjs"
Cohesion: 0.31
Nodes (8): CFG, closeEye(), eraseMouth(), inpaint(), sample(), sharp, [src, out, cfgPath], warp()

### Community 168 - "hit.ts"
Cohesion: 0.21
Nodes (9): createHiddenCoin(), AlphaMap, alphaMapFor(), alphaMaps, buildAlphaMap(), isPaintedAt(), spread(), spriteMasks (+1 more)

### Community 169 - "frame-clock.test.ts"
Cohesion: 0.24
Nodes (9): MAX_CATCH_UP_SECONDS, MAX_STEP_SECONDS, movementSteps(), RESTING_TICK_MS, shouldTick(), walker(), isResting(), renderFrame() (+1 more)

### Community 170 - "lib/presence.ts"
Cohesion: 0.12
Nodes (14): send(), Connect, connectWebSocket(), HEARTBEAT_MS, HIDDEN_LIMIT_MS, SocketHandlers, Clock, Conn (+6 more)

### Community 171 - "Atelier: the dressing mirror, and show-don't-tell keeping"
Cohesion: 0.13
Nodes (14): Atelier: the dressing mirror, and show-don't-tell keeping, Build order, Built (2026-11-20), Decisions (2026-11-19), Follow-ups (2026-11-20), Goal, In the room, Keeping (+6 more)

### Community 172 - "room-places.ts"
Cohesion: 0.17
Nodes (16): HallLayout, NpcGround, atelierRoomInfo(), atelierX(), copy(), FurniturePlacement, hallCache, hallRoomInfo() (+8 more)

### Community 173 - "Other visitors"
Cohesion: 0.29
Nodes (6): How it plays, Other visitors, Privacy, Running it in production, Running it locally, Staying consistent

### Community 174 - "a/[slug]/page.tsx"
Cohesion: 0.29
Nodes (8): ArtistPage(), dynamic, generateMetadata(), GET(), GET(), getArtistPage(), recordEvent(), resolveQrToken()

### Community 175 - "ref_node_assert"
Cohesion: 0.11
Nodes (28): defineSlot(), docBytes(), SLOTS, byAtThenKey(), encoded(), latest, mapOf(), maxNumber() (+20 more)

### Community 176 - "visitor-defold"
Cohesion: 0.33
Nodes (5): Build, Tests, Toolchain (all pinned, downloaded into `toolchain/`, gitignored), visitor-defold, World units

### Community 177 - "visits.ts"
Cohesion: 0.13
Nodes (23): state(), PER_VISITOR, POST(), flush(), visibleMs(), VisitState, count(), currentSalts() (+15 more)

### Community 178 - "ReadScreen.tsx"
Cohesion: 0.23
Nodes (11): BoardScreen(), BoardScreenProps, PinnedNotes(), PinnedNotesProps, ReadScreen(), ReadScreenProps, messageLength(), StickyNote() (+3 more)

### Community 179 - "protocol.ts"
Cohesion: 0.12
Nodes (31): fetch(), isHome(), isItem(), isName(), isPid(), isSeq(), MAX_MESSAGE_BYTES, parseClientMessage() (+23 more)

### Community 180 - "compare.mjs"
Cohesion: 0.19
Nodes (12): all, cat(), HERE, MIME, mkInit(), pct(), RUNS, server (+4 more)

### Community 181 - "S3Storage"
Cohesion: 0.15
Nodes (5): @aws-sdk/client-s3@^3.1121.0, S3Storage, S3StorageOptions, PresignedUpload, @aws-sdk/client-s3

### Community 182 - "schedule.test.ts"
Cohesion: 0.08
Nodes (29): RESIDENT_IDS, FloorSpot, Job, JOBS, Place, PlaceKind, ROOM_KINDS, ROOMS (+21 more)

### Community 183 - "Storyline (draft, saved 2026-11-17)"
Cohesion: 0.15
Nodes (12): Arc (soft, no fail state), Built so far, How it ties to what exists, Locked (2026-11-21, the owner), Next tasks (when picked up), Open questions, Premise, Revision (2026-11-21, the owner) (+4 more)

### Community 184 - "backdrop.ts"
Cohesion: 0.15
Nodes (13): createHallAmbience(), finish(), glowTexture(), HallAmbience, mulberry(), painted(), vignetteTexture(), Backdrop (+5 more)

### Community 185 - "bake-pond-path.mjs"
Cohesion: 0.21
Nodes (7): blank(), manifest, manifestPath, ORIGINAL_SOURCE, originalPath(), root, softened()

### Community 186 - "Local end-to-end stress test — 2026-11-06"
Cohesion: 0.20
Nodes (8): Environment and coverage, Fix status (2026-11-06), Follow-up coverage, Issue index, Local end-to-end stress test — 2026-11-06, Measured load, Passing checks and interpretation limits, Test data and cleanup

### Community 187 - "pond/room.ts"
Cohesion: 0.12
Nodes (25): doorDefs(), doorsOf(), createPondRoom(), approach(), busy(), finishWalk(), goTo(), leave() (+17 more)

### Community 189 - "defaultStore"
Cohesion: 0.30
Nodes (13): buy(), ensureStarted(), memberChanged(), publish(), readSession(), undoAdminUnlock(), unlockEverything(), AdminTools() (+5 more)

### Community 190 - "exports"
Cohesion: 0.15
Nodes (13): exports, ./brand, ./bugs, ./economy, ./guestboard, ./presence, ./presence/messages, ./presence/wire (+5 more)

### Community 191 - "react"
Cohesion: 0.08
Nodes (23): PresencePreviewPage(), AccountSheet(), continueAnyway(), doSignOut(), runDelete(), runName(), submit(), submitDelete() (+15 more)

### Community 192 - "scripts"
Cohesion: 0.14
Nodes (14): scripts, build, db:schema, deploy:backend, dev, dev:presence, dev:web, dev:worker (+6 more)

### Community 193 - "Monets Lily Pond: exploration, UX and multiplayer QA"
Cohesion: 0.29
Nodes (6): Browser and interaction coverage, Changes made from the walkthrough, Monets Lily Pond: exploration, UX and multiplayer QA, Multiplayer and load, Practical limits, Regression checks and cleanup

### Community 194 - "walk"
Cohesion: 0.09
Nodes (24): between(), CAT, Edge, EDGES, runLandingCat(), choosePeeker(), peek(), walk() (+16 more)

### Community 196 - "Low"
Cohesion: 0.10
Nodes (21): 10. Long names run off the name sign, 11. The rooms API skips the stale-tab member check, 12. The bunny is dragged along while you pan in Decorate, 13. Pages that redirect or don't exist answer 200, 14. Error codes reveal which room slugs exist, 15. The name sign slides under the top-right buttons in Decorate, 16. Level-up celebrations can be farmed, 17. No hint of where things are after panning away (+13 more)

### Community 197 - "garlandRibbon"
Cohesion: 0.33
Nodes (7): shape(), garlandRibbon(), at(), GarlandShape, Ribbon, sag(), shape

### Community 198 - "PondPanels.tsx"
Cohesion: 0.09
Nodes (25): Loading(), metadata, PondPage(), POND_NAME, PondLoading(), BOARD_TABS, PondOverlayKind, PondPanels() (+17 more)

### Community 199 - "hall/room.ts"
Cohesion: 0.04
Nodes (63): Assets, Scenery, CUTS, disposeBoards(), Mark, plane(), ROPE_CUTS, ropeSlices() (+55 more)

### Community 200 - "catalog.ts"
Cohesion: 0.19
Nodes (17): cleanNow(), CatalogItem, CatalogKind, FREE_CHARACTERS, ITEMS, ItemSlot, expected, slots (+9 more)

### Community 202 - "Legacy visitor baseline (Next.js + three.js hall), mobile portrait, 20x CPU throttle"
Cohesion: 0.17
Nodes (11): cold, Commands, Environment, Installs, latency (patched), Legacy visitor baseline (Next.js + three.js hall), mobile portrait, 20x CPU throttle, Method, Not measured / limits (+3 more)

### Community 205 - "createPixelRatioGovernor"
Cohesion: 0.33
Nodes (7): createPixelRatioGovernor(), reset(), stepTo(), PIXEL_RATIO_STEPS, pixelRatioSteps(), Renderer, governor()

### Community 206 - "Milestone A experiment: one-bay Defold hall · report"
Cohesion: 0.18
Nodes (10): Commands (from `apps/visitor-defold`), Findings, Hit parity, Measurements, Milestone A experiment: one-bay Defold hall · report, Owner decisions needed, Platform status, Recommendation for the next milestone (+2 more)

### Community 207 - "confirm/page.tsx"
Cohesion: 0.33
Nodes (7): ConfirmFollow(), dynamic, dynamic, Unsubscribe(), FollowNotice(), confirmFollow(), unsubscribe()

### Community 209 - "icons.tsx"
Cohesion: 0.24
Nodes (9): BaitTray(), BaitTrayProps, GuestRollOptions, BAIT, BaitId, GLYPHS, PearlIcon(), POND_CRIMSON (+1 more)

### Community 212 - "petals.ts"
Cohesion: 0.24
Nodes (6): createDoorPetals(), DoorPetals, mulberry(), Petal, petalTexture(), PondDoor

### Community 213 - "ktx2-atlases.mjs"
Cohesion: 0.20
Nodes (3): manifest, ktx2-encoder@^0.6.0, ktx2-encoder

### Community 214 - "run.ts"
Cohesion: 0.20
Nodes (7): admin, childEnv, client, database, fresh, migrations, target

### Community 215 - "master"
Cohesion: 0.28
Nodes (8): paintedCostume(), closedWaist(), floralOutfits(), goldOutfits(), master(), placed(), Fitting clothes to other characters, Headpieces

### Community 216 - "xdog.ts"
Cohesion: 0.39
Nodes (5): blur(), kernel(), XDOG_DEFAULTS, xdogInk(), XdogOptions

### Community 217 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, assets:models, assets:pond-path, assets:shopkeeper, build, dev, start, typecheck

### Community 218 - "Defold HTML5 prototype vs legacy Next.js visitor"
Cohesion: 0.25
Nodes (7): Caveats, Defold HTML5 prototype vs legacy Next.js visitor, Files, Medians (n=5 each; every run is in `defold/results/raw.json`), Method (same on both, with the differences stated), Visual comparison, What each side loads (not like-for-like)

### Community 221 - "ColorRecall.tsx"
Cohesion: 0.32
Nodes (7): ColorRecall(), ColorRecallProps, Phase, readBest(), ColorRound, showMs(), loadColorRecall()

### Community 223 - "versions.sh"
Cohesion: 0.33
Nodes (3): build-luajit.sh script, fetch-bob.sh script, versions.sh script

### Community 224 - "share.ts"
Cohesion: 0.33
Nodes (5): ShareOutcome, shareResult(), ShareSummary, shareText(), base

### Community 225 - "painting-open"
Cohesion: 0.50
Nodes (4): file, kilobytes, seconds, painting-open

### Community 226 - "slots/store.ts"
Cohesion: 0.11
Nodes (20): ANON_PREFIX, anonKey(), deviceKey(), encodeStored(), isMemberSlotKey(), listKeys(), MEMBER_KEY, memberKey() (+12 more)

### Community 228 - "defold/summarize.mjs"
Cohesion: 0.50
Nodes (3): d, med(), row()

### Community 229 - "legacy/summarize.mjs"
Cohesion: 0.40
Nodes (3): d, M, v

### Community 230 - "icon-basket"
Cohesion: 0.67
Nodes (3): icon-basket, file, vector

### Community 232 - "ref_node_assert"
Cohesion: 0.19
Nodes (7): STAMP_SVG, COLD_DOOR_HOLD_MS, hallIsReady(), Opening, OPENING_MAX_WAIT_MS, at(), valid

### Community 237 - "playwright"
Cohesion: 0.40
Nodes (3): [, width, height], playwright@^1.63.0, playwright

### Community 238 - "rig"
Cohesion: 0.40
Nodes (5): image(), rig(), slimGlb(), write(), The bunny rig

### Community 239 - "Sources"
Cohesion: 0.40
Nodes (4): Hall bay sprites (@2x), Hit masks, Sources, Tools

### Community 240 - "hit.lua"
Cohesion: 0.83
Nodes (3): M.load(), M.pick(), M.test()

### Community 241 - "createReveal"
Cohesion: 0.50
Nodes (3): PlaceInfo, createReveal(), compose()

## Knowledge Gaps
- **5 isolated node(s):** `../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1874 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **37 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `SketchGuess.tsx`, `Walkthrough.tsx`, `pond-state.ts`, `BugReportSheet.tsx`, `rooms.ts`, `react`, `Test Fakes and Helpers`, `logic.ts`, `room-events.ts`, `Museum.tsx`, `logic.ts`, `rig.ts`, `progress.ts`, `useBackgroundMusic.ts`, `SoundProvider.tsx`, `AtelierKeeps.tsx`, `Web Package Dependencies`, `DoorEditor.tsx`, `MirrorView.tsx`, `RevealCard.tsx`, `pond-api.ts`, `actions.ts`, `ReadScreen.tsx`, `Water.tsx`, `app/page.tsx`, `FishingView.tsx`, `defaultStore`, `react`, `PondPanels.tsx`, `LandingFx`, `icons.tsx`, `ColorRecall.tsx`, `wardrobe.ts`, `ClosetView.tsx`, `RevealCard.tsx`, `GuestBoard.tsx`?**
  _High betweenness centrality (0.053) - this node is a cross-community bridge._
- **What connects `../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json` to the rest of the system?**
  _5 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `atelier.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.05064935064935065 - nodes in this community are weakly interconnected._
- **Why does `three` connect `hall/room.ts` to `atelier.ts`, `pond/art.ts`, `scene/assets.ts`, `scene.ts`, `cozy.ts`, `hang-tag.ts`, `rig.ts`, `ambience.ts`, `Web Package Dependencies`, `DecorController`, `hit.ts`, `npc-layer.ts`, `stage.ts`, `backdrop.ts`, `pond/room.ts`, `petals.ts`, `master`, `wardrobe.ts`, `room-events.ts`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `Traversal` be split into smaller, more focused modules?**
  _Cohesion score 0.10685483870967742 - nodes in this community are weakly interconnected._
- **Why does `useSound()` connect `react` to `MuseumStage.tsx`, `SketchGuess.tsx`, `Walkthrough.tsx`, `BugReportSheet.tsx`, `logic.ts`, `room-events.ts`, `Museum.tsx`, `logic.ts`, `progress.ts`, `SoundProvider.tsx`, `AtelierKeeps.tsx`, `react`, `MirrorView.tsx`, `pond-api.ts`, `ReadScreen.tsx`, `FishingView.tsx`, `react`, `PondPanels.tsx`, `LandingFx`, `icons.tsx`, `ColorRecall.tsx`, `wardrobe.ts`, `ClosetView.tsx`, `RevealCard.tsx`, `GuestBoard.tsx`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._
- **Should `SketchGuess.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.11742424242424243 - nodes in this community are weakly interconnected._