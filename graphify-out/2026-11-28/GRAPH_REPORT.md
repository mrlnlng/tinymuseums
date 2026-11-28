# Graph Report - tiny-museum  (2026-11-28)

## Corpus Check
- 639 files · ~391,781 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 159 file(s) not represented in the graph (top: .avif 60, .glb 46, .mask 30)

## Summary
- 5608 nodes · 14704 edges · 236 communities (201 shown, 35 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 286 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7fc97f18`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- rooms/types.ts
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
- shopkeeper.ts
- prepare-models.mjs
- progress.ts
- core/package.json
- ensureEpoch
- handlers.ts
- SoundProvider.tsx
- studio/page.tsx
- ambience.ts
- core/src/index.ts
- Web Package Dependencies
- Gamifying Tiny Museum — genre direction & engagement research
- DoorEditor.tsx
- DecorController
- ticket/route.ts
- amplify/tsconfig.json
- 5. Customization menu — what other people are doing
- locations.ts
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
- query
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
- createCozyBackdrop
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
- atelier.ts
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
- rig.ts
- How to Design for Failures — ByteByteGo Newsletter
- Worker instructions — DSH headless agents
- Backend
- infra/jobs.ts
- Costume gallery doorway
- env.ts
- Fishing forest: painted asset pass
- Audio
- .claude/CLAUDE.md
- The Costume Atelier
- AtelierKeeps.tsx
- sketchguess/lib/api.ts
- links.ts
- MuseumStage.tsx
- presence/tsconfig.json
- createPlacementLayer
- tsconfig.test.json
- Item
- studio/layout.tsx
- VitalsReporter.tsx
- .webSocketMessage
- import-hall-assets.mjs
- performance/page.tsx
- PondRulesProps
- doors/page.tsx
- react
- player-card.ts
- domain/sketch.ts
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
- ScreenChrome.tsx
- Curating the paintings (2026-11-07)
- themes.ts
- messages.ts
- Multiplayer ("other visitors") — plan v2 (Cloudflare)
- nearby.ts
- FilesystemStorage
- paintings/page.tsx
- bench.mjs
- npc-sheet.cjs
- rooms/art.ts
- frame-clock.test.ts
- lib/presence.ts
- Atelier: the dressing mirror, and show-don't-tell keeping
- room-places.ts
- Other visitors
- a/[slug]/page.tsx
- ref_node_assert
- visitor-defold
- visits.ts
- ticket.ts
- protocol.ts
- CrowdPreview.tsx
- flick.ts
- schedule.test.ts
- Storyline (draft, saved 2026-11-17)
- backdrop.ts
- bake-pond-path.mjs
- Local end-to-end stress test — 2026-11-06
- createPondRoom
- draw.py
- AssetImage
- HallArranger.tsx
- react
- scripts
- Monets Lily Pond: exploration, UX and multiplayer QA
- walk
- build.sh
- Low
- garlandRibbon
- next
- hall/room.ts
- catalog.ts
- test.sh
- residentsAt
- npcs/README.md
- createPixelRatioGovernor
- AccountSheet
- confirm/page.tsx
- visits/page.tsx
- createRemoteVisitors
- Rig
- PaintingEditor.tsx
- Clock
- xdog.ts
- scripts
- Low
- doors.sql
- RoomSound
- RemoteVisitors
- versions.sh
- Context
- painting-open
- EventTargetLike
- icon-basket
- ref_node_assert
- bunny-left
- bunny-right
- icon-home
- ticket
- Sources
- hit.lua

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
- `Code` --references--> `followOutfit()`  [INFERRED]
  docs/costume-atelier.md → apps/web/src/features/hall/scene/wardrobe.ts
- `5.1 Emotes (v1)` --references--> `ScreenChrome()`  [INFERRED]
  docs/multiplayer-plan.md → apps/web/src/shared/components/ScreenChrome.tsx
- `E2E-009 — Room mutations ignore stale account identity` --references--> `memberFromRequest()`  [INFERRED]
  docs/testing/local-e2e-stress-2026-11-06.md → apps/web/src/shared/lib/member-route.ts
- `Where things stand` --references--> `sealEpoch()`  [INFERRED]
  docs/curation-plan.md → packages/core/src/domain/epoch.ts
- `Checked against the mocks (2026-11-07)` --references--> `view()`  [INFERRED]
  docs/costume-atelier.md → packages/core/src/domain/pond-photos.ts

## Import Cycles
- None detected.

## Communities (236 total, 35 thin omitted)

### Community 0 - "rooms/types.ts"
Cohesion: 0.06
Nodes (24): Pose, RoomOptions, StageContextValue, Grab, Entry, Stage, Arrival, JoinedContents (+16 more)

### Community 1 - "Traversal"
Cohesion: 0.10
Nodes (5): JumpPose, clamp(), fixture(), jump(), Traversal

### Community 2 - "SketchGuess.tsx"
Cohesion: 0.07
Nodes (41): bestKeyFor(), BURST, clueUrl(), openingPlan(), Phase, pickAtRandom(), prepareSketchGame(), readDifficulty() (+33 more)

### Community 3 - "traversal.lua"
Cohesion: 0.07
Nodes (28): M.frustum_height(), M.view_width(), M.world_point(), clamp(), M:clear_jump_chain(), M:enforce_leash(), M.face(), M:hop() (+20 more)

### Community 4 - "pond/art.ts"
Cohesion: 0.13
Nodes (23): ArtByRoom, colorAt(), decoded(), disposePondArt(), EDGE_BAND, EDGE_BANDS, EDGE_OVERLAP, edgeTexture() (+15 more)

### Community 5 - "Walkthrough.tsx"
Cohesion: 0.15
Nodes (19): BACKDROP_STYLE, MoreArrow(), NavArrow(), Props, SLIDE, Walkthrough(), XIcon(), decodedFrames (+11 more)

### Community 6 - "floor.ts"
Cohesion: 0.13
Nodes (35): onGround(), clone(), closestOnSegment(), contains(), cross(), crossVec(), depthAtY(), depthBounds() (+27 more)

### Community 7 - "Core Asset Manifest"
Cohesion: 0.05
Nodes (41): artworks, audio, file, megabytes, seconds, sourceName, startedAt, bunny (+33 more)

### Community 8 - "scene/assets.ts"
Cohesion: 0.07
Nodes (50): AssetManifest, assetUrl(), bitmapTexture(), blankImage(), CAFE_CAT_FRAMES, CompressedLoader, elementTexture(), ENTRANCE_FILES (+42 more)

### Community 9 - "BugReportSheet.tsx"
Cohesion: 0.20
Nodes (15): BugReportHost(), BugReportSheet, BugReportSheet(), send(), Status, collectContext(), inAppBrowser(), onOpenBugReport() (+7 more)

### Community 10 - "rooms.ts"
Cohesion: 0.08
Nodes (41): roomEditor, GET(), PaintingRow, PER_EDITOR, PUT(), versionOf(), PER_MEMBER, POST() (+33 more)

### Community 12 - "Test Fakes and Helpers"
Cohesion: 0.12
Nodes (27): deferredFetch(), deviceSlot, FakeEvents, FakeStorage, fixture, fixtureB, fixtureRegistry, fixtureRegistryBoth (+19 more)

### Community 13 - "scene.ts"
Cohesion: 0.04
Nodes (32): disposeDisplayTexture(), HELM_PEDESTAL_FILE, prefersAvif(), HiddenCoin, createNotes(), createPedestal(), Notes, Pedestal (+24 more)

### Community 14 - "cozy.ts"
Cohesion: 0.07
Nodes (49): alphaCanvas(), ATELIER_PROPS, AtelierImage, atticWindowCanvas(), bareBulbCanvas(), boardsCanvas(), canvasTexture(), ceilingTexture() (+41 more)

### Community 15 - "logic.ts"
Cohesion: 0.08
Nodes (55): errorReason(), overDrawer(), PersonalRoom(), canPlaceNew(), carriedTo(), carryEnd(), carryMove(), finishJob() (+47 more)

### Community 16 - "room-events.ts"
Cohesion: 0.17
Nodes (28): ChatButton(), REFUSED, useVisibleStrip(), getChatHistory(), getPeople(), hasRoom(), history, isChatMuted() (+20 more)

### Community 17 - "schedule.ts"
Cohesion: 0.09
Nodes (44): addDwellEmotes(), addEmote(), addStand(), addWalk(), buildRoomTable(), canReturn(), chooseMeeting(), chooseNext() (+36 more)

### Community 18 - "logic.ts"
Cohesion: 0.09
Nodes (29): DecorDrawer, DecorDrawerProps, SLOT_LABELS, Tab, TABS, categoryOf(), DrawerCategory, FINISH_NAMES (+21 more)

### Community 19 - "amplify/package.json"
Cohesion: 0.08
Nodes (26): amplifyDir, backend, everyMinutes, mediaBucket, missing, repoRoot, REQUIRED, setting() (+18 more)

### Community 20 - "shopkeeper.ts"
Cohesion: 0.11
Nodes (26): RigPreviewPage(), NEXT, PROPS, RigPreview(), draw(), createCharacter(), contextLost(), loadFallbackWalk() (+18 more)

### Community 21 - "prepare-models.mjs"
Cohesion: 0.09
Nodes (28): paintedCostume(), BODIES, bruce, BRUCE_FIT, BRUCE_PLACE, bunny, CARDIGAN, closedWaist() (+20 more)

### Community 22 - "progress.ts"
Cohesion: 0.05
Nodes (85): ColorRecall(), ColorRecallProps, Phase, readBest(), deltaE(), GAMUT_EPSILON, hexToOklab(), inGamut() (+77 more)

### Community 23 - "core/package.json"
Cohesion: 0.06
Nodes (40): dependencies, @aws-sdk/client-s3@^3.1121.0, @aws-sdk/s3-request-presigner@^3.1121.0, bcryptjs@^2.4.3, obscenity@^0.4.6, pg@^8.13.1, sharp@^0.33.5, thumbhash@^0.1.1 (+32 more)

### Community 24 - "ensureEpoch"
Cohesion: 0.17
Nodes (19): GET(), intParam(), GET(), sketchPool, unavailable(), hallPaintings(), EMPTY, firstSlice() (+11 more)

### Community 25 - "handlers.ts"
Cohesion: 0.11
Nodes (25): Design for Phases 5–7 (2026-11-05), Phase 5: themes, zones and arrangements, confirmedFollowers(), sealEpoch(), handleDerivatives(), handleNotifyFollowers(), handleRenderDisplay(), handleSealEpoch() (+17 more)

### Community 26 - "SoundProvider.tsx"
Cohesion: 0.14
Nodes (16): bethEllen, inspiratiq, metadata, notoSans, RootLayout(), sniglet, viewport, hasSound() (+8 more)

### Community 27 - "studio/page.tsx"
Cohesion: 0.20
Nodes (16): dynamic, HangPage(), dynamic, StudioHome(), discardLocationAction(), nudgeInRowAction(), AtelierFrame(), Frame() (+8 more)

### Community 28 - "ambience.ts"
Cohesion: 0.12
Nodes (30): blade(), bloom(), BLOOMS, createPondAmbience(), update(), fishTexture(), frond(), FRONT_ROWS (+22 more)

### Community 29 - "core/src/index.ts"
Cohesion: 0.04
Nodes (142): GET(), CatchExtra, COLUMNS, insertCatch(), StatePatch, addBait(), PondBoardMe, PondBoardRow (+134 more)

### Community 30 - "Web Package Dependencies"
Cohesion: 0.10
Nodes (27): dependencies, embla-carousel-react@^8.6.0, motion@^13.1.1, next@^15.0.3, react@^19.0.0, react-dom@^19.0.0, swr@^2.5.1, three@^0.169.0 (+19 more)

### Community 31 - "Gamifying Tiny Museum — genre direction & engagement research"
Cohesion: 0.10
Nodes (19): 0.1 The core experience, 0.2 Systems that make gamification cheap to build, 0.3 Constraints that shape any recommendation, 0. What the game is today (the deep dive), 1.1 The landscape (seven candidates, with verdicts), 1.2 Recommendation: a **cozy gallery life-sim** — "the gallery you live in", 1.3 The five design pillars the genre implies, 1. Genre direction (+11 more)

### Community 32 - "DoorEditor.tsx"
Cohesion: 0.05
Nodes (78): cafeAfterIndex(), computeLayout(), clear(), placeCafe(), cutRooms(), DoorSpan, HALL_DOOR_FOOT, hallDoorSpan() (+70 more)

### Community 33 - "DecorController"
Cohesion: 0.05
Nodes (11): Carry, Job, PersonalRoomProps, DecorController, DecorLive, PersonalRoomOptions, GhostOptions, HighlightArea (+3 more)

### Community 34 - "ticket/route.ts"
Cohesion: 0.14
Nodes (26): GET(), PER_MEMBER, PUT(), PER_IP, POST(), presenceUrl(), Code, 3.2 Chosen names (members) (+18 more)

### Community 35 - "amplify/tsconfig.json"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, noUnusedLocals, noUnusedParameters, exclude, extends, include (+1 more)

### Community 36 - "5. Customization menu — what other people are doing"
Cohesion: 0.12
Nodes (16): 1. The target: what "Claude Opus 5.5" actually means, 2. Where your harness stands today (live config I read), 3. The honest gap model, 4. Quality levers, ranked by leverage, 5. Customization menu — what other people are doing, 6. Recommended starting kit for *your* profile, 7. What I can apply for you right now (needs your go-ahead), A. Prompt & persona (most common quality customizations) (+8 more)

### Community 37 - "locations.ts"
Cohesion: 0.14
Nodes (32): discardLocation(), hangableOnly(), hasUnpublished(), inUse(), locationStates(), nudgeInRow(), OWNER, placePainting() (+24 more)

### Community 38 - "join-room.ts"
Cohesion: 0.12
Nodes (16): joinRoom(), STANDING, emit(), leaveRoom(), openChat(), recordMessage(), reportSay(), sessionStorage() (+8 more)

### Community 39 - "Web TSConfig"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib (+11 more)

### Community 40 - "Root Package Manifest"
Cohesion: 0.10
Nodes (22): [, width, height], description, devDependencies, concurrently@^9.1.0, esbuild@^0.24.0, ktx2-encoder@^0.6.0, maxrects-packer@^2.7.3, playwright@^1.63.0 (+14 more)

### Community 41 - "pond-api.ts"
Cohesion: 0.05
Nodes (91): refreshWalletNow(), remove(), keep(), buyPondBait(), claimPondBounty(), deletePondPhoto(), errorOf(), exchangePondPearls() (+83 more)

### Community 42 - "npc-layer.ts"
Cohesion: 0.08
Nodes (47): createDoorGuides(), HallGuide, PROJECTED, BY_ID, CAST, castMember(), FRAME, IDLE (+39 more)

### Community 43 - "actions.ts"
Cohesion: 0.13
Nodes (30): dateFormat, dynamic, GuestBoardPage(), back(), deleteGuestNoteAction(), deletePieceAction(), discardDoorsAction(), isThrottled() (+22 more)

### Community 44 - "Base TSConfig"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, lib, module, moduleResolution (+9 more)

### Community 45 - "Amplify Build Spec"
Cohesion: 0.12
Nodes (16): applications, appRoot, backend, frontend, baseDirectory, files, phases, commands (+8 more)

### Community 46 - "createStage"
Cohesion: 0.17
Nodes (20): boundedCameraX(), createStage(), closeEntry(), enter(), initialize(), aim(), drawFrame(), handleClick() (+12 more)

### Community 47 - "stage.ts"
Cohesion: 0.03
Nodes (60): coverFloorTransition(), CharacterSprites, Scenery, CUTS, Mark, ROPE_CUTS, ropeSlices(), sliceOf() (+52 more)

### Community 48 - "Your Room: a room you can freely furnish"
Cohesion: 0.12
Nodes (11): PlacementTheme, Admin mode (gamma), Decisions (2026-11-17, with the user), Editor (web, `features/rooms/decorate/*`, `PersonalRoom.tsx`), Room look (web, `features/rooms/themes/cozy.ts`, `features/rooms/personal/room.ts`), Scale, Testing locally, The closet: where every room starts (2026-11-17) (+3 more)

### Community 49 - "import-fishing-assets.mjs"
Cohesion: 0.10
Nodes (12): CANVAS, clear, FONT, FRAME, heights, layout, lossless, manifest (+4 more)

### Community 50 - "Water.tsx"
Cohesion: 0.04
Nodes (87): CastMeter(), ReelMeter(), AmbientShadow, box(), BUCKET, BUCKET_SPOTS, bunnyBox(), easeOut() (+79 more)

### Community 51 - "Worker Package Manifest"
Cohesion: 0.14
Nodes (14): dependencies, @tiny/core@*, exports, ./lambda, @tiny/core, main, name, private (+6 more)

### Community 52 - "Public Asset Manifest"
Cohesion: 0.12
Nodes (15): artworks, bunny, size, floor, size, fonts, icon-no-photos, size (+7 more)

### Community 53 - "pond/room.ts"
Cohesion: 0.09
Nodes (31): water, depthAtLift(), FAR_LIFT, FAR_SCALE, liftAt(), PondPath, PROP_DEPTH, scaleAt() (+23 more)

### Community 54 - "query"
Cohesion: 0.23
Nodes (13): deletePiece(), GalleryPiece, hangPiece(), MAX_STANDS, movePiece(), unhangPiece(), evaluatePublishBar(), publishArtist() (+5 more)

### Community 55 - "compose-atelier.mjs"
Cohesion: 0.12
Nodes (10): body, dressLayer, dressWidth, floralWidth, hanger, MANNEQUIN_CANVAS, mask, root (+2 more)

### Community 56 - "AtelierRoom"
Cohesion: 0.06
Nodes (7): Props, AtelierRoom, ClothingItem, CollectionRoom, CharacterKind, Wardrobe, AtelierHooks

### Community 57 - "app/page.tsx"
Cohesion: 0.31
Nodes (8): [BRAND_OWNER, ...BRAND_REST], CurrentlyShowing(), Decor(), dynamic, LandingPage(), LandingAccount(), MediaPreconnect(), E2E-016 — Landing artist list repeats an artist and uses duplicate React keys

### Community 58 - "query"
Cohesion: 0.07
Nodes (53): registry, started(), clearCatches(), grantPearls(), member(), namedMember(), randomId(), setState() (+45 more)

### Community 59 - "economy/store.ts"
Cohesion: 0.07
Nodes (70): CARRY_CAP, carryAdd(), CarryEntry, carryPrune(), carryRemove(), chunk(), ClaimRequest, tzOffsetNow() (+62 more)

### Community 60 - "FishingView.tsx"
Cohesion: 0.08
Nodes (53): BaitTray(), BaitTrayProps, CAST_ERRORS, coarsePointer(), FishingView(), initialEasyReel(), isTyping(), LOST (+45 more)

### Community 61 - "room.ts"
Cohesion: 0.15
Nodes (28): admitted(), Attachment, farewell(), GHOST_MS, HELLO_TIMEOUT_MS, holdsOf(), homeOf(), MAX_WAITING_PER_IP (+20 more)

### Community 62 - "minimap.ts"
Cohesion: 0.07
Nodes (36): place(), createMinimap(), draw(), drawRoom(), floors(), follow(), sketchOf(), doorPoint() (+28 more)

### Community 63 - "getStorage"
Cohesion: 0.09
Nodes (22): CONTENT_TYPES, GET(), PUT(), addPondPhoto(), AddPondPhotoResult, isJpeg(), POND_PHOTO_LIMIT, PondPhoto (+14 more)

### Community 64 - "pond-boards.ts"
Cohesion: 0.13
Nodes (22): BOARDS, GET(), oneOf(), PER_VISITOR, PERIODS, compare(), DexRow, displayName() (+14 more)

### Community 65 - "Sound Effect Assets"
Cohesion: 0.22
Nodes (9): file, kilobytes, seconds, file, kilobytes, seconds, soundEffects, click (+1 more)

### Community 66 - "art-cache.ts"
Cohesion: 0.13
Nodes (10): ArtCache, ArtCacheOptions, createArtCache(), drop(), expireLater(), hold(), HeldArt, LoadResult (+2 more)

### Community 67 - "Custom HTTP Headers"
Cohesion: 0.25
Nodes (7): applications, appRoot, customHeaders, headers, pattern, key, value

### Community 68 - "Sharp Layer Package"
Cohesion: 0.33
Nodes (6): dependencies, sharp@^0.33.5, description, sharp, name, private

### Community 69 - "SyncStore"
Cohesion: 0.11
Nodes (22): ANON_PREFIX, anonKey(), deviceKey(), encodeStored(), isMemberSlotKey(), listKeys(), MEMBER_KEY, memberKey() (+14 more)

### Community 70 - "lib/presence.ts"
Cohesion: 0.13
Nodes (8): Entry, INTERPOLATION_DELAY_MS, PEER_TIMEOUT_MS, PeerTable, positionAt(), Sample, look, Peer

### Community 71 - "LandingFx"
Cohesion: 0.20
Nodes (11): glowSprite(), LandingFx(), onClick(), onVisibility(), psst(), spawnMist(), tick(), Mist (+3 more)

### Community 72 - "Confirmed issues"
Cohesion: 0.12
Nodes (17): Confirmed issues, E2E-002 — Valid edge placement rejected through floating-point precision, E2E-003 — One owned prop can be placed multiple times, E2E-004 — Reload before autosave silently loses the latest placement, E2E-005 — Failed save and failed Done have no visible mobile explanation, E2E-006 — Restoring connectivity does not retry a failed draft save, E2E-007 — Keyboard activation cannot place drawer items, E2E-008 — Creating an account from My Room leaves the signed-in user on the sign-in prompt (+9 more)

### Community 73 - "createCozyBackdrop"
Cohesion: 0.11
Nodes (18): ceilingGeometry(), CozyBackdrop, createCozyBackdrop(), clearGlows(), glow(), paintShade(), placeGlows(), placeSides() (+10 more)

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
Cohesion: 0.13
Nodes (9): socket(), CAT, drop, EXPECTED, manifest, manifestPath, masters, root (+1 more)

### Community 80 - "createPresence"
Cohesion: 0.16
Nodes (15): createPresence(), drop(), heartbeat(), maybeSend(), onPageHide(), receive(), scheduleRetry(), send() (+7 more)

### Community 81 - "members"
Cohesion: 0.11
Nodes (28): coin_claims, coin_claims_daily, wallet_bait, wallet_items, wallets, member_sessions, member_sessions_member, member_slots (+20 more)

### Community 82 - "Frame Window Asset"
Cohesion: 0.50
Nodes (4): frame, size, window, windowAspect

### Community 83 - "wander.ts"
Cohesion: 0.17
Nodes (28): along(), beginNext(), beginWork(), between(), blockedAt(), chooseStop(), clamp(), doorsIn() (+20 more)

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

### Community 89 - "atelier.ts"
Cohesion: 0.07
Nodes (40): Work, aspectOf(), AtelierActions, AtelierDoor, AtelierImage, BuiltRoom, Cardigan, CARDIGAN_NAMES (+32 more)

### Community 94 - "snapshot.ts"
Cohesion: 0.23
Nodes (15): snap(), composeJpeg(), copyCanvas(), grabLayers(), Layer, loadImage(), paint(), px() (+7 more)

### Community 95 - "wardrobe.ts"
Cohesion: 0.06
Nodes (57): AtelierPage(), dynamic, metadata, allowedCharacter(), OwnedSnapshot, owns(), walletReady(), Atelier() (+49 more)

### Community 96 - "export-fixture.mjs"
Cohesion: 0.13
Nodes (10): app, BAY, immutable, manifest, manifestPath, maskFile, maskRows, maskSource (+2 more)

### Community 104 - "ClosetView.tsx"
Cohesion: 0.08
Nodes (39): ClosetView(), close(), onKeyDown(), shuffle(), tapMiddle(), wearAt(), LISTS, PLACE (+31 more)

### Community 105 - "RevealCard.tsx"
Cohesion: 0.06
Nodes (48): HudWagerChip, CONFETTI_COLORS, ConfettiPiece, makeConfetti(), RevealCard(), RevealCardProps, TIER_MS, useCountUp() (+40 more)

### Community 106 - "bug-reports.ts"
Cohesion: 0.22
Nodes (12): BugContext, BugReport, BugReportDto, BugReportRejected, BugRow, CONTEXT_KEYS, EVERYONE, normalizeBugPage() (+4 more)

### Community 107 - "chat-history.ts"
Cohesion: 0.19
Nodes (13): appendChatMessage(), CHAT_HISTORY_LIMIT, CHAT_HISTORY_WINDOW_MS, chatHistoryKey(), ChatMessage, ChatStorage, isMessage(), memory (+5 more)

### Community 108 - "GuestBoard.tsx"
Cohesion: 0.08
Nodes (38): GET(), BoardScreen(), BoardScreenProps, ComposeScreen(), ComposeScreenProps, blankDraft(), GuestBoard(), GuestBoardProps (+30 more)

### Community 109 - "json"
Cohesion: 0.06
Nodes (97): POST(), POST(), GET(), GLOBAL, PER_IP, POST(), POST(), GLOBAL (+89 more)

### Community 110 - "graftCostume"
Cohesion: 0.27
Nodes (14): canvasFit(), compose(), graftCostume(), copyAccessor(), copyMaterial(), copyMesh(), copyTexture(), copyView() (+6 more)

### Community 111 - "import-home-assets.mjs"
Cohesion: 0.10
Nodes (17): file(), DOOR, DOOR_BACKDROP, drop, FURNITURE, manifest, manifestPath, masters (+9 more)

### Community 112 - "worker/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 113 - "core/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 114 - "rig.ts"
Cohesion: 0.12
Nodes (27): Layer, setCostumeVisibility(), follow(), canvasToModel(), createRenderer(), createRigLayer(), Frame, loadRig() (+19 more)

### Community 115 - "How to Design for Failures — ByteByteGo Newsletter"
Cohesion: 0.40
Nodes (4): How to Design for Failures — ByteByteGo Newsletter, Preview, What the article covers, Where the paywall starts

### Community 116 - "Worker instructions — DSH headless agents"
Cohesion: 0.40
Nodes (4): graphify-first codebase navigation, Keep the graph current, Product and design direction, Worker instructions — DSH headless agents

### Community 117 - "Backend"
Cohesion: 0.50
Nodes (3): AWS prerequisites, Backend, Deploying by hand

### Community 118 - "infra/jobs.ts"
Cohesion: 0.25
Nodes (15): loop(), shutdown(), sleep(), sweepStale(), DrainResult, handler(), repairFrames(), repairUnframed() (+7 more)

### Community 119 - "Costume gallery doorway"
Cohesion: 0.50
Nodes (3): Costume gallery doorway, Curtain colour edit, Prompt

### Community 120 - "env.ts"
Cohesion: 0.09
Nodes (14): bodyTextures, COATS, { json, bin }, manifest, maps, target, manifest, SCHEMA_DIR (+6 more)

### Community 121 - "Fishing forest: painted asset pass"
Cohesion: 0.10
Nodes (18): Assets, Bruce's collection refresh (2026-11-08), Fishing forest illustrations, Made by hand (not touched by the script), Main hall v2 (2026-11-10), Monets Lily Pond (2026-11-08), 1. Forest doorway, 2. Woodland noticeboard (+10 more)

### Community 122 - "Audio"
Cohesion: 0.50
Nodes (3): Audio, Pond, personal room and MP3 player music, UI effects (`ui/`)

### Community 124 - "The Costume Atelier"
Cohesion: 0.12
Nodes (15): Adding a character, Adding a costume, Art not supplied as files, Bruce's Chronicles, Checked against the mocks (2026-11-07), Code, Costume fit review, Fitting clothes to other characters (+7 more)

### Community 125 - "AtelierKeeps.tsx"
Cohesion: 0.20
Nodes (16): openAccount(), AtelierKeeps(), flash(), keep(), onKey(), press(), release(), labelOf() (+8 more)

### Community 126 - "sketchguess/lib/api.ts"
Cohesion: 0.23
Nodes (13): sameOriginUrl(), PreparedGame, decodeImage(), fetchBitmap(), fetchRound(), guarded(), LoadedRound, loadInk() (+5 more)

### Community 127 - "links.ts"
Cohesion: 0.17
Nodes (9): guides(), museumDoors(), EXITS, isDoor(), linkedDoor(), ROOM_PATH, StageHandlers, DoorRef (+1 more)

### Community 128 - "MuseumStage.tsx"
Cohesion: 0.43
Nodes (5): MuseumLayout(), setMuseumDoors(), MuseumDoors(), MuseumStage(), publishedDoors()

### Community 129 - "presence/tsconfig.json"
Cohesion: 0.29
Nodes (6): compilerOptions, types, exclude, extends, include, ../../tsconfig.base.json

### Community 130 - "createPlacementLayer"
Cohesion: 0.24
Nodes (10): aspectOf(), createPlacementLayer(), applyGlow(), drawOutline(), dropGhosts(), dropHelper(), extrasFor(), silhouette() (+2 more)

### Community 131 - "tsconfig.test.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 132 - "Item"
Cohesion: 0.14
Nodes (3): Room, Presence, Item

### Community 133 - "studio/layout.tsx"
Cohesion: 0.16
Nodes (9): config, SECURITY_HEADERS, StudioLayout(), Badge(), Icon(), ICONS, StudioNav(), countOpenBugReports() (+1 more)

### Community 134 - "VitalsReporter.tsx"
Cohesion: 0.29
Nodes (8): firstPainting(), flush(), Metric, queue, REPORTED, VitalsReporter(), FIRST_PAINTING_MARK, MUSEUM_START_MARK

### Community 135 - ".webSocketMessage"
Cohesion: 0.44
Nodes (3): attachmentOf(), Room, sendTo()

### Community 136 - "import-hall-assets.mjs"
Cohesion: 0.13
Nodes (11): BASEBOARD, CURTAIN, drop, EXPECTED, manifest, manifestPath, masters, root (+3 more)

### Community 137 - "performance/page.tsx"
Cohesion: 0.27
Nodes (9): dynamic, format(), grade(), METRICS, PAGES, PerformancePage(), RANGES, summarizeVitals() (+1 more)

### Community 139 - "doors/page.tsx"
Cohesion: 0.24
Nodes (10): BugReportsPage(), dateFormat, dynamic, summary(), DoorsPage(), dynamic, SignIn(), Message() (+2 more)

### Community 140 - "react"
Cohesion: 0.06
Nodes (52): openBugReport(), GuideTalk(), fitWidth(), HelpGuide(), HelpGuideProps, POINTER_STEPS, TOUCH_STEPS, MinigameFrame() (+44 more)

### Community 141 - "player-card.ts"
Cohesion: 0.09
Nodes (17): createPlayerCard(), hide(), onPointerDown(), Door, doorOf(), PlayerCard, wallpaperOf(), cozyLevel (+9 more)

### Community 142 - "domain/sketch.ts"
Cohesion: 0.09
Nodes (31): listPieces(), pieceImageUrl(), PieceRow, toPieceDto(), GalleryRow, planSketchRound(), SKETCH_CHOICES, SketchCandidate (+23 more)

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
Cohesion: 0.12
Nodes (28): Loading(), dynamic, Hall(), MuseumPage(), DENSITY_MEDIA, HallPreload(), HallSkeleton(), CoinFound (+20 more)

### Community 147 - "Orchestration contract — you plan, DSH workers execute"
Cohesion: 0.29
Nodes (6): Briefing a worker, Budget hygiene, graphify, Orchestration contract — you plan, DSH workers execute, The worker, When not to delegate

### Community 148 - "tables.ts"
Cohesion: 0.10
Nodes (36): PondCatch, CatchView, debugSpecies(), debugVariant(), GuestRoll, guestTreasure(), rollGuest(), BAIT (+28 more)

### Community 149 - "Tiny Museum v1 · Curator Letters"
Cohesion: 0.17
Nodes (11): Letter 0 · Clean up your room, Letter 1 · Place your first decoration, Letter 2 · Visit the first gallery, Letter 3 · Play a mini-game, Letter 4 · Unlock an outfit or character, Letter 5 · Find the seasonal items, Letter 6 · Unlock the daily calendar, Letter 7 · The cliffhanger and email signup (+3 more)

### Community 150 - "useBackgroundMusic.ts"
Cohesion: 0.12
Nodes (26): BackgroundMusic, clampVolume(), isDocumentHidden(), Options, useBackgroundMusic(), VISIBILITY_EVENTS, EFFECTS, EffectSpec (+18 more)

### Community 151 - "ticket/route.ts"
Cohesion: 0.06
Nodes (49): POST(), ALLOWED, PER_VISITOR, POST(), POST(), POST(), POST(), GET() (+41 more)

### Community 152 - "FakeServer"
Cohesion: 0.18
Nodes (3): FakeServer, SlotState, SlotDef

### Community 153 - "wallet.ts"
Cohesion: 0.07
Nodes (48): member(), now, piece(), randomId(), today, baitOf(), applyClaim(), baitCounts() (+40 more)

### Community 154 - "smoke-html5.mjs"
Cohesion: 0.10
Nodes (16): app, errors, fh, picks, points, server, tap(), toScreen() (+8 more)

### Community 155 - "AtelierKeeps.tsx"
Cohesion: 0.11
Nodes (27): CoinToast(), Toast, Purse(), Stamp(), WalletProvider(), serverSnapshot, useEarnEvents(), useWallet() (+19 more)

### Community 156 - "Walker"
Cohesion: 0.16
Nodes (5): PondPlaceData, FloorPoint, WalkArea, depthOf(), Walker

### Community 157 - "wander.test.ts"
Cohesion: 0.14
Nodes (8): NpcGround, BASE_JOB, context(), L_GROUND, mulberry32(), room(), wantsToMeet(), DEPTH_SPAN

### Community 158 - "ScreenChrome.tsx"
Cohesion: 0.23
Nodes (10): ScreenChrome(), LockableOrientation, lockOrientation(), unlockOrientation(), useBrowserOutOfTheWay(), listeners, subscribe(), useInOwnRoom() (+2 more)

### Community 159 - "Curating the paintings (2026-11-07)"
Cohesion: 0.12
Nodes (15): hang(), 1. The registry and the table, 2. The studio's Location picker, 3. The rooms draw what is placed, 4. Credits, 5. Retiring self-serve artists, Building it, Curating the paintings (2026-11-07) (+7 more)

### Community 160 - "themes.ts"
Cohesion: 0.07
Nodes (29): Catalogue, Data model (core), 1. Items placed against a zone edge fail to save, and the whole draft reverts, 2. One owned item can be placed many times, 3. Any save rejection throws away all unsaved work, 4. Changes made just before leaving are lost, 5. Fish trophies can be claimed without playing, High (+21 more)

### Community 161 - "messages.ts"
Cohesion: 0.36
Nodes (6): checkMessage(), INVISIBLE, MESSAGE_MAX, MessageCheck, normalizeMessage(), hasProfanity()

### Community 162 - "Multiplayer ("other visitors") — plan v2 (Cloudflare)"
Cohesion: 0.10
Nodes (19): 0. Summary, 10. Decisions, 1. Product contract changes (approved 2026-10-31), 2. What already exists that this builds on, 3.1 Generated names (everyone has one), 3. Names, 4. Transport: Cloudflare Durable Objects, 5.1 Emotes (v1) (+11 more)

### Community 163 - "nearby.ts"
Cohesion: 0.18
Nodes (6): createNearby(), Nearby, NearbyReach, RoomSpan, reach, strip

### Community 165 - "paintings/page.tsx"
Cohesion: 0.16
Nodes (18): AnalyticsPage(), dynamic, dynamic, PaintingsPage(), createCodeAction(), deleteCodeAction(), CodeRow, CodesSection() (+10 more)

### Community 166 - "bench.mjs"
Cohesion: 0.21
Nodes (10): all, cat(), HERE, mkInit(), pct(), RUNS, THROTTLE, version (+2 more)

### Community 167 - "npc-sheet.cjs"
Cohesion: 0.31
Nodes (8): CFG, closeEye(), eraseMouth(), inpaint(), sample(), sharp, [src, out, cfgPath], warp()

### Community 168 - "rooms/art.ts"
Cohesion: 0.10
Nodes (21): Assets, AtelierArt, CoinWall, createHiddenCoin(), Spot, AlphaMap, alphaMapFor(), alphaMaps (+13 more)

### Community 169 - "frame-clock.test.ts"
Cohesion: 0.24
Nodes (9): MAX_CATCH_UP_SECONDS, MAX_STEP_SECONDS, movementSteps(), RESTING_TICK_MS, shouldTick(), walker(), isResting(), renderFrame() (+1 more)

### Community 170 - "lib/presence.ts"
Cohesion: 0.11
Nodes (20): Outcome, RemoteVisitor, Connect, connectWebSocket(), fetchTicket, HEARTBEAT_MS, HIDDEN_LIMIT_MS, RETRY_MS (+12 more)

### Community 171 - "Atelier: the dressing mirror, and show-don't-tell keeping"
Cohesion: 0.13
Nodes (14): Atelier: the dressing mirror, and show-don't-tell keeping, Build order, Built (2026-11-20), Decisions (2026-11-19), Follow-ups (2026-11-20), Goal, In the room, Keeping (+6 more)

### Community 172 - "room-places.ts"
Cohesion: 0.05
Nodes (35): HallLayout, CafeLink, FunZoneSign, GiftShopSigns, GuestBoardNotes, LobbySigns, Placards, placeLabel() (+27 more)

### Community 173 - "Other visitors"
Cohesion: 0.29
Nodes (6): How it plays, Other visitors, Privacy, Running it in production, Running it locally, Staying consistent

### Community 174 - "a/[slug]/page.tsx"
Cohesion: 0.31
Nodes (6): ArtistPage(), dynamic, generateMetadata(), GET(), FollowForm(), getArtistPage()

### Community 175 - "ref_node_assert"
Cohesion: 0.11
Nodes (30): defineSlot(), docBytes(), SLOTS, byAtThenKey(), encoded(), latest, mapOf(), maxNumber() (+22 more)

### Community 176 - "visitor-defold"
Cohesion: 0.29
Nodes (6): Build, Layout, Tests, Toolchain (all pinned, downloaded into `toolchain/`, gitignored), visitor-defold, World units

### Community 177 - "visits.ts"
Cohesion: 0.17
Nodes (18): state(), flush(), visibleMs(), VisitState, count(), currentSalts(), DEVICES, loadSalts() (+10 more)

### Community 178 - "ticket.ts"
Cohesion: 0.23
Nodes (12): decoder, encoder, fromBase64Url(), HmacKey, isOwn(), isTicket(), keyFor(), keys (+4 more)

### Community 179 - "protocol.ts"
Cohesion: 0.14
Nodes (23): fetch(), Env, isHome(), isItem(), isName(), isPid(), isSeq(), MAX_HOLDS (+15 more)

### Community 180 - "CrowdPreview.tsx"
Cohesion: 0.24
Nodes (10): CrowdPreviewPage(), CrowdPreview(), draw(), KINDS, Stats, Window, loadKind(), clearRigLayer() (+2 more)

### Community 181 - "flick.ts"
Cohesion: 0.27
Nodes (7): Loading(), AtelierLoading(), revealFloorTransition(), FLICK, flickDirection(), isUpwardFlick(), handlePointerUp()

### Community 182 - "schedule.test.ts"
Cohesion: 0.08
Nodes (22): RESIDENT_IDS, FloorSpot, ROOM_KINDS, ROOMS, NpcRoom, Phase, ResidentState, ROOM_DOORS (+14 more)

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
Cohesion: 0.22
Nodes (7): Environment and coverage, Follow-up coverage, Issue index, Local end-to-end stress test — 2026-11-06, Measured load, Passing checks and interpretation limits, Test data and cleanup

### Community 187 - "createPondRoom"
Cohesion: 0.30
Nodes (14): pathX(), createPondRoom(), approach(), busy(), finishWalk(), goTo(), leave(), move() (+6 more)

### Community 189 - "AssetImage"
Cohesion: 0.24
Nodes (10): coin, CoinFound(), CoinFoundProps, BunnyArtist(), BunnyMood, Pencil(), POSES, AssetImage() (+2 more)

### Community 190 - "HallArranger.tsx"
Cohesion: 0.23
Nodes (9): loadHallArranger(), HallArranger(), HallArrangerProps, HallRoomData, Painting, currentHallOrder(), hallPlacements(), paintingOrder() (+1 more)

### Community 191 - "react"
Cohesion: 0.06
Nodes (37): PresencePreviewPage(), AccountHost(), AccountSheet, NAME_ERRORS, Pending, View, KeepOnOtherDevices(), AccountMode (+29 more)

### Community 192 - "scripts"
Cohesion: 0.14
Nodes (14): scripts, build, db:schema, deploy:backend, dev, dev:presence, dev:web, dev:worker (+6 more)

### Community 193 - "Monets Lily Pond: exploration, UX and multiplayer QA"
Cohesion: 0.29
Nodes (6): Browser and interaction coverage, Changes made from the walkthrough, Monets Lily Pond: exploration, UX and multiplayer QA, Multiplayer and load, Practical limits, Regression checks and cleanup

### Community 194 - "walk"
Cohesion: 0.12
Nodes (19): between(), CAT, Edge, EDGES, runLandingCat(), choosePeeker(), peek(), walk() (+11 more)

### Community 196 - "Low"
Cohesion: 0.17
Nodes (12): 10. Long names run off the name sign, 11. The rooms API skips the stale-tab member check, 12. The bunny is dragged along while you pan in Decorate, 6. Failed saves are nearly invisible, and nothing retries, 7. Two tabs editing the same room overwrite each other, 8. The drawer's card row can't be scrolled on touch screens, Checked and fine, Medium (+4 more)

### Community 197 - "garlandRibbon"
Cohesion: 0.33
Nodes (7): shape(), garlandRibbon(), at(), GarlandShape, Ribbon, sag(), shape

### Community 198 - "next"
Cohesion: 0.06
Nodes (43): Loading(), metadata, PondPage(), loadGameDesktop(), GameDesktop(), GameDesktopProps, Minigame, MinigameId (+35 more)

### Community 199 - "hall/room.ts"
Cohesion: 0.05
Nodes (58): disposeBoards(), plane(), stretchedBoard(), createCafe(), createGalleryDoor(), GALLERY_DOOR, INSET_DOOR_Z, loadGalleryDoor() (+50 more)

### Community 200 - "catalog.ts"
Cohesion: 0.17
Nodes (18): cleanNow(), CatalogItem, CatalogKind, FREE_CHARACTERS, isCatalogItem(), ItemSlot, expected, slots (+10 more)

### Community 202 - "residentsAt"
Cohesion: 0.24
Nodes (12): addGap(), along(), buildStayPlan(), clamp(), doorX(), mix32(), posMod(), residentsAt() (+4 more)

### Community 205 - "createPixelRatioGovernor"
Cohesion: 0.33
Nodes (7): createPixelRatioGovernor(), reset(), stepTo(), PIXEL_RATIO_STEPS, pixelRatioSteps(), Renderer, governor()

### Community 206 - "AccountSheet"
Cohesion: 0.29
Nodes (9): AccountSheet(), continueAnyway(), doSignOut(), runDelete(), runName(), submit(), submitDelete(), submitName() (+1 more)

### Community 207 - "confirm/page.tsx"
Cohesion: 0.33
Nodes (7): ConfirmFollow(), dynamic, dynamic, Unsubscribe(), FollowNotice(), confirmFollow(), unsubscribe()

### Community 209 - "visits/page.tsx"
Cohesion: 0.25
Nodes (10): amount(), duration(), dynamic, LANDMARKS, PAGES, RANGES, share(), VisitsPage() (+2 more)

### Community 212 - "createRemoteVisitors"
Cohesion: 0.24
Nodes (9): createRemoteVisitors(), ensureLayer(), hideSprites(), load(), placeOwn(), show(), showProp(), sprite() (+1 more)

### Community 213 - "Rig"
Cohesion: 0.25
Nodes (3): RigState, Rig, Shown

### Community 214 - "PaintingEditor.tsx"
Cohesion: 0.28
Nodes (7): EditedPainting, isLink(), PaintingEditor(), upload(), Phase, PHASE_LABEL, sha256Hex()

### Community 216 - "xdog.ts"
Cohesion: 0.27
Nodes (7): renderSketch(), blur(), kernel(), toGray(), XDOG_DEFAULTS, xdogInk(), XdogOptions

### Community 217 - "scripts"
Cohesion: 0.25
Nodes (8): scripts, assets:models, assets:pond-path, assets:shopkeeper, build, dev, start, typecheck

### Community 218 - "Low"
Cohesion: 0.25
Nodes (8): 13. Pages that redirect or don't exist answer 200, 14. Error codes reveal which room slugs exist, 15. The name sign slides under the top-right buttons in Decorate, 16. Level-up celebrations can be farmed, 17. No hint of where things are after panning away, 18. Too many items is only discovered by the server, 19. Development-only: page payloads include the full room row, Low

### Community 221 - "RoomSound"
Cohesion: 0.33
Nodes (4): StageOptions, RoomSound, SoundState, EffectName

### Community 223 - "versions.sh"
Cohesion: 0.33
Nodes (3): build-luajit.sh script, fetch-bob.sh script, versions.sh script

### Community 225 - "painting-open"
Cohesion: 0.50
Nodes (4): file, kilobytes, seconds, painting-open

### Community 230 - "icon-basket"
Cohesion: 0.67
Nodes (3): icon-basket, file, vector

### Community 232 - "ref_node_assert"
Cohesion: 0.11
Nodes (17): STAMP_SVG, ATELIER_END_X, ATELIER_ROOMS, COLLECTIONS, ENTRANCE, FormBase, HeadpieceSpot, ROOM_TEMPLATE (+9 more)

### Community 239 - "Sources"
Cohesion: 0.40
Nodes (4): Hall bay sprites (@2x), Hit masks, Sources, Tools

### Community 240 - "hit.lua"
Cohesion: 0.83
Nodes (3): M.load(), M.pick(), M.test()

## Knowledge Gaps
- **5 isolated node(s):** `../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1816 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **35 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `SketchGuess.tsx`, `Walkthrough.tsx`, `VitalsReporter.tsx`, `BugReportSheet.tsx`, `react`, `Test Fakes and Helpers`, `logic.ts`, `room-events.ts`, `Museum.tsx`, `logic.ts`, `shopkeeper.ts`, `progress.ts`, `useBackgroundMusic.ts`, `SoundProvider.tsx`, `AtelierKeeps.tsx`, `studio/page.tsx`, `Web Package Dependencies`, `ScreenChrome.tsx`, `DoorEditor.tsx`, `paintings/page.tsx`, `pond-api.ts`, `npc-layer.ts`, `a/[slug]/page.tsx`, `Water.tsx`, `CrowdPreview.tsx`, `flick.ts`, `app/page.tsx`, `economy/store.ts`, `FishingView.tsx`, `AssetImage`, `HallArranger.tsx`, `next`, `LandingFx`, `PaintingEditor.tsx`, `wardrobe.ts`, `ClosetView.tsx`, `RevealCard.tsx`, `GuestBoard.tsx`, `AtelierKeeps.tsx`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **What connects `../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json` to the rest of the system?**
  _5 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `rooms/types.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.056025369978858354 - nodes in this community are weakly interconnected._
- **Why does `three` connect `stage.ts` to `pond/art.ts`, `join-room.ts`, `hall/room.ts`, `scene/assets.ts`, `rooms/art.ts`, `npc-layer.ts`, `scene.ts`, `cozy.ts`, `hang-tag.ts`, `rig.ts`, `shopkeeper.ts`, `pond/room.ts`, `prepare-models.mjs`, `backdrop.ts`, `atelier.ts`, `ambience.ts`, `Web Package Dependencies`, `wardrobe.ts`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Should `Traversal` be split into smaller, more focused modules?**
  _Cohesion score 0.10338680926916222 - nodes in this community are weakly interconnected._
- **Why does `useSound()` connect `react` to `MuseumStage.tsx`, `SketchGuess.tsx`, `Walkthrough.tsx`, `BugReportSheet.tsx`, `logic.ts`, `room-events.ts`, `Museum.tsx`, `logic.ts`, `progress.ts`, `SoundProvider.tsx`, `AtelierKeeps.tsx`, `pond-api.ts`, `npc-layer.ts`, `a/[slug]/page.tsx`, `FishingView.tsx`, `AssetImage`, `HallArranger.tsx`, `react`, `next`, `LandingFx`, `AccountSheet`, `wardrobe.ts`, `ClosetView.tsx`, `RevealCard.tsx`, `GuestBoard.tsx`, `AtelierKeeps.tsx`?**
  _High betweenness centrality (0.026) - this node is a cross-community bridge._
- **Should `SketchGuess.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.07329462989840348 - nodes in this community are weakly interconnected._