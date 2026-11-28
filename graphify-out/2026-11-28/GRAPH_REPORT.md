# Graph Report - tiny-museum  (2026-11-28)

## Corpus Check
- 613 files · ~377,970 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 118 file(s) not represented in the graph (top: .avif 60, .glb 46, .css 7)

## Summary
- 5469 nodes · 14514 edges · 236 communities (201 shown, 35 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 280 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `ada81851`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- stage.ts
- Traversal
- SketchGuess.tsx
- pond-boards.ts
- assetUrl
- round.ts
- floor.ts
- Core Asset Manifest
- scene/assets.ts
- BugReportSheet.tsx
- machine.ts
- Lobby
- Test Fakes and Helpers
- scene.ts
- cozy.ts
- logic.ts
- room-events.ts
- schedule.ts
- three
- amplify/package.json
- Item
- prepare-models.mjs
- progress.ts
- core/package.json
- domain/guestboard.ts
- handlers.ts
- app/layout.tsx
- gallery.ts
- ambience.ts
- core/src/index.ts
- Web Package Dependencies
- Gamifying Tiny Museum — genre direction & engagement research
- DoorEditor.tsx
- pond-api.ts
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
- remote-visitors.ts
- Placement
- import-fishing-assets.mjs
- Water.tsx
- Worker Package Manifest
- Public Asset Manifest
- pond/room.ts
- shopkeeper.ts
- compose-atelier.mjs
- AtelierRoom
- lib/assets.ts
- query
- economy/store.ts
- FishingView.tsx
- room.ts
- minimap.ts
- getStorage
- bugs/page.tsx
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
- LeaderboardPanel.tsx
- Run-Once Schema
- exports
- RevealCard.tsx
- chat-history.ts
- pondgame/lib/api.ts
- GuestBoard.tsx
- json
- graftCostume
- Notes
- worker/tsconfig.json
- core/tsconfig.json
- rig.ts
- How to Design for Failures — ByteByteGo Newsletter
- Worker instructions — DSH headless agents
- Backend
- createPersonalRoom
- Costume gallery doorway
- env.ts
- Fishing forest: painted asset pass
- Audio
- .claude/CLAUDE.md
- The Costume Atelier
- messages.ts
- paintings/page.tsx
- Walkthrough.tsx
- sketchguess/lib/api.ts
- presence/tsconfig.json
- createPlacementLayer
- tsconfig.test.json
- lib/presence.ts
- rooms/art.ts
- session.ts
- .webSocketMessage
- import-hall-assets.mjs
- ScreenChrome.tsx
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
- FakeServer
- pond-photos.ts
- run.ts
- AtelierKeeps.tsx
- Walker
- wander.test.ts
- next
- Curating the paintings (2026-11-07)
- themes.ts
- names.ts
- app/page.tsx
- ticket/route.ts
- FilesystemStorage
- CrowdPreview.tsx
- tab-turn.ts
- plan.ts
- reveal.ts
- share.ts
- Conn
- Atelier: the dressing mirror, and show-don't-tell keeping
- personal/room.ts
- Other visitors
- a/[slug]/page.tsx
- ref_node_assert
- join-room.ts
- visits.ts
- ticket.ts
- protocol.ts
- Placement
- nearby.ts
- schedule.test.ts
- Storyline (draft, saved 2026-11-17)
- backdrop.ts
- bake-pond-path.mjs
- Local end-to-end stress test — 2026-11-06
- createPondRoom
- draw.py
- createRemoteVisitors
- dependencies
- lib/slots/index.ts
- scripts
- Monets Lily Pond: exploration, UX and multiplayer QA
- walk
- createPixelRatioGovernor
- Low
- ArtCache
- PondPanels.tsx
- hall/room.ts
- catalog.ts
- Medium
- atelier.ts
- npcs/README.md
- createStage
- studio/layout.tsx
- AccountSheet
- confirm/page.tsx
- BunnyArtist.tsx
- Your Room: a room you can freely furnish
- mail.ts
- createCharacter
- CodesSection.tsx
- bake-shopkeeper.mjs
- PondRulesProps
- focus.ts
- npc-sheet.cjs
- ktx2-atlases.mjs
- 4. Transport: Cloudflare Durable Objects
- doors.sql
- reel-report.ts
- PlayerCard
- createDecorController
- mutation-guard.ts
- painting-open
- HelmShare
- TreeSparkles
- LiveReflection
- boundedCameraX
- icon-basket
- PondControl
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
- `E2E-009 — Room mutations ignore stale account identity` --references--> `memberFromRequest()`  [INFERRED]
  docs/testing/local-e2e-stress-2026-11-06.md → apps/web/src/shared/lib/member-route.ts
- `Where things stand` --references--> `sealEpoch()`  [INFERRED]
  docs/curation-plan.md → packages/core/src/domain/epoch.ts
- `19. Development-only: page payloads include the full room row` --references--> `getRoom()`  [INFERRED]
  docs/personal-room-issues.md → packages/core/src/domain/rooms.ts
- `Server` --references--> `readPondTicket()`  [INFERRED]
  docs/pond-rework.md → packages/core/src/economy/pond.ts

## Import Cycles
- None detected.

## Communities (236 total, 35 thin omitted)

### Community 0 - "stage.ts"
Cohesion: 0.03
Nodes (49): coverFloorTransition(), CameraRig, createRoomPassage(), fixture(), Options, Pose, VisitorScenery, RoomOptions (+41 more)

### Community 1 - "Traversal"
Cohesion: 0.08
Nodes (11): JumpPose, clamp(), fixture(), jump(), Traversal, MAX_CATCH_UP_SECONDS, MAX_STEP_SECONDS, movementSteps() (+3 more)

### Community 2 - "SketchGuess.tsx"
Cohesion: 0.14
Nodes (23): bestKeyFor(), BURST, clueUrl(), Phase, pickAtRandom(), readDifficulty(), readMode(), SketchGuess() (+15 more)

### Community 3 - "pond-boards.ts"
Cohesion: 0.13
Nodes (21): BOARDS, GET(), oneOf(), PER_VISITOR, PERIODS, compare(), DexRow, displayName() (+13 more)

### Community 4 - "assetUrl"
Cohesion: 0.14
Nodes (21): ArtByRoom, colorAt(), decoded(), EDGE_BAND, EDGE_BANDS, EDGE_OVERLAP, edgeTexture(), imageOf() (+13 more)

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
Cohesion: 0.06
Nodes (52): AssetManifest, assetUrl(), bitmapTexture(), blankImage(), CAFE_CAT_FRAMES, CharacterSprites, CompressedLoader, elementTexture() (+44 more)

### Community 9 - "BugReportSheet.tsx"
Cohesion: 0.27
Nodes (11): BugReportHost(), BugReportSheet, BugReportSheet(), Status, collectContext(), inAppBrowser(), onOpenBugReport(), recentErrors (+3 more)

### Community 10 - "machine.ts"
Cohesion: 0.12
Nodes (37): FishingView(), CastMeter(), ReelMeter(), armCast(), BITE_WINDOW, biteGap(), CHARGE_PERIOD, chargePower() (+29 more)

### Community 12 - "Test Fakes and Helpers"
Cohesion: 0.10
Nodes (28): deferredFetch(), deviceSlot, FakeEvents, FakeStorage, fixture, fixtureB, fixtureRegistry, fixtureRegistryBoth (+20 more)

### Community 13 - "scene.ts"
Cohesion: 0.04
Nodes (26): disposeDisplayTexture(), prefersAvif(), HiddenCoin, Helm, createNotes(), createPedestal(), Pedestal, PedestalVoice (+18 more)

### Community 14 - "cozy.ts"
Cohesion: 0.06
Nodes (59): alphaCanvas(), ATELIER_PROPS, AtelierImage, atticWindowCanvas(), bareBulbCanvas(), boardsCanvas(), canvasTexture(), ceilingGeometry() (+51 more)

### Community 15 - "logic.ts"
Cohesion: 0.05
Nodes (84): errorReason(), overDrawer(), PersonalRoom(), canPlaceNew(), carriedTo(), carryEnd(), carryMove(), finishJob() (+76 more)

### Community 16 - "room-events.ts"
Cohesion: 0.16
Nodes (29): ChatButton(), REFUSED, useVisibleStrip(), Props, WalkAlone(), getChatHistory(), getPeople(), hasRoom() (+21 more)

### Community 17 - "schedule.ts"
Cohesion: 0.07
Nodes (56): addDwellEmotes(), addEmote(), addGap(), addStand(), addWalk(), along(), buildRoomTable(), buildStayPlan() (+48 more)

### Community 18 - "three"
Cohesion: 0.08
Nodes (49): Assets, Scenery, CUTS, disposeBoards(), Mark, plane(), ROPE_CUTS, ropeSlices() (+41 more)

### Community 19 - "amplify/package.json"
Cohesion: 0.08
Nodes (26): amplifyDir, backend, everyMinutes, mediaBucket, missing, repoRoot, REQUIRED, setting() (+18 more)

### Community 20 - "Item"
Cohesion: 0.14
Nodes (3): Room, Presence, Item

### Community 21 - "prepare-models.mjs"
Cohesion: 0.09
Nodes (28): paintedCostume(), BODIES, bruce, BRUCE_FIT, BRUCE_PLACE, bunny, CARDIGAN, closedWaist() (+20 more)

### Community 22 - "progress.ts"
Cohesion: 0.09
Nodes (51): latestLetter(), LetterMailbox(), open(), openNext(), LetterMailboxProps, QuestLine(), SERVER_PROGRESS, openCuratorLetter() (+43 more)

### Community 23 - "core/package.json"
Cohesion: 0.16
Nodes (13): devDependencies, @types/bcryptjs@^2.4.6, @types/pg@^8.11.10, main, name, private, scripts, typecheck (+5 more)

### Community 24 - "domain/guestboard.ts"
Cohesion: 0.10
Nodes (28): POST(), POST(), rateLimitedResponse(), rejectedResponse(), MAX_BUG_CONTACT, MAX_BUG_ERRORS, MAX_BUG_MESSAGE, BugReport (+20 more)

### Community 25 - "handlers.ts"
Cohesion: 0.10
Nodes (29): confirmedFollowers(), handleDerivatives(), handleNotifyFollowers(), handleRenderDisplay(), handleSealEpoch(), renderPieceFrame(), renderPieceSketch(), Job (+21 more)

### Community 26 - "app/layout.tsx"
Cohesion: 0.08
Nodes (26): bethEllen, inspiratiq, metadata, notoSans, RootLayout(), sniglet, viewport, AccountHost() (+18 more)

### Community 27 - "gallery.ts"
Cohesion: 0.14
Nodes (21): listPieces(), pieceImageUrl(), PieceRow, toPieceDto(), deletePiece(), GalleryPiece, GalleryRow, hangPiece() (+13 more)

### Community 28 - "ambience.ts"
Cohesion: 0.12
Nodes (29): blade(), bloom(), BLOOMS, createPondAmbience(), update(), fishTexture(), frond(), FRONT_ROWS (+21 more)

### Community 29 - "core/src/index.ts"
Cohesion: 0.04
Nodes (137): GET(), addBait(), PondBoardMe, PondBoardRow, PondFeedItem, Rep, bountyCatches(), BountyCatchRow (+129 more)

### Community 30 - "Web Package Dependencies"
Cohesion: 0.07
Nodes (34): dependencies, embla-carousel-react@^8.6.0, motion@^13.1.1, next@^15.0.3, react@^19.0.0, react-dom@^19.0.0, swr@^2.5.1, three@^0.169.0 (+26 more)

### Community 31 - "Gamifying Tiny Museum — genre direction & engagement research"
Cohesion: 0.10
Nodes (19): 0.1 The core experience, 0.2 Systems that make gamification cheap to build, 0.3 Constraints that shape any recommendation, 0. What the game is today (the deep dive), 1.1 The landscape (seven candidates, with verdicts), 1.2 Recommendation: a **cozy gallery life-sim** — "the gallery you live in", 1.3 The five design pillars the genre implies, 1. Genre direction (+11 more)

### Community 32 - "DoorEditor.tsx"
Cohesion: 0.07
Nodes (54): doorArtUrl(), loadDoorArt(), loadRoomDoorArt(), pending, setMuseumDoors(), MuseumDoors(), DoorEditor(), add() (+46 more)

### Community 33 - "pond-api.ts"
Cohesion: 0.10
Nodes (43): AlbumPanel(), remove(), CameraView, openCamera(), keep(), buyPondBait(), claimPondBounty(), deletePondPhoto() (+35 more)

### Community 34 - "risk.ts"
Cohesion: 0.14
Nodes (27): Hud(), HudProps, HudWagerChip, WagerPicker(), chooseTier(), stepStake(), WagerPickerProps, chainChipLabel() (+19 more)

### Community 35 - "amplify/tsconfig.json"
Cohesion: 0.20
Nodes (9): compilerOptions, module, moduleResolution, noUnusedLocals, noUnusedParameters, exclude, extends, include (+1 more)

### Community 36 - "5. Customization menu — what other people are doing"
Cohesion: 0.12
Nodes (16): 1. The target: what "Claude Opus 5.5" actually means, 2. Where your harness stands today (live config I read), 3. The honest gap model, 4. Quality levers, ranked by leverage, 5. Customization menu — what other people are doing, 6. Recommended starting kit for *your* profile, 7. What I can apply for you right now (needs your go-ahead), A. Prompt & persona (most common quality customizations) (+8 more)

### Community 37 - "locations.ts"
Cohesion: 0.16
Nodes (27): discardLocation(), hangableOnly(), hasUnpublished(), inUse(), locationStates(), nudgeInRow(), OWNER, placePainting() (+19 more)

### Community 38 - "wallet.ts"
Cohesion: 0.07
Nodes (45): grantPearls(), member(), now, piece(), randomId(), today, baitOf(), applyClaim() (+37 more)

### Community 39 - "Web TSConfig"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib (+11 more)

### Community 40 - "Root Package Manifest"
Cohesion: 0.10
Nodes (22): [, width, height], description, devDependencies, concurrently@^9.1.0, esbuild@^0.24.0, ktx2-encoder@^0.6.0, maxrects-packer@^2.7.3, playwright@^1.63.0 (+14 more)

### Community 41 - "pond-api.ts"
Cohesion: 0.07
Nodes (51): refreshWalletNow(), GLYPHS, PearlIcon(), POND_CRIMSON, PondIconName, PondBounties, EXCHANGE_DAILY_STAMPS, EXCHANGE_PEARLS_PER_STAMP (+43 more)

### Community 42 - "npc-layer.ts"
Cohesion: 0.18
Nodes (21): castMember(), createNpcLayer(), createResidentView(), createView(), departedRecently(), draw(), fadeOut(), glyphWidth() (+13 more)

### Community 43 - "actions.ts"
Cohesion: 0.13
Nodes (31): dateFormat, dynamic, GuestBoardPage(), back(), deleteGuestNoteAction(), deletePieceAction(), discardDoorsAction(), discardLocationAction() (+23 more)

### Community 44 - "Base TSConfig"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, lib, module, moduleResolution (+9 more)

### Community 45 - "Amplify Build Spec"
Cohesion: 0.12
Nodes (16): applications, appRoot, backend, frontend, baseDirectory, files, phases, commands (+8 more)

### Community 46 - "createAtelierRoom"
Cohesion: 0.29
Nodes (16): aspectOf(), createAtelierRoom(), buildCollection(), form(), buildEntrance(), buildMirror(), buildRoom(), buildWardrobe() (+8 more)

### Community 47 - "remote-visitors.ts"
Cohesion: 0.06
Nodes (17): Attachment, Carried, Character, Matcha, writeHidden(), RigState, RigAttachment, hop() (+9 more)

### Community 48 - "Placement"
Cohesion: 0.07
Nodes (4): Job, DecorController, HighlightArea, WorkKind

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
Cohesion: 0.10
Nodes (32): water, depthAtLift(), FAR_LIFT, FAR_SCALE, liftAt(), pathHalfWidth(), pathX(), PondPath (+24 more)

### Community 54 - "shopkeeper.ts"
Cohesion: 0.13
Nodes (21): RigPreviewPage(), NEXT, PROPS, RigPreview(), draw(), cache, queue, render() (+13 more)

### Community 55 - "compose-atelier.mjs"
Cohesion: 0.12
Nodes (10): body, dressLayer, dressWidth, floralWidth, hanger, MANNEQUIN_CANVAS, mask, root (+2 more)

### Community 57 - "lib/assets.ts"
Cohesion: 0.14
Nodes (19): Loading(), DENSITY_MEDIA, HallPreload(), HallSkeleton(), AtelierImage, PICTURE, assetCssVariables(), assetVariant() (+11 more)

### Community 58 - "query"
Cohesion: 0.07
Nodes (58): Code, 3.2 Chosen names (members), registry, started(), CatchExtra, clearCatches(), COLUMNS, grantPearls() (+50 more)

### Community 59 - "economy/store.ts"
Cohesion: 0.06
Nodes (88): serverSnapshot, useEarnEvents(), CARRY_CAP, carryAdd(), CarryEntry, carryPrune(), carryRemove(), chunk() (+80 more)

### Community 60 - "FishingView.tsx"
Cohesion: 0.11
Nodes (28): CAST_ERRORS, coarsePointer(), initialEasyReel(), isTyping(), LOST, PondGameProps, Toast, vibrate() (+20 more)

### Community 61 - "room.ts"
Cohesion: 0.13
Nodes (29): socket(), admitted(), Attachment, farewell(), GHOST_MS, HELLO_TIMEOUT_MS, holdsOf(), homeOf() (+21 more)

### Community 62 - "minimap.ts"
Cohesion: 0.06
Nodes (41): place(), museumDoors(), EXITS, isDoor(), linkedDoor(), ROOM_PATH, createMinimap(), draw() (+33 more)

### Community 63 - "getStorage"
Cohesion: 0.11
Nodes (17): CONTENT_TYPES, GET(), PUT(), ACCEPTED, createAssetFromUpload(), MAX_UPLOAD_BYTES, presignUpload(), registerUpload() (+9 more)

### Community 64 - "bugs/page.tsx"
Cohesion: 0.38
Nodes (6): BugReportsPage(), dateFormat, dynamic, summary(), BugContext, listBugReports()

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
Cohesion: 0.13
Nodes (18): ANON_PREFIX, anonKey(), deviceKey(), encodeStored(), isMemberSlotKey(), listKeys(), MEMBER_KEY, memberKey() (+10 more)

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
Cohesion: 0.22
Nodes (15): GET(), intParam(), GET(), sketchPool, unavailable(), currentEpoch(), ensureEpoch(), epochById() (+7 more)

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
Cohesion: 0.15
Nodes (15): PresencePreviewPage(), PresencePreview(), createPresence(), drop(), heartbeat(), maybeSend(), onPageHide(), receive() (+7 more)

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
Cohesion: 0.16
Nodes (15): HallGuide, PROJECTED, FRAME, IDLE, WORLD_PER_PX, JOBS, NpcRoomInfo, FLAT (+7 more)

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
Nodes (41): ClosetView(), close(), onKeyDown(), shuffle(), tapMiddle(), wearAt(), LISTS, PLACE (+33 more)

### Community 93 - "initialize"
Cohesion: 0.23
Nodes (15): initialize(), aim(), drawFrame(), handleClick(), handlePointerDown(), handlePointerMove(), isResting(), prefetchNearDoors() (+7 more)

### Community 94 - "snapshot.ts"
Cohesion: 0.23
Nodes (15): snap(), composeJpeg(), copyCanvas(), grabLayers(), Layer, loadImage(), paint(), px() (+7 more)

### Community 95 - "wardrobe.ts"
Cohesion: 0.07
Nodes (55): AtelierPage(), dynamic, metadata, allowedCharacter(), OwnedSnapshot, owns(), walletReady(), getWalletSnapshot() (+47 more)

### Community 96 - "LeaderboardPanel.tsx"
Cohesion: 0.15
Nodes (22): fetchPondFeed(), PondBoardId, PondBoardPeriod, PondBoardRow, PondFeedItem, PondLeaderboard, catchLabel(), formatOdds() (+14 more)

### Community 104 - "exports"
Cohesion: 0.15
Nodes (13): exports, ./brand, ./bugs, ./economy, ./guestboard, ./presence, ./presence/messages, ./presence/wire (+5 more)

### Community 105 - "RevealCard.tsx"
Cohesion: 0.11
Nodes (18): CONFETTI_COLORS, ConfettiPiece, makeConfetti(), RevealCard(), RevealCardProps, TIER_MS, useCountUp(), LostReason (+10 more)

### Community 106 - "chat-history.ts"
Cohesion: 0.19
Nodes (13): appendChatMessage(), CHAT_HISTORY_LIMIT, CHAT_HISTORY_WINDOW_MS, chatHistoryKey(), ChatMessage, ChatStorage, isMessage(), memory (+5 more)

### Community 107 - "pondgame/lib/api.ts"
Cohesion: 0.22
Nodes (21): buyPondBait(), buyPondNet(), CastOptions, castPond(), chainPondBait(), errorOf(), fetchPondState(), isRecord() (+13 more)

### Community 108 - "GuestBoard.tsx"
Cohesion: 0.08
Nodes (38): GET(), BoardScreen(), BoardScreenProps, ComposeScreen(), ComposeScreenProps, blankDraft(), GuestBoard(), GuestBoardProps (+30 more)

### Community 109 - "json"
Cohesion: 0.06
Nodes (99): POST(), PER_MEMBER, PUT(), POST(), GET(), GLOBAL, PER_IP, POST() (+91 more)

### Community 110 - "graftCostume"
Cohesion: 0.27
Nodes (14): canvasFit(), compose(), graftCostume(), copyAccessor(), copyMaterial(), copyMesh(), copyTexture(), copyView() (+6 more)

### Community 112 - "worker/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 113 - "core/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 114 - "rig.ts"
Cohesion: 0.12
Nodes (27): Layer, setCostumeVisibility(), follow(), canvasToModel(), createRenderer(), createRigLayer(), disposeRigLayer(), Frame (+19 more)

### Community 115 - "How to Design for Failures — ByteByteGo Newsletter"
Cohesion: 0.40
Nodes (4): How to Design for Failures — ByteByteGo Newsletter, Preview, What the article covers, Where the paywall starts

### Community 116 - "Worker instructions — DSH headless agents"
Cohesion: 0.40
Nodes (4): graphify-first codebase navigation, Keep the graph current, Product and design direction, Worker instructions — DSH headless agents

### Community 117 - "Backend"
Cohesion: 0.50
Nodes (3): AWS prerequisites, Backend, Deploying by hand

### Community 118 - "createPersonalRoom"
Cohesion: 0.08
Nodes (13): CafeLink, FunZoneSign, GiftShopSigns, GuestBoardNotes, Placards, placeLabel(), toScreen(), writeStyle() (+5 more)

### Community 119 - "Costume gallery doorway"
Cohesion: 0.50
Nodes (3): Costume gallery doorway, Curtain colour edit, Prompt

### Community 120 - "env.ts"
Cohesion: 0.09
Nodes (19): target, DOOR, DOOR_BACKDROP, drop, FURNITURE, manifest, manifestPath, masters (+11 more)

### Community 121 - "Fishing forest: painted asset pass"
Cohesion: 0.10
Nodes (18): Assets, Bruce's collection refresh (2026-11-08), Fishing forest illustrations, Made by hand (not touched by the script), Main hall v2 (2026-11-10), Monets Lily Pond (2026-11-08), 1. Forest doorway, 2. Woodland noticeboard (+10 more)

### Community 122 - "Audio"
Cohesion: 0.50
Nodes (3): Audio, Pond, personal room and MP3 player music, UI effects (`ui/`)

### Community 124 - "The Costume Atelier"
Cohesion: 0.13
Nodes (14): Adding a character, Adding a costume, Art not supplied as files, Bruce's Chronicles, Code, Costume fit review, Fitting clothes to other characters, Floral collection (+6 more)

### Community 125 - "messages.ts"
Cohesion: 0.36
Nodes (6): checkMessage(), INVISIBLE, MESSAGE_MAX, MessageCheck, normalizeMessage(), hasProfanity()

### Community 126 - "paintings/page.tsx"
Cohesion: 0.09
Nodes (35): AnalyticsPage(), dynamic, dynamic, HangPage(), dynamic, StudioHome(), dynamic, PaintingsPage() (+27 more)

### Community 127 - "Walkthrough.tsx"
Cohesion: 0.11
Nodes (24): BACKDROP_STYLE, MoreArrow(), NavArrow(), Props, SLIDE, Walkthrough(), XIcon(), decodedFrames (+16 more)

### Community 128 - "sketchguess/lib/api.ts"
Cohesion: 0.23
Nodes (13): sameOriginUrl(), PreparedGame, decodeImage(), fetchBitmap(), fetchRound(), guarded(), LoadedRound, loadInk() (+5 more)

### Community 129 - "presence/tsconfig.json"
Cohesion: 0.29
Nodes (6): compilerOptions, types, exclude, extends, include, ../../tsconfig.base.json

### Community 130 - "createPlacementLayer"
Cohesion: 0.24
Nodes (10): aspectOf(), createPlacementLayer(), applyGlow(), drawOutline(), dropGhosts(), dropHelper(), extrasFor(), silhouette() (+2 more)

### Community 131 - "tsconfig.test.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 132 - "lib/presence.ts"
Cohesion: 0.08
Nodes (24): Outcome, Entry, Connect, fetchTicket, HEARTBEAT_MS, HIDDEN_LIMIT_MS, RETRY_MS, sameLook() (+16 more)

### Community 133 - "rooms/art.ts"
Cohesion: 0.07
Nodes (31): AtelierArt, disposeAtelierArt(), GALLERY_DOOR, INSET_DOOR_Z, loadGalleryDoor(), loadGalleryPillar(), loadGalleryPillow(), loadImage() (+23 more)

### Community 134 - "session.ts"
Cohesion: 0.15
Nodes (19): GET(), PaintingRow, GET(), POST(), UPLOADS_PER_ARTIST, POST(), UPLOADS_PER_ARTIST, dynamic (+11 more)

### Community 135 - ".webSocketMessage"
Cohesion: 0.44
Nodes (3): attachmentOf(), Room, sendTo()

### Community 136 - "import-hall-assets.mjs"
Cohesion: 0.09
Nodes (17): BASEBOARD, CURTAIN, drop, EXPECTED, file(), manifest, manifestPath, masters (+9 more)

### Community 137 - "ScreenChrome.tsx"
Cohesion: 0.10
Nodes (21): ScreenChrome(), LockableOrientation, lockOrientation(), unlockOrientation(), useBrowserOutOfTheWay(), listeners, subscribe(), useInOwnRoom() (+13 more)

### Community 138 - "infra/jobs.ts"
Cohesion: 0.24
Nodes (16): loop(), shutdown(), sleep(), sweepStale(), DrainResult, handler(), repairFrames(), repairUnframed() (+8 more)

### Community 139 - "room-places.ts"
Cohesion: 0.14
Nodes (20): HallLayout, NpcGround, PlaceKind, atelierRoomInfo(), atelierX(), copy(), FurniturePlacement, hallCache (+12 more)

### Community 140 - "react"
Cohesion: 0.07
Nodes (46): NAME_ERRORS, Pending, View, openBugReport(), GuideTalk(), fitWidth(), HelpGuide(), HelpGuideProps (+38 more)

### Community 141 - "Open rooms and the tip jar (design, 2026-11-21)"
Cohesion: 0.25
Nodes (7): Built (2026-11-21), Decisions, How it works, Numbers (first pass, to tune), Open questions, Open rooms and the tip jar (design, 2026-11-21), Story hooks

### Community 142 - "domain/sketch.ts"
Cohesion: 0.14
Nodes (17): planSketchRound(), SKETCH_CHOICES, SketchCandidate, SketchRoundPlan, pool, renderSketch(), SKETCH_COLOR_WIDTH, SKETCH_DETAIL_WIDTH (+9 more)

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
Nodes (47): MuseumLayout(), ColorRecall(), ColorRecallProps, Phase, readBest(), CoinFound, ColorRecall, GameDesktop (+39 more)

### Community 147 - "Orchestration contract — you plan, DSH workers execute"
Cohesion: 0.29
Nodes (6): Briefing a worker, Budget hygiene, graphify, Orchestration contract — you plan, DSH workers execute, The worker, When not to delegate

### Community 148 - "tables.ts"
Cohesion: 0.09
Nodes (37): FrameShape, BaitTray(), BaitTrayProps, CatchWagerView, debugSpecies(), debugTokens(), debugVariant(), GuestRollOptions (+29 more)

### Community 149 - "Tiny Museum v1 · Curator Letters"
Cohesion: 0.17
Nodes (11): Letter 0 · Clean up your room, Letter 1 · Place your first decoration, Letter 2 · Visit the first gallery, Letter 3 · Play a mini-game, Letter 4 · Unlock an outfit or character, Letter 5 · Find the seasonal items, Letter 6 · Unlock the daily calendar, Letter 7 · The cliffhanger and email signup (+3 more)

### Community 150 - "useBackgroundMusic.ts"
Cohesion: 0.11
Nodes (27): BackgroundMusic, clampVolume(), isDocumentHidden(), Options, useBackgroundMusic(), VISIBILITY_EVENTS, EFFECTS, EffectSpec (+19 more)

### Community 151 - "ticket/route.ts"
Cohesion: 0.08
Nodes (39): ALLOWED, PER_VISITOR, POST(), POST(), GLOBAL, PER_IP, POST(), POST() (+31 more)

### Community 152 - "FakeServer"
Cohesion: 0.14
Nodes (5): FakeServer, SlotState, serverSnapshot(), serverSnapshots, SlotDef

### Community 153 - "pond-photos.ts"
Cohesion: 0.21
Nodes (11): snapshot(), Checked against the mocks (2026-11-07), addPondPhoto(), AddPondPhotoResult, deletePondPhoto(), isJpeg(), listPondPhotos(), POND_PHOTO_LIMIT (+3 more)

### Community 154 - "run.ts"
Cohesion: 0.17
Nodes (9): admin, childEnv, client, database, fresh, migrations, target, pg@^8.13.1 (+1 more)

### Community 155 - "AtelierKeeps.tsx"
Cohesion: 0.12
Nodes (25): openAccount(), CoinToast(), Toast, Purse(), Stamp(), WalletProvider(), useWallet(), STAMP_ASPECT (+17 more)

### Community 156 - "Walker"
Cohesion: 0.19
Nodes (3): FloorPoint, WalkArea, Walker

### Community 157 - "wander.test.ts"
Cohesion: 0.12
Nodes (17): FloorSpot, Job, Place, Phase, ResidentState, Run, WalkPath, WalkState (+9 more)

### Community 158 - "next"
Cohesion: 0.13
Nodes (12): config, SECURITY_HEADERS, dynamic, format(), grade(), METRICS, PAGES, PerformancePage() (+4 more)

### Community 159 - "Curating the paintings (2026-11-07)"
Cohesion: 0.12
Nodes (15): hang(), 1. The registry and the table, 2. The studio's Location picker, 3. The rooms draw what is placed, 4. Credits, 5. Retiring self-serve artists, Building it, Curating the paintings (2026-11-07) (+7 more)

### Community 160 - "themes.ts"
Cohesion: 0.05
Nodes (60): Door, doorOf(), wallpaperOf(), Catalogue, Data model (core), 1. Items placed against a zone edge fail to save, and the whole draft reverts, 2. One owned item can be placed many times, 3. Any save rejection throws away all unsaved work (+52 more)

### Community 161 - "names.ts"
Cohesion: 0.19
Nodes (12): announceNameChange(), NameError, useVisitorName(), VisitorName, ADJECTIVES, NAME_LIMITS, NAME_SEEDS, NameCheck (+4 more)

### Community 162 - "app/page.tsx"
Cohesion: 0.21
Nodes (13): dynamic, Hall(), MuseumPage(), [BRAND_OWNER, ...BRAND_REST], CurrentlyShowing(), Decor(), dynamic, LandingPage() (+5 more)

### Community 163 - "ticket/route.ts"
Cohesion: 0.22
Nodes (13): GET(), GET(), PER_IP, POST(), presenceUrl(), memberFromRequest(), exportMember(), memberName (+5 more)

### Community 165 - "CrowdPreview.tsx"
Cohesion: 0.16
Nodes (8): CrowdPreviewPage(), CrowdPreview(), draw(), KINDS, Stats, Window, clearRigLayer(), Rig

### Community 166 - "tab-turn.ts"
Cohesion: 0.16
Nodes (5): createTabTurn(), TabTurn, tab(), TurnEnv, TurnMessage

### Community 167 - "plan.ts"
Cohesion: 0.39
Nodes (6): openingPlan(), prepareSketchGame(), planGame(), randomRound(), ROUND_SPREAD, shuffle()

### Community 168 - "reveal.ts"
Cohesion: 0.20
Nodes (6): PlaceInfo, InkMap, createReveal(), compose(), PENCIL, SketchReveal

### Community 169 - "share.ts"
Cohesion: 0.33
Nodes (5): ShareOutcome, shareResult(), ShareSummary, shareText(), base

### Community 170 - "Conn"
Cohesion: 0.27
Nodes (5): send(), connectWebSocket(), SocketHandlers, Conn, message()

### Community 171 - "Atelier: the dressing mirror, and show-don't-tell keeping"
Cohesion: 0.13
Nodes (14): Atelier: the dressing mirror, and show-don't-tell keeping, Build order, Built (2026-11-20), Decisions (2026-11-19), Follow-ups (2026-11-20), Goal, In the room, Keeping (+6 more)

### Community 172 - "personal/room.ts"
Cohesion: 0.10
Nodes (17): light(), showArrangement(), DOOR_SIGN, gloomFor(), lightOf(), NAME_SIGN, OPEN_SIGN, PersonalRoomOptions (+9 more)

### Community 173 - "Other visitors"
Cohesion: 0.29
Nodes (6): How it plays, Other visitors, Privacy, Running it in production, Running it locally, Staying consistent

### Community 174 - "a/[slug]/page.tsx"
Cohesion: 0.33
Nodes (6): ArtistPage(), dynamic, generateMetadata(), GET(), FollowForm(), getArtistPage()

### Community 175 - "ref_node_assert"
Cohesion: 0.12
Nodes (30): defineSlot(), docBytes(), SLOTS, byAtThenKey(), encoded(), latest, mapOf(), maxNumber() (+22 more)

### Community 176 - "join-room.ts"
Cohesion: 0.32
Nodes (13): joinRoom(), STANDING, emit(), leaveRoom(), onNameChange(), onSayRequest(), openChat(), recordMessage() (+5 more)

### Community 177 - "visits.ts"
Cohesion: 0.11
Nodes (27): state(), amount(), duration(), dynamic, LANDMARKS, PAGES, RANGES, share() (+19 more)

### Community 178 - "ticket.ts"
Cohesion: 0.23
Nodes (12): decoder, encoder, fromBase64Url(), HmacKey, isOwn(), isTicket(), keyFor(), keys (+4 more)

### Community 179 - "protocol.ts"
Cohesion: 0.17
Nodes (20): fetch(), Env, isHome(), isItem(), isName(), isPid(), isSeq(), MAX_HOLDS (+12 more)

### Community 180 - "Placement"
Cohesion: 0.10
Nodes (7): Carry, PersonalRoomProps, GhostOptions, PlacementLayer, PlacementTheme, The closet: where every room starts (2026-11-17), Placement

### Community 181 - "nearby.ts"
Cohesion: 0.18
Nodes (5): Nearby, NearbyReach, RoomSpan, reach, strip

### Community 182 - "schedule.test.ts"
Cohesion: 0.08
Nodes (22): BY_ID, CAST, idleCel(), NPC_WALK_SPEED, NpcCharacter, RESIDENT_IDS, WANDERER_IDS, ROOM_KINDS (+14 more)

### Community 183 - "Storyline (draft, saved 2026-11-17)"
Cohesion: 0.15
Nodes (12): Arc (soft, no fail state), Built so far, How it ties to what exists, Locked (2026-11-21, the owner), Next tasks (when picked up), Open questions, Premise, Revision (2026-11-21, the owner) (+4 more)

### Community 184 - "backdrop.ts"
Cohesion: 0.11
Nodes (20): shape(), createHallAmbience(), finish(), glowTexture(), HallAmbience, mulberry(), painted(), vignetteTexture() (+12 more)

### Community 185 - "bake-pond-path.mjs"
Cohesion: 0.21
Nodes (7): blank(), manifest, manifestPath, ORIGINAL_SOURCE, originalPath(), root, softened()

### Community 186 - "Local end-to-end stress test — 2026-11-06"
Cohesion: 0.22
Nodes (7): Environment and coverage, Follow-up coverage, Issue index, Local end-to-end stress test — 2026-11-06, Measured load, Passing checks and interpretation limits, Test data and cleanup

### Community 187 - "createPondRoom"
Cohesion: 0.32
Nodes (13): createPondRoom(), approach(), busy(), finishWalk(), goTo(), leave(), move(), nearest() (+5 more)

### Community 189 - "createRemoteVisitors"
Cohesion: 0.18
Nodes (11): createPlayerCard(), hide(), onPointerDown(), createRemoteVisitors(), ensureLayer(), hideSprites(), load(), placeOwn() (+3 more)

### Community 190 - "dependencies"
Cohesion: 0.15
Nodes (13): dependencies, @aws-sdk/client-s3@^3.1121.0, @aws-sdk/s3-request-presigner@^3.1121.0, bcryptjs@^2.4.3, obscenity@^0.4.6, sharp@^0.33.5, thumbhash@^0.1.1, sharp (+5 more)

### Community 191 - "lib/slots/index.ts"
Cohesion: 0.10
Nodes (8): KeepOnOtherDevices(), Probe(), StorageLike, StoredSlot, EventTargetLike, MemberInfo, SyncEnv, useMember

### Community 192 - "scripts"
Cohesion: 0.14
Nodes (14): scripts, build, db:schema, deploy:backend, dev, dev:presence, dev:web, dev:worker (+6 more)

### Community 193 - "Monets Lily Pond: exploration, UX and multiplayer QA"
Cohesion: 0.29
Nodes (6): Browser and interaction coverage, Changes made from the walkthrough, Monets Lily Pond: exploration, UX and multiplayer QA, Multiplayer and load, Practical limits, Regression checks and cleanup

### Community 194 - "walk"
Cohesion: 0.11
Nodes (20): between(), CAT, Edge, EDGES, runLandingCat(), choosePeeker(), peek(), walk() (+12 more)

### Community 195 - "createPixelRatioGovernor"
Cohesion: 0.33
Nodes (7): createPixelRatioGovernor(), reset(), stepTo(), PIXEL_RATIO_STEPS, pixelRatioSteps(), Renderer, governor()

### Community 196 - "Low"
Cohesion: 0.15
Nodes (13): 13. Pages that redirect or don't exist answer 200, 14. Error codes reveal which room slugs exist, 15. The name sign slides under the top-right buttons in Decorate, 16. Level-up celebrations can be farmed, 17. No hint of where things are after panning away, 18. Too many items is only discovered by the server, 19. Development-only: page payloads include the full room row, Checked and fine (+5 more)

### Community 198 - "PondPanels.tsx"
Cohesion: 0.07
Nodes (33): Loading(), Loading(), metadata, PondPage(), AtelierLoading(), revealFloorTransition(), POND_NAME, POND_SIGN_NAME (+25 more)

### Community 199 - "hall/room.ts"
Cohesion: 0.05
Nodes (47): MuseumProps, Cafe, createCarried(), createDoorGuides(), GiftShop, createHelm(), hallDoorSpan(), createLobbyPillar() (+39 more)

### Community 200 - "catalog.ts"
Cohesion: 0.15
Nodes (22): cleanNow(), offerWear(), onSurfaceUp(), CatalogItem, CatalogKind, FREE_CHARACTERS, isBuyable(), isCatalogItem() (+14 more)

### Community 201 - "Medium"
Cohesion: 0.25
Nodes (8): 10. Long names run off the name sign, 11. The rooms API skips the stale-tab member check, 12. The bunny is dragged along while you pan in Decorate, 6. Failed saves are nearly invisible, and nothing retries, 7. Two tabs editing the same room overwrite each other, 8. The drawer's card row can't be scrolled on touch screens, 9. Decorating can't be done with the keyboard, Medium

### Community 202 - "atelier.ts"
Cohesion: 0.04
Nodes (42): Work, Props, AtelierActions, AtelierDoor, AtelierImage, BuiltRoom, Cardigan, CARDIGAN_NAMES (+34 more)

### Community 204 - "createStage"
Cohesion: 0.28
Nodes (11): FLICK, flickDirection(), isUpwardFlick(), createNearby(), createStage(), closeEntry(), enter(), handlePointerUp() (+3 more)

### Community 205 - "studio/layout.tsx"
Cohesion: 0.21
Nodes (11): DoorsPage(), dynamic, hallPaintings(), StudioLayout(), HallPainting, Badge(), Icon(), ICONS (+3 more)

### Community 206 - "AccountSheet"
Cohesion: 0.29
Nodes (9): AccountSheet(), continueAnyway(), doSignOut(), runDelete(), runName(), submit(), submitDelete(), submitName() (+1 more)

### Community 207 - "confirm/page.tsx"
Cohesion: 0.33
Nodes (7): ConfirmFollow(), dynamic, dynamic, Unsubscribe(), FollowNotice(), confirmFollow(), unsubscribe()

### Community 208 - "BunnyArtist.tsx"
Cohesion: 0.50
Nodes (4): BunnyArtist(), BunnyMood, Pencil(), POSES

### Community 209 - "Your Room: a room you can freely furnish"
Cohesion: 0.20
Nodes (9): Admin mode (gamma), Decisions (2026-11-17, with the user), Editor (web, `features/rooms/decorate/*`, `PersonalRoom.tsx`), Room look (web, `features/rooms/themes/cozy.ts`, `features/rooms/personal/room.ts`), Scale, Testing locally, What other games do (research, 2026-11-17), Work plan (+1 more)

### Community 210 - "mail.ts"
Cohesion: 0.29
Nodes (6): ConsoleMailer, FileMailer, getMailer(), inquiryNotice(), Mailer, Message

### Community 211 - "createCharacter"
Cohesion: 0.28
Nodes (8): createCharacter(), contextLost(), loadFallbackWalk(), loadKind(), loseRig(), setFrame(), Angler(), layer()

### Community 212 - "CodesSection.tsx"
Cohesion: 0.39
Nodes (7): createCodeAction(), deleteCodeAction(), CodeRow, CodesSection(), create(), remove(), revokeQrToken()

### Community 213 - "bake-shopkeeper.mjs"
Cohesion: 0.25
Nodes (5): bodyTextures, COATS, { json, bin }, manifest, maps

### Community 216 - "npc-sheet.cjs"
Cohesion: 0.31
Nodes (8): CFG, closeEye(), eraseMouth(), inpaint(), sample(), sharp, [src, out, cfgPath], warp()

### Community 218 - "4. Transport: Cloudflare Durable Objects"
Cohesion: 0.25
Nodes (8): 4. Transport: Cloudflare Durable Objects, Decision (2026-10-31), Deploying, Identity cannot be forged, Local development and tests, Rooms and capacity, Shape of `apps/presence` (about 200 lines), main()

### Community 221 - "reel-report.ts"
Cohesion: 0.48
Nodes (5): landedRetryDelay(), MAX_REPORT_RETRIES, MIN_REPORT_MS, ReelFailure, reportDelay()

### Community 224 - "mutation-guard.ts"
Cohesion: 0.67
Nodes (3): allowedOrigin(), isSameOriginMutation(), LOOPBACK

### Community 225 - "painting-open"
Cohesion: 0.50
Nodes (4): file, kilobytes, seconds, painting-open

### Community 230 - "icon-basket"
Cohesion: 0.67
Nodes (3): icon-basket, file, vector

## Knowledge Gaps
- **5 isolated node(s):** `../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json`
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1738 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **35 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `SketchGuess.tsx`, `session.ts`, `BugReportSheet.tsx`, `ScreenChrome.tsx`, `Test Fakes and Helpers`, `logic.ts`, `room-events.ts`, `Museum.tsx`, `tables.ts`, `progress.ts`, `useBackgroundMusic.ts`, `FakeServer`, `app/layout.tsx`, `AtelierKeeps.tsx`, `Web Package Dependencies`, `DoorEditor.tsx`, `pond-api.ts`, `app/page.tsx`, `risk.ts`, `names.ts`, `CrowdPreview.tsx`, `pond-api.ts`, `Water.tsx`, `shopkeeper.ts`, `economy/store.ts`, `FishingView.tsx`, `lib/slots/index.ts`, `PondPanels.tsx`, `LandingFx`, `createPresence`, `CodesSection.tsx`, `ClosetView.tsx`, `wardrobe.ts`, `LeaderboardPanel.tsx`, `RevealCard.tsx`, `GuestBoard.tsx`, `paintings/page.tsx`, `Walkthrough.tsx`?**
  _High betweenness centrality (0.072) - this node is a cross-community bridge._
- **What connects `../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json` to the rest of the system?**
  _5 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `stage.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.030717441615821586 - nodes in this community are weakly interconnected._
- **Why does `useSound()` connect `react` to `SketchGuess.tsx`, `BugReportSheet.tsx`, `machine.ts`, `logic.ts`, `room-events.ts`, `Museum.tsx`, `tables.ts`, `progress.ts`, `app/layout.tsx`, `AtelierKeeps.tsx`, `pond-api.ts`, `risk.ts`, `pond-api.ts`, `a/[slug]/page.tsx`, `FishingView.tsx`, `PondPanels.tsx`, `LandingFx`, `AccountSheet`, `ClosetView.tsx`, `wardrobe.ts`, `LeaderboardPanel.tsx`, `GuestBoard.tsx`, `Walkthrough.tsx`?**
  _High betweenness centrality (0.045) - this node is a cross-community bridge._
- **Should `Traversal` be split into smaller, more focused modules?**
  _Cohesion score 0.08130081300813008 - nodes in this community are weakly interconnected._
- **Why does `three` connect `three` to `stage.ts`, `assetUrl`, `rooms/art.ts`, `scene/assets.ts`, `scene.ts`, `cozy.ts`, `hang-tag.ts`, `prepare-models.mjs`, `ambience.ts`, `Web Package Dependencies`, `remote-visitors.ts`, `join-room.ts`, `pond/room.ts`, `shopkeeper.ts`, `backdrop.ts`, `hall/room.ts`, `atelier.ts`, `npc-layer.ts`, `wardrobe.ts`, `rig.ts`?**
  _High betweenness centrality (0.033) - this node is a cross-community bridge._
- **Should `SketchGuess.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.13846153846153847 - nodes in this community are weakly interconnected._