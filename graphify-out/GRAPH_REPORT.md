# Graph Report - tiny-museum  (2026-11-28)

## Corpus Check
- 613 files · ~377,558 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 118 file(s) not represented in the graph (top: .avif 60, .glb 46, .css 7)

## Summary
- 5464 nodes · 14500 edges · 226 communities (197 shown, 29 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 280 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `22d42397`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- rooms/types.ts
- Traversal
- SketchGuess.tsx
- pond-boards.ts
- assetUrl
- round.ts
- floor.ts
- Core Asset Manifest
- scene/assets.ts
- pond-api.ts
- machine.ts
- lobby.ts
- Test Fakes and Helpers
- scene.ts
- cozy.ts
- logic.ts
- room-events.ts
- schedule.ts
- three
- amplify/package.json
- Wardrobe
- prepare-models.mjs
- progress.ts
- core/package.json
- clientIp
- handlers.ts
- app/layout.tsx
- gallery.ts
- ambience.ts
- core/src/index.ts
- Web Package Dependencies
- Gamifying Tiny Museum — genre direction & engagement research
- DoorEditor.tsx
- DecorDrawer.tsx
- risk.ts
- amplify/tsconfig.json
- 5. Customization menu — what other people are doing
- locations.ts
- wallet.ts
- Web TSConfig
- Root Package Manifest
- pond-api.ts
- npc-layer.ts
- actions.ts
- Base TSConfig
- Amplify Build Spec
- createAtelierRoom
- features/economy/index.ts
- Placement
- import-fishing-assets.mjs
- Water.tsx
- Worker Package Manifest
- Public Asset Manifest
- pond/room.ts
- vitals.ts
- compose-atelier.mjs
- AtelierRoom
- import-hall-assets.mjs
- query
- economy/store.ts
- FishingView.tsx
- room.ts
- minimap.ts
- getStorage
- bug-reports.ts
- Sound Effect Assets
- art-cache.ts
- Custom HTTP Headers
- Sharp Layer Package
- SyncStore
- wire.ts
- LandingFx
- Confirmed issues
- epoch.ts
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
- npc-layer.ts
- Asset pipeline: fast loading without losing sharpness
- Guest Board SQL Schema
- Landscape Frame Asset
- ClosetView.tsx
- Bug Reports SQL Schema
- Vitals SQL Schema
- initialize
- snapshot.ts
- wardrobe.ts
- CodesSection.tsx
- Run-Once Schema
- lib/assets.ts
- RevealCard.tsx
- rules.ts
- pondgame/lib/api.ts
- GuestBoard.tsx
- json
- graftCostume
- pedestal.ts
- worker/tsconfig.json
- core/tsconfig.json
- rig.ts
- How to Design for Failures — ByteByteGo Newsletter
- Worker instructions — DSH headless agents
- Backend
- lobby.ts
- Costume gallery doorway
- env.ts
- Fishing forest: painted asset pass
- Audio
- .claude/CLAUDE.md
- The Costume Atelier
- messages.ts
- HangBoard.tsx
- Walkthrough.tsx
- sketchguess/lib/api.ts
- presence/tsconfig.json
- LeaderboardPanel.tsx
- tsconfig.test.json
- lib/presence.ts
- layout.ts
- session.ts
- .webSocketMessage
- import-hall-assets.mjs
- Multiplayer ("other visitors") — plan v2 (Cloudflare)
- infra/jobs.ts
- room-places.ts
- react
- Open rooms and the tip jar (design, 2026-11-21)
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
- SlotDef
- hit.ts
- run.ts
- useMember
- Walker
- wander.test.ts
- ref_node_assert
- Curating the paintings (2026-11-07)
- themes.ts
- stage.ts
- outbox.test.ts
- createHallRoom
- FilesystemStorage
- writeLocal
- Tasks
- Character
- reveal.ts
- AtelierKeeps.tsx
- Conn
- Atelier: the dressing mirror, and show-don't-tell keeping
- personal/room.ts
- CameraRig
- a/[slug]/page.tsx
- ref_node_assert
- AccountSheet
- visits.ts
- ticket.ts
- protocol.ts
- Placement
- nearby.ts
- schedule.test.ts
- Storyline (draft, saved 2026-11-17)
- backdrop.ts
- bake-pond-path.mjs
- formatInteger
- createPondRoom
- draw.py
- perf.ts
- stone-path-bake.ts
- slots/store.ts
- scripts
- Monets Lily Pond: exploration, UX and multiplayer QA
- walk
- createPixelRatioGovernor
- Low
- petals.ts
- defaultStore
- opening.ts
- catalog.ts
- Medium
- atelier.ts
- npcs/README.md
- PondTicker.tsx
- studio/layout.tsx
- AlbumPanel.tsx
- confirm/page.tsx
- Carried
- ScreenChrome.tsx
- PlayerCard
- High
- RemoteVisitors
- Minimap
- PondPanels.tsx
- focus.ts
- npc-sheet.cjs
- HelmShare
- doors.sql
- painting-open
- icon-basket
- bunny-left
- bunny-right
- icon-home
- ticket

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

## Communities (226 total, 29 thin omitted)

### Community 0 - "rooms/types.ts"
Cohesion: 0.06
Nodes (16): Pose, Room, VisitorScenery, RoomOptions, Entry, Arrival, Floor, Interaction (+8 more)

### Community 1 - "Traversal"
Cohesion: 0.08
Nodes (11): JumpPose, clamp(), JUMP_KEYS, fixture(), jump(), Traversal, MAX_CATCH_UP_SECONDS, MAX_STEP_SECONDS (+3 more)

### Community 2 - "SketchGuess.tsx"
Cohesion: 0.11
Nodes (30): bestKeyFor(), BURST, clueUrl(), openingPlan(), Phase, pickAtRandom(), prepareSketchGame(), readDifficulty() (+22 more)

### Community 3 - "pond-boards.ts"
Cohesion: 0.11
Nodes (28): BOARDS, oneOf(), PER_VISITOR, PERIODS, compare(), DexRow, displayName(), FeedRow (+20 more)

### Community 4 - "assetUrl"
Cohesion: 0.14
Nodes (23): AtelierArt, disposeAtelierArt(), ArtByRoom, AtelierArtwork, PersonalArt, ROOM_ART, DoorArt, colorAt() (+15 more)

### Community 5 - "round.ts"
Cohesion: 0.15
Nodes (28): deltaE(), GAMUT_EPSILON, hexToOklab(), inGamut(), linearRgbToOklab(), linearToSrgb(), Oklab, oklabToLinearRgb() (+20 more)

### Community 6 - "floor.ts"
Cohesion: 0.13
Nodes (34): clone(), closestOnSegment(), contains(), cross(), crossVec(), depthAtY(), depthBounds(), depthT() (+26 more)

### Community 7 - "Core Asset Manifest"
Cohesion: 0.05
Nodes (41): artworks, audio, file, megabytes, seconds, sourceName, startedAt, bunny (+33 more)

### Community 8 - "scene/assets.ts"
Cohesion: 0.09
Nodes (40): AssetManifest, assetUrl(), bitmapTexture(), blankImage(), CAFE_CAT_FRAMES, CompressedLoader, elementTexture(), ENTRANCE_FILES (+32 more)

### Community 9 - "pond-api.ts"
Cohesion: 0.18
Nodes (24): keep(), buyPondBait(), claimPondBounty(), errorOf(), exchangePondPearls(), fetchPondBounties(), fetchPondDex(), fetchPondLeaderboard() (+16 more)

### Community 10 - "machine.ts"
Cohesion: 0.12
Nodes (36): CastMeter(), ReelMeter(), armCast(), BITE_WINDOW, biteGap(), CHARGE_PERIOD, chargePower(), createFishingState() (+28 more)

### Community 11 - "lobby.ts"
Cohesion: 0.13
Nodes (15): stretchedBoard(), createGiftShop(), createLobby(), createTreeSparkles(), Lobby, POST_BOX, POST_PANEL, sparklePainted() (+7 more)

### Community 12 - "Test Fakes and Helpers"
Cohesion: 0.12
Nodes (25): deferredFetch(), deviceSlot, FakeEvents, FakeStorage, fixture, fixtureB, fixtureRegistry, fixtureRegistryBoth (+17 more)

### Community 13 - "scene.ts"
Cohesion: 0.05
Nodes (25): MuseumProps, disposeDisplayTexture(), prefersAvif(), HiddenCoin, placeholderTexture(), hallDoorSpans(), HallScene, markFirstPainting() (+17 more)

### Community 14 - "cozy.ts"
Cohesion: 0.06
Nodes (58): alphaCanvas(), ATELIER_PROPS, AtelierImage, atticWindowCanvas(), bareBulbCanvas(), boardsCanvas(), canvasTexture(), ceilingGeometry() (+50 more)

### Community 15 - "logic.ts"
Cohesion: 0.08
Nodes (55): errorReason(), overDrawer(), PersonalRoom(), canPlaceNew(), carriedTo(), carryEnd(), carryMove(), cleanNow() (+47 more)

### Community 16 - "room-events.ts"
Cohesion: 0.05
Nodes (65): ChatButton(), REFUSED, Props, WalkAlone(), appendChatMessage(), CHAT_HISTORY_LIMIT, CHAT_HISTORY_WINDOW_MS, chatHistoryKey() (+57 more)

### Community 17 - "schedule.ts"
Cohesion: 0.07
Nodes (55): addDwellEmotes(), addEmote(), addGap(), addStand(), addWalk(), along(), buildRoomTable(), buildStayPlan() (+47 more)

### Community 18 - "three"
Cohesion: 0.05
Nodes (34): Scenery, CUTS, Mark, ROPE_CUTS, ropeSlices(), sliceOf(), Cafe, CafeMarks (+26 more)

### Community 19 - "amplify/package.json"
Cohesion: 0.08
Nodes (26): amplifyDir, backend, everyMinutes, mediaBucket, missing, repoRoot, REQUIRED, setting() (+18 more)

### Community 21 - "prepare-models.mjs"
Cohesion: 0.09
Nodes (28): paintedCostume(), BODIES, bruce, BRUCE_FIT, BRUCE_PLACE, bunny, CARDIGAN, closedWaist() (+20 more)

### Community 22 - "progress.ts"
Cohesion: 0.09
Nodes (51): latestLetter(), LetterMailbox(), open(), openNext(), LetterMailboxProps, QuestLine(), SERVER_PROGRESS, openCuratorLetter() (+43 more)

### Community 23 - "core/package.json"
Cohesion: 0.06
Nodes (40): dependencies, @aws-sdk/client-s3@^3.1121.0, @aws-sdk/s3-request-presigner@^3.1121.0, bcryptjs@^2.4.3, obscenity@^0.4.6, pg@^8.13.1, sharp@^0.33.5, thumbhash@^0.1.1 (+32 more)

### Community 24 - "clientIp"
Cohesion: 0.09
Nodes (31): POST(), ALLOWED, PER_VISITOR, POST(), POST(), POST(), POST(), GET() (+23 more)

### Community 25 - "handlers.ts"
Cohesion: 0.10
Nodes (30): confirmedFollowers(), handleDerivatives(), handleNotifyFollowers(), handleRenderDisplay(), handleSealEpoch(), renderPieceFrame(), renderPieceSketch(), runJob() (+22 more)

### Community 26 - "app/layout.tsx"
Cohesion: 0.07
Nodes (36): bethEllen, inspiratiq, metadata, notoSans, RootLayout(), sniglet, viewport, BugReportHost() (+28 more)

### Community 27 - "gallery.ts"
Cohesion: 0.14
Nodes (21): listPieces(), pieceImageUrl(), PieceRow, toPieceDto(), deletePiece(), GalleryPiece, GalleryRow, hangPiece() (+13 more)

### Community 28 - "ambience.ts"
Cohesion: 0.12
Nodes (29): blade(), bloom(), BLOOMS, createPondAmbience(), update(), fishTexture(), frond(), FRONT_ROWS (+21 more)

### Community 29 - "core/src/index.ts"
Cohesion: 0.04
Nodes (143): GET(), CatchExtra, clearCatches(), COLUMNS, grantPearls(), insertCatch(), member(), namedMember() (+135 more)

### Community 30 - "Web Package Dependencies"
Cohesion: 0.07
Nodes (33): dependencies, embla-carousel-react@^8.6.0, motion@^13.1.1, next@^15.0.3, react@^19.0.0, swr@^2.5.1, three@^0.169.0, thumbhash@^0.1.1 (+25 more)

### Community 31 - "Gamifying Tiny Museum — genre direction & engagement research"
Cohesion: 0.10
Nodes (19): 0.1 The core experience, 0.2 Systems that make gamification cheap to build, 0.3 Constraints that shape any recommendation, 0. What the game is today (the deep dive), 1.1 The landscape (seven candidates, with verdicts), 1.2 Recommendation: a **cozy gallery life-sim** — "the gallery you live in", 1.3 The five design pillars the genre implies, 1. Genre direction (+11 more)

### Community 32 - "DoorEditor.tsx"
Cohesion: 0.06
Nodes (66): DoorsPage(), dynamic, hallPaintings(), hallDoorSpan(), doorArtUrl(), loadDoorArt(), loadRoomDoorArt(), pending (+58 more)

### Community 33 - "DecorDrawer.tsx"
Cohesion: 0.06
Nodes (52): useWallet(), loadHallArranger(), Door, doorOf(), wallpaperOf(), DecorDrawer, DecorDrawerProps, SLOT_LABELS (+44 more)

### Community 34 - "risk.ts"
Cohesion: 0.18
Nodes (23): WagerPicker(), chooseTier(), stepStake(), WagerPickerProps, chainChipLabel(), chainOffer, clampWagerStake(), formatMultiplier() (+15 more)

### Community 35 - "amplify/tsconfig.json"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, noUnusedLocals, noUnusedParameters, exclude, extends, include (+1 more)

### Community 36 - "5. Customization menu — what other people are doing"
Cohesion: 0.12
Nodes (16): 1. The target: what "Claude Opus 5.5" actually means, 2. Where your harness stands today (live config I read), 3. The honest gap model, 4. Quality levers, ranked by leverage, 5. Customization menu — what other people are doing, 6. Recommended starting kit for *your* profile, 7. What I can apply for you right now (needs your go-ahead), A. Prompt & persona (most common quality customizations) (+8 more)

### Community 37 - "locations.ts"
Cohesion: 0.13
Nodes (32): COLLECTIONS, discardLocation(), hangableOnly(), hasUnpublished(), inUse(), locationStates(), nudgeInRow(), OWNER (+24 more)

### Community 38 - "wallet.ts"
Cohesion: 0.10
Nodes (32): grantPearls(), member(), now, piece(), randomId(), today, baitOf(), applyClaim() (+24 more)

### Community 39 - "Web TSConfig"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib (+11 more)

### Community 40 - "Root Package Manifest"
Cohesion: 0.10
Nodes (22): [, width, height], description, devDependencies, concurrently@^9.1.0, esbuild@^0.24.0, ktx2-encoder@^0.6.0, maxrects-packer@^2.7.3, playwright@^1.63.0 (+14 more)

### Community 41 - "pond-api.ts"
Cohesion: 0.13
Nodes (24): EXCHANGE_DAILY_STAMPS, EXCHANGE_PEARLS_PER_STAMP, fishArt(), formatPercent(), ODDS_BAIT, POND_BAIT, POND_PITY_CERTAIN, POND_PITY_SOFT (+16 more)

### Community 42 - "npc-layer.ts"
Cohesion: 0.19
Nodes (19): createNpcLayer(), createResidentView(), createView(), departedRecently(), draw(), fadeOut(), glyphWidth(), hideAll() (+11 more)

### Community 43 - "actions.ts"
Cohesion: 0.12
Nodes (34): dateFormat, dynamic, GuestBoardPage(), back(), deleteGuestNoteAction(), deletePieceAction(), discardDoorsAction(), discardLocationAction() (+26 more)

### Community 44 - "Base TSConfig"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, lib, module, moduleResolution (+9 more)

### Community 45 - "Amplify Build Spec"
Cohesion: 0.12
Nodes (16): applications, appRoot, backend, frontend, baseDirectory, files, phases, commands (+8 more)

### Community 46 - "createAtelierRoom"
Cohesion: 0.29
Nodes (17): aspectOf(), createAtelierRoom(), buildCollection(), form(), buildEntrance(), buildMirror(), buildRoom(), buildWardrobe() (+9 more)

### Community 47 - "features/economy/index.ts"
Cohesion: 0.12
Nodes (24): CoinToast(), Toast, Purse(), Stamp(), WalletProvider(), serverSnapshot, useEarnEvents(), buildClaim() (+16 more)

### Community 48 - "Placement"
Cohesion: 0.07
Nodes (8): Job, centerYFor(), createDecorController(), targetRise(), DecorController, ScreenBox, HighlightArea, WorkKind

### Community 49 - "import-fishing-assets.mjs"
Cohesion: 0.10
Nodes (12): CANVAS, clear, FONT, FRAME, heights, layout, lossless, manifest (+4 more)

### Community 50 - "Water.tsx"
Cohesion: 0.07
Nodes (49): AmbientShadow, box(), BUCKET, BUCKET_SPOTS, bunnyBox(), easeOut(), FAR_LEFT_STYLES, Glint (+41 more)

### Community 51 - "Worker Package Manifest"
Cohesion: 0.14
Nodes (14): dependencies, @tiny/core@*, exports, ./lambda, @tiny/core, main, name, private (+6 more)

### Community 52 - "Public Asset Manifest"
Cohesion: 0.12
Nodes (15): artworks, bunny, size, floor, size, fonts, icon-no-photos, size (+7 more)

### Community 53 - "pond/room.ts"
Cohesion: 0.08
Nodes (28): SPECIES, PondRoomProps, FAR_LIFT, FAR_SCALE, liftAt(), pathHalfWidth(), pathX(), PondPath (+20 more)

### Community 54 - "vitals.ts"
Cohesion: 0.13
Nodes (18): PER_VISITOR, POST(), dynamic, format(), grade(), METRICS, PAGES, PerformancePage() (+10 more)

### Community 55 - "compose-atelier.mjs"
Cohesion: 0.12
Nodes (10): body, dressLayer, dressWidth, floralWidth, hanger, MANNEQUIN_CANVAS, mask, root (+2 more)

### Community 57 - "import-hall-assets.mjs"
Cohesion: 0.14
Nodes (11): DOOR, DOOR_BACKDROP, drop, FURNITURE, manifest, manifestPath, masters, ORNATE_PAPER (+3 more)

### Community 58 - "query"
Cohesion: 0.07
Nodes (54): AnalyticsPage(), dynamic, submit(), email(), registry, started(), analyticsFor(), AnalyticsSummary (+46 more)

### Community 59 - "economy/store.ts"
Cohesion: 0.10
Nodes (43): CARRY_CAP, carryAdd(), CarryEntry, carryPrune(), carryRemove(), chunk(), ClaimRequest, tzOffsetNow() (+35 more)

### Community 60 - "FishingView.tsx"
Cohesion: 0.13
Nodes (26): CAST_ERRORS, coarsePointer(), FishingView(), initialEasyReel(), isTyping(), LOST, PondGameProps, Toast (+18 more)

### Community 61 - "room.ts"
Cohesion: 0.14
Nodes (30): admitted(), Attachment, farewell(), GHOST_MS, HELLO_TIMEOUT_MS, holdsOf(), homeOf(), MAX_WAITING_PER_IP (+22 more)

### Community 62 - "minimap.ts"
Cohesion: 0.08
Nodes (36): place(), isDoor(), linkedDoor(), createMinimap(), draw(), drawRoom(), floors(), follow() (+28 more)

### Community 63 - "getStorage"
Cohesion: 0.11
Nodes (17): CONTENT_TYPES, GET(), PUT(), ACCEPTED, createAssetFromUpload(), MAX_UPLOAD_BYTES, presignUpload(), registerUpload() (+9 more)

### Community 64 - "bug-reports.ts"
Cohesion: 0.13
Nodes (20): BugReportsPage(), dateFormat, dynamic, summary(), MAX_BUG_CONTACT, MAX_BUG_ERRORS, MAX_BUG_MESSAGE, BugContext (+12 more)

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
Cohesion: 0.17
Nodes (7): encodeStored(), parseStored(), readStored(), removeStored(), writeStored(), SyncStore, upgrade()

### Community 70 - "wire.ts"
Cohesion: 0.14
Nodes (7): INTERPOLATION_DELAY_MS, PEER_TIMEOUT_MS, PeerTable, positionAt(), Sample, look, Peer

### Community 71 - "LandingFx"
Cohesion: 0.20
Nodes (11): glowSprite(), LandingFx(), onClick(), onVisibility(), psst(), spawnMist(), tick(), Mist (+3 more)

### Community 72 - "Confirmed issues"
Cohesion: 0.11
Nodes (18): Confirmed issues, E2E-002 — Valid edge placement rejected through floating-point precision, E2E-003 — One owned prop can be placed multiple times, E2E-004 — Reload before autosave silently loses the latest placement, E2E-005 — Failed save and failed Done have no visible mobile explanation, E2E-006 — Restoring connectivity does not retry a failed draft save, E2E-007 — Keyboard activation cannot place drawer items, E2E-008 — Creating an account from My Room leaves the signed-in user on the sign-in prompt (+10 more)

### Community 73 - "epoch.ts"
Cohesion: 0.21
Nodes (15): GET(), intParam(), GET(), sketchPool, unavailable(), EMPTY, firstSlice(), memo (+7 more)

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
Cohesion: 0.19
Nodes (13): createPresence(), drop(), heartbeat(), maybeSend(), onPageHide(), receive(), scheduleRetry(), send() (+5 more)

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

### Community 85 - "npc-layer.ts"
Cohesion: 0.13
Nodes (22): HallGuide, PROJECTED, BY_ID, CAST, FRAME, IDLE, idleCel(), NPC_WALK_SPEED (+14 more)

### Community 86 - "Asset pipeline: fast loading without losing sharpness"
Cohesion: 0.22
Nodes (8): Asset pipeline: fast loading without losing sharpness, Character rigs and the Costume Atelier, Completed, Ground rules, Phase 1: fingerprinted files at 2x and 3x, Phase 2: texture atlases for the hall sprites, Phase 3: KTX2 (Basis Universal), built and switched off, Phase 4: ThumbHash placeholders for paintings

### Community 87 - "Guest Board SQL Schema"
Cohesion: 0.67
Nodes (3): guest_notes, guest_notes_visible, rate_limits

### Community 88 - "Landscape Frame Asset"
Cohesion: 0.67
Nodes (3): frameLandscape, size, window

### Community 89 - "ClosetView.tsx"
Cohesion: 0.08
Nodes (37): ClosetView(), close(), onKeyDown(), shuffle(), tapMiddle(), wearAt(), LISTS, PLACE (+29 more)

### Community 93 - "initialize"
Cohesion: 0.15
Nodes (24): shouldTick(), createNearby(), createStage(), closeEntry(), enter(), initialize(), aim(), drawFrame() (+16 more)

### Community 94 - "snapshot.ts"
Cohesion: 0.23
Nodes (15): snap(), composeJpeg(), copyCanvas(), grabLayers(), Layer, loadImage(), paint(), px() (+7 more)

### Community 95 - "wardrobe.ts"
Cohesion: 0.08
Nodes (47): AtelierPage(), dynamic, metadata, allowedCharacter(), OwnedSnapshot, owns(), walletReady(), getWalletSnapshot() (+39 more)

### Community 96 - "CodesSection.tsx"
Cohesion: 0.48
Nodes (6): createCodeAction(), deleteCodeAction(), CodeRow, CodesSection(), create(), remove()

### Community 104 - "lib/assets.ts"
Cohesion: 0.07
Nodes (38): Loading(), dynamic, Hall(), MuseumPage(), [BRAND_OWNER, ...BRAND_REST], CurrentlyShowing(), Decor(), dynamic (+30 more)

### Community 105 - "RevealCard.tsx"
Cohesion: 0.10
Nodes (18): CONFETTI_COLORS, ConfettiPiece, makeConfetti(), RevealCard(), TIER_MS, useCountUp(), LostReason, AudioContextClass (+10 more)

### Community 106 - "rules.ts"
Cohesion: 0.15
Nodes (18): localDay(), at(), EXCHANGE_DAILY_STAMPS, EXCHANGE_PEARLS_PER_STAMP, exchangeClaimKey(), GAME_DAILY_CAP, GameId, GAMES (+10 more)

### Community 107 - "pondgame/lib/api.ts"
Cohesion: 0.13
Nodes (33): HudWagerChip, RevealCardProps, buyPondBait(), buyPondNet(), CastOptions, castPond(), chainPondBait(), errorOf() (+25 more)

### Community 108 - "GuestBoard.tsx"
Cohesion: 0.07
Nodes (45): GET(), BoardScreen(), BoardScreenProps, ComposeScreen(), ComposeScreenProps, blankDraft(), GuestBoard(), GuestBoardProps (+37 more)

### Community 109 - "json"
Cohesion: 0.06
Nodes (98): POST(), POST(), GET(), GLOBAL, PER_IP, POST(), POST(), GLOBAL (+90 more)

### Community 110 - "graftCostume"
Cohesion: 0.27
Nodes (14): canvasFit(), compose(), graftCostume(), copyAccessor(), copyMaterial(), copyMesh(), copyTexture(), copyView() (+6 more)

### Community 111 - "pedestal.ts"
Cohesion: 0.12
Nodes (7): HELM_PEDESTAL_FILE, createNotes(), createPedestal(), Notes, Pedestal, PedestalVoice, VOICES

### Community 112 - "worker/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 113 - "core/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 114 - "rig.ts"
Cohesion: 0.04
Nodes (91): CrowdPreviewPage(), RigPreviewPage(), CrowdPreview(), draw(), KINDS, Stats, Window, NEXT (+83 more)

### Community 115 - "How to Design for Failures — ByteByteGo Newsletter"
Cohesion: 0.40
Nodes (4): How to Design for Failures — ByteByteGo Newsletter, Preview, What the article covers, Where the paywall starts

### Community 116 - "Worker instructions — DSH headless agents"
Cohesion: 0.40
Nodes (4): graphify-first codebase navigation, Keep the graph current, Product and design direction, Worker instructions — DSH headless agents

### Community 117 - "Backend"
Cohesion: 0.50
Nodes (3): AWS prerequisites, Backend, Deploying by hand

### Community 118 - "lobby.ts"
Cohesion: 0.08
Nodes (22): disposeBoards(), createCafe(), createGalleryDoor(), GALLERY_DOOR, INSET_DOOR_Z, loadGalleryDoor(), loadGalleryPillar(), loadGalleryPillow() (+14 more)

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

### Community 125 - "messages.ts"
Cohesion: 0.36
Nodes (6): checkMessage(), INVISIBLE, MESSAGE_MAX, MessageCheck, normalizeMessage(), hasProfanity()

### Community 126 - "HangBoard.tsx"
Cohesion: 0.10
Nodes (30): dynamic, HangPage(), dynamic, StudioHome(), dynamic, PaintingsPage(), SignIn(), AtelierFrame() (+22 more)

### Community 127 - "Walkthrough.tsx"
Cohesion: 0.14
Nodes (21): BACKDROP_STYLE, MoreArrow(), NavArrow(), Props, SLIDE, Walkthrough(), XIcon(), decodedFrames (+13 more)

### Community 128 - "sketchguess/lib/api.ts"
Cohesion: 0.23
Nodes (13): sameOriginUrl(), PreparedGame, decodeImage(), fetchBitmap(), fetchRound(), guarded(), LoadedRound, loadInk() (+5 more)

### Community 129 - "presence/tsconfig.json"
Cohesion: 0.29
Nodes (6): compilerOptions, types, exclude, extends, include, ../../tsconfig.base.json

### Community 130 - "LeaderboardPanel.tsx"
Cohesion: 0.21
Nodes (14): PondBoardId, PondBoardPeriod, PondBoardRow, PondLeaderboard, formatCountdown(), nextMondayUtc(), useCountdown(), useNow() (+6 more)

### Community 131 - "tsconfig.test.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 132 - "lib/presence.ts"
Cohesion: 0.07
Nodes (26): PresencePreviewPage(), PresencePreview(), Entry, RemoteVisitor, Connect, fetchTicket, HEARTBEAT_MS, HIDDEN_LIMIT_MS (+18 more)

### Community 133 - "layout.ts"
Cohesion: 0.15
Nodes (12): cafeAfterIndex(), computeLayout(), clear(), placeCafe(), cutRooms(), DoorSpan, HALL_DOOR_FOOT, HallRoomKind (+4 more)

### Community 134 - "session.ts"
Cohesion: 0.10
Nodes (30): roomEditor, GET(), PaintingRow, PER_EDITOR, PUT(), versionOf(), PER_MEMBER, POST() (+22 more)

### Community 135 - ".webSocketMessage"
Cohesion: 0.44
Nodes (3): attachmentOf(), Room, sendTo()

### Community 136 - "import-hall-assets.mjs"
Cohesion: 0.09
Nodes (17): BASEBOARD, CURTAIN, drop, EXPECTED, file(), manifest, manifestPath, masters (+9 more)

### Community 137 - "Multiplayer ("other visitors") — plan v2 (Cloudflare)"
Cohesion: 0.10
Nodes (20): 0. Summary, 10. Decisions, 1. Product contract changes (approved 2026-10-31), 2. What already exists that this builds on, 3.1 Generated names (everyone has one), 3. Names, 4. Transport: Cloudflare Durable Objects, 5.1 Emotes (v1) (+12 more)

### Community 138 - "infra/jobs.ts"
Cohesion: 0.23
Nodes (15): loop(), shutdown(), sleep(), sweepStale(), DrainResult, handler(), repairFrames(), repairUnframed() (+7 more)

### Community 139 - "room-places.ts"
Cohesion: 0.22
Nodes (16): HallLayout, atelierRoomInfo(), atelierX(), copy(), FurniturePlacement, hallCache, hallRoomInfo(), onGround() (+8 more)

### Community 140 - "react"
Cohesion: 0.06
Nodes (49): MuseumLayout(), AccountHost(), AccountSheet, NAME_ERRORS, Pending, View, AccountMode, onOpenAccount() (+41 more)

### Community 141 - "Open rooms and the tip jar (design, 2026-11-21)"
Cohesion: 0.29
Nodes (6): Built (2026-11-21), Decisions, Numbers (first pass, to tune), Open questions, Open rooms and the tip jar (design, 2026-11-21), Story hooks

### Community 142 - "domain/sketch.ts"
Cohesion: 0.12
Nodes (19): EpochRow, getSketchRound(), planSketchRound(), SKETCH_CHOICES, SketchCandidate, SketchRoundPlan, pool, renderSketch() (+11 more)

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
Nodes (50): config, SECURITY_HEADERS, Loading(), Loading(), metadata, PondPage(), CHANGE_SOUND, AtelierLoading() (+42 more)

### Community 147 - "Orchestration contract — you plan, DSH workers execute"
Cohesion: 0.29
Nodes (6): Briefing a worker, Budget hygiene, graphify, Orchestration contract — you plan, DSH workers execute, The worker, When not to delegate

### Community 148 - "tables.ts"
Cohesion: 0.11
Nodes (29): BaitTrayProps, debugSpecies(), debugVariant(), GuestRollOptions, guestTreasure(), rollGuest(), BAIT, BAIT_BY_ID (+21 more)

### Community 149 - "Tiny Museum v1 · Curator Letters"
Cohesion: 0.17
Nodes (11): Letter 0 · Clean up your room, Letter 1 · Place your first decoration, Letter 2 · Visit the first gallery, Letter 3 · Play a mini-game, Letter 4 · Unlock an outfit or character, Letter 5 · Find the seasonal items, Letter 6 · Unlock the daily calendar, Letter 7 · The cliffhanger and email signup (+3 more)

### Community 150 - "useBackgroundMusic.ts"
Cohesion: 0.11
Nodes (27): BackgroundMusic, clampVolume(), isDocumentHidden(), Options, useBackgroundMusic(), VISIBILITY_EVENTS, EFFECTS, EffectSpec (+19 more)

### Community 151 - "ticket/route.ts"
Cohesion: 0.10
Nodes (31): GET(), PER_MEMBER, PUT(), PER_IP, POST(), presenceUrl(), Code, How it plays (+23 more)

### Community 152 - "SlotDef"
Cohesion: 0.13
Nodes (6): FakeServer, SlotState, serverSnapshot(), serverSnapshots, SlotDef, slotDef()

### Community 153 - "hit.ts"
Cohesion: 0.15
Nodes (15): Assets, CoinWall, createHiddenCoin(), Spot, AlphaMap, alphaMapFor(), alphaMaps, buildAlphaMap() (+7 more)

### Community 154 - "run.ts"
Cohesion: 0.20
Nodes (7): admin, childEnv, client, database, fresh, migrations, target

### Community 155 - "useMember"
Cohesion: 0.18
Nodes (3): KeepOnOtherDevices(), Probe(), useMember

### Community 156 - "Walker"
Cohesion: 0.13
Nodes (13): PondPlaceData, FloorPoint, WalkArea, water, depthAtLift(), PROP_DEPTH, MAX_DEPTH, PICTURE (+5 more)

### Community 157 - "wander.test.ts"
Cohesion: 0.16
Nodes (11): Job, Place, WalkState, BASE_JOB, context(), L_GROUND, mulberry32(), room() (+3 more)

### Community 158 - "ref_node_assert"
Cohesion: 0.15
Nodes (6): Options, bow, cardigan, dress, SlotHandle, valid

### Community 159 - "Curating the paintings (2026-11-07)"
Cohesion: 0.12
Nodes (15): hang(), 1. The registry and the table, 2. The studio's Location picker, 3. The rooms draw what is placed, 4. Credits, 5. Retiring self-serve artists, Building it, Curating the paintings (2026-11-07) (+7 more)

### Community 160 - "themes.ts"
Cohesion: 0.06
Nodes (44): Catalogue, Data model (core), artist(), member(), piece(), randomId(), personalRoomFor(), publish() (+36 more)

### Community 161 - "stage.ts"
Cohesion: 0.08
Nodes (17): CharacterSprites, RoomArt, boundedCameraX(), FLICK, flickDirection(), isUpwardFlick(), handlePointerUp(), JOINED_REACH (+9 more)

### Community 162 - "outbox.test.ts"
Cohesion: 0.27
Nodes (12): OUTBOX_CAP, outboxAdd(), outboxDue(), OutboxEntry, outboxFail(), outboxRemove(), RETRY_BASE_MS, RETRY_MAX_MS (+4 more)

### Community 163 - "createHallRoom"
Cohesion: 0.12
Nodes (28): earn(), emit(), emitEarned(), maybeInvite(), writeSession(), doorDefs(), doorsOf(), setMuseumDoors() (+20 more)

### Community 165 - "writeLocal"
Cohesion: 0.38
Nodes (9): undoAdminUnlock(), saveIfHigher(), AdminTools(), restartInCloset(), turnOff(), turnOn(), startOverInCloset(), readLocal() (+1 more)

### Community 166 - "Tasks"
Cohesion: 0.13
Nodes (13): Decisions (2026-11-05), Design for Phases 5–7 (2026-11-05), Follow-ups after Phases 4–7, Personal room polish (2026-11-05), Phase 3: one persistent stage, Phase 5: themes, zones and arrangements, Phase 6: decorating mode, Phase 7: personal rooms (+5 more)

### Community 167 - "Character"
Cohesion: 0.13
Nodes (6): Character, hop(), Options, StageContextValue, Grab, Stage

### Community 168 - "reveal.ts"
Cohesion: 0.17
Nodes (9): PlaceInfo, InkMap, planGame(), ROUND_SPREAD, createReveal(), compose(), PENCIL, SketchReveal (+1 more)

### Community 169 - "AtelierKeeps.tsx"
Cohesion: 0.27
Nodes (13): buy(), AtelierKeeps(), flash(), keep(), onKey(), press(), release(), labelOf() (+5 more)

### Community 170 - "Conn"
Cohesion: 0.27
Nodes (5): send(), connectWebSocket(), SocketHandlers, Conn, message()

### Community 171 - "Atelier: the dressing mirror, and show-don't-tell keeping"
Cohesion: 0.13
Nodes (14): Atelier: the dressing mirror, and show-don't-tell keeping, Build order, Built (2026-11-20), Decisions (2026-11-19), Follow-ups (2026-11-20), Goal, In the room, Keeping (+6 more)

### Community 172 - "personal/room.ts"
Cohesion: 0.08
Nodes (29): createPersonalRoom(), light(), shade(), showArrangement(), signFilter(), DOOR_SIGN, gloomFor(), lightOf() (+21 more)

### Community 173 - "CameraRig"
Cohesion: 0.21
Nodes (6): coverFloorTransition(), CameraRig, createRoomPassage(), fixture(), Runtime, Phase 1: stage + atelier

### Community 174 - "a/[slug]/page.tsx"
Cohesion: 0.33
Nodes (6): ArtistPage(), dynamic, generateMetadata(), GET(), FollowForm(), getArtistPage()

### Community 175 - "ref_node_assert"
Cohesion: 0.11
Nodes (34): fixtureRegistry, defineSlot(), docBytes(), SLOTS, byAtThenKey(), encoded(), latest, mapOf() (+26 more)

### Community 176 - "AccountSheet"
Cohesion: 0.39
Nodes (7): AccountSheet(), continueAnyway(), doSignOut(), runDelete(), runName(), submitDelete(), submitName()

### Community 177 - "visits.ts"
Cohesion: 0.10
Nodes (31): state(), PER_VISITOR, POST(), amount(), duration(), dynamic, LANDMARKS, PAGES (+23 more)

### Community 178 - "ticket.ts"
Cohesion: 0.22
Nodes (13): isCatalogItem(), decoder, encoder, fromBase64Url(), HmacKey, isOwn(), isTicket(), keyFor() (+5 more)

### Community 179 - "protocol.ts"
Cohesion: 0.17
Nodes (20): fetch(), Env, isHome(), isItem(), isName(), isPid(), isSeq(), MAX_HOLDS (+12 more)

### Community 180 - "Placement"
Cohesion: 0.05
Nodes (18): Carry, PersonalRoomProps, DecorLive, CozyBackdrop, GhostOptions, PlacementLayer, PlacementTheme, Admin mode (gamma) (+10 more)

### Community 181 - "nearby.ts"
Cohesion: 0.18
Nodes (5): Nearby, NearbyReach, RoomSpan, reach, strip

### Community 182 - "schedule.test.ts"
Cohesion: 0.07
Nodes (26): RESIDENT_IDS, FloorSpot, JOBS, NpcGround, PlaceKind, ROOM_KINDS, ROOMS, PlaceInput (+18 more)

### Community 183 - "Storyline (draft, saved 2026-11-17)"
Cohesion: 0.15
Nodes (12): Arc (soft, no fail state), Built so far, How it ties to what exists, Locked (2026-11-21, the owner), Next tasks (when picked up), Open questions, Premise, Revision (2026-11-21, the owner) (+4 more)

### Community 184 - "backdrop.ts"
Cohesion: 0.11
Nodes (20): shape(), createHallAmbience(), finish(), glowTexture(), HallAmbience, mulberry(), painted(), vignetteTexture() (+12 more)

### Community 185 - "bake-pond-path.mjs"
Cohesion: 0.21
Nodes (7): blank(), manifest, manifestPath, ORIGINAL_SOURCE, originalPath(), root, softened()

### Community 186 - "formatInteger"
Cohesion: 0.38
Nodes (12): refreshWalletNow(), fetchPondState(), formatInteger(), formatOdds(), setPondState(), claim(), BaitShop(), buy() (+4 more)

### Community 187 - "createPondRoom"
Cohesion: 0.32
Nodes (13): createPondRoom(), approach(), busy(), finishWalk(), goTo(), leave(), move(), nearest() (+5 more)

### Community 189 - "perf.ts"
Cohesion: 0.22
Nodes (5): createPerfMeter(), snapshot(), isEnabled(), PerfMeter, PerfSnapshot

### Community 190 - "stone-path-bake.ts"
Cohesion: 0.31
Nodes (8): bakeStonePath(), blank(), softened(), STONE_LIGHT, STONE_SHADE, TUFT, warmUp(), yieldToMain()

### Community 191 - "slots/store.ts"
Cohesion: 0.14
Nodes (17): ANON_PREFIX, anonKey(), deviceKey(), isMemberSlotKey(), listKeys(), MEMBER_KEY, memberKey(), memberPrefix() (+9 more)

### Community 192 - "scripts"
Cohesion: 0.14
Nodes (14): scripts, build, db:schema, deploy:backend, dev, dev:presence, dev:web, dev:worker (+6 more)

### Community 193 - "Monets Lily Pond: exploration, UX and multiplayer QA"
Cohesion: 0.29
Nodes (6): Browser and interaction coverage, Changes made from the walkthrough, Monets Lily Pond: exploration, UX and multiplayer QA, Multiplayer and load, Practical limits, Regression checks and cleanup

### Community 194 - "walk"
Cohesion: 0.09
Nodes (24): between(), CAT, Edge, EDGES, runLandingCat(), choosePeeker(), peek(), walk() (+16 more)

### Community 195 - "createPixelRatioGovernor"
Cohesion: 0.33
Nodes (7): createPixelRatioGovernor(), reset(), stepTo(), PIXEL_RATIO_STEPS, pixelRatioSteps(), Renderer, governor()

### Community 196 - "Low"
Cohesion: 0.09
Nodes (20): 13. Pages that redirect or don't exist answer 200, 14. Error codes reveal which room slugs exist, 15. The name sign slides under the top-right buttons in Decorate, 16. Level-up celebrations can be farmed, 17. No hint of where things are after panning away, 18. Too many items is only discovered by the server, 19. Development-only: page payloads include the full room row, Checked and fine (+12 more)

### Community 197 - "petals.ts"
Cohesion: 0.24
Nodes (6): createDoorPetals(), DoorPetals, mulberry(), Petal, petalTexture(), PondDoor

### Community 198 - "defaultStore"
Cohesion: 0.20
Nodes (17): PondStateView, PondTier, ensurePondStateStarted(), getPondStateSnapshot(), GUEST, listeners, LOADING, PondStateSnapshot (+9 more)

### Community 199 - "opening.ts"
Cohesion: 0.43
Nodes (5): COLD_DOOR_HOLD_MS, hallIsReady(), Opening, OPENING_MAX_WAIT_MS, at()

### Community 200 - "catalog.ts"
Cohesion: 0.31
Nodes (7): CatalogItem, CatalogKind, FREE_CHARACTERS, ITEMS, ItemSlot, expected, slots

### Community 201 - "Medium"
Cohesion: 0.29
Nodes (7): 10. Long names run off the name sign, 11. The rooms API skips the stale-tab member check, 12. The bunny is dragged along while you pan in Decorate, 6. Failed saves are nearly invisible, and nothing retries, 7. Two tabs editing the same room overwrite each other, 8. The drawer's card row can't be scrolled on touch screens, Medium

### Community 202 - "atelier.ts"
Cohesion: 0.05
Nodes (35): Work, AtelierActions, AtelierDoor, AtelierImage, BuiltRoom, Cardigan, CARDIGAN_NAMES, CHARACTER_NAMES (+27 more)

### Community 204 - "PondTicker.tsx"
Cohesion: 0.36
Nodes (9): fetchPondFeed(), PondFeedItem, catchLabel(), formatSizeCm(), speciesTier(), isGolden(), PondTicker(), load() (+1 more)

### Community 205 - "studio/layout.tsx"
Cohesion: 0.36
Nodes (6): StudioLayout(), Badge(), Icon(), ICONS, StudioNav(), countOpenBugReports()

### Community 206 - "AlbumPanel.tsx"
Cohesion: 0.39
Nodes (6): AlbumPanel(), remove(), CameraView, openCamera(), deletePondPhoto(), PondPhoto

### Community 207 - "confirm/page.tsx"
Cohesion: 0.33
Nodes (7): ConfirmFollow(), dynamic, dynamic, Unsubscribe(), FollowNotice(), confirmFollow(), unsubscribe()

### Community 209 - "ScreenChrome.tsx"
Cohesion: 0.27
Nodes (7): react-dom@^19.0.0, ScreenChrome(), useBrowserOutOfTheWay(), listeners, subscribe(), useInOwnRoom(), react-dom

### Community 211 - "High"
Cohesion: 0.33
Nodes (6): 1. Items placed against a zone edge fail to save, and the whole draft reverts, 2. One owned item can be placed many times, 3. Any save rejection throws away all unsaved work, 4. Changes made just before leaving are lost, 5. Fish trophies can be claimed without playing, High

### Community 214 - "PondPanels.tsx"
Cohesion: 0.06
Nodes (40): BaitTray(), Hud(), HudProps, GLYPHS, PearlIcon(), POND_CRIMSON, PondIcon(), PondIconName (+32 more)

### Community 216 - "npc-sheet.cjs"
Cohesion: 0.31
Nodes (8): CFG, closeEye(), eraseMouth(), inpaint(), sample(), sharp, [src, out, cfgPath], warp()

### Community 225 - "painting-open"
Cohesion: 0.50
Nodes (4): file, kilobytes, seconds, painting-open

### Community 230 - "icon-basket"
Cohesion: 0.67
Nodes (3): icon-basket, file, vector

## Knowledge Gaps
- **5 isolated node(s):** `../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1737 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **29 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `LeaderboardPanel.tsx`, `SketchGuess.tsx`, `lib/presence.ts`, `pond-api.ts`, `Test Fakes and Helpers`, `logic.ts`, `room-events.ts`, `Museum.tsx`, `progress.ts`, `useBackgroundMusic.ts`, `SlotDef`, `app/layout.tsx`, `Web Package Dependencies`, `DoorEditor.tsx`, `DecorDrawer.tsx`, `risk.ts`, `writeLocal`, `AtelierKeeps.tsx`, `pond-api.ts`, `features/economy/index.ts`, `Water.tsx`, `FishingView.tsx`, `slots/store.ts`, `defaultStore`, `LandingFx`, `PondTicker.tsx`, `AlbumPanel.tsx`, `ScreenChrome.tsx`, `PondPanels.tsx`, `ClosetView.tsx`, `CodesSection.tsx`, `lib/assets.ts`, `RevealCard.tsx`, `GuestBoard.tsx`, `rig.ts`, `HangBoard.tsx`, `Walkthrough.tsx`?**
  _High betweenness centrality (0.077) - this node is a cross-community bridge._
- **What connects `../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json` to the rest of the system?**
  _5 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `rooms/types.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.057971014492753624 - nodes in this community are weakly interconnected._
- **Why does `useSound()` connect `react` to `LeaderboardPanel.tsx`, `SketchGuess.tsx`, `logic.ts`, `room-events.ts`, `Museum.tsx`, `progress.ts`, `app/layout.tsx`, `DecorDrawer.tsx`, `risk.ts`, `AtelierKeeps.tsx`, `pond-api.ts`, `a/[slug]/page.tsx`, `features/economy/index.ts`, `AccountSheet`, `formatInteger`, `FishingView.tsx`, `LandingFx`, `AlbumPanel.tsx`, `PondPanels.tsx`, `ClosetView.tsx`, `wardrobe.ts`, `lib/assets.ts`, `GuestBoard.tsx`, `Walkthrough.tsx`?**
  _High betweenness centrality (0.037) - this node is a cross-community bridge._
- **Should `Traversal` be split into smaller, more focused modules?**
  _Cohesion score 0.08084163898117387 - nodes in this community are weakly interconnected._
- **Why does `defaultStore()` connect `defaultStore` to `session.ts`, `pond-api.ts`, `react`, `logic.ts`, `room-events.ts`, `three`, `progress.ts`, `SlotDef`, `useMember`, `stage.ts`, `createHallRoom`, `writeLocal`, `pond/room.ts`, `createPondRoom`, `economy/store.ts`, `slots/store.ts`, `SyncStore`, `initialize`, `wardrobe.ts`, `pondgame/lib/api.ts`, `rig.ts`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Should `SketchGuess.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.11051693404634581 - nodes in this community are weakly interconnected._