# Graph Report - tiny-museum  (2026-11-28)

## Corpus Check
- 614 files · ~378,134 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 118 file(s) not represented in the graph (top: .avif 60, .glb 46, .css 7)

## Summary
- 5470 nodes · 14519 edges · 232 communities (204 shown, 28 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 280 edges (avg confidence: 0.88)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `1d3f6f3a`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- RoomContents
- Traversal
- SketchGuess.tsx
- json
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
- hall/room.ts
- amplify/package.json
- defaultStore
- prepare-models.mjs
- progress.ts
- core/package.json
- bug-reports.ts
- handlers.ts
- app/layout.tsx
- query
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
- three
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
- members.ts
- economy/store.ts
- FishingView.tsx
- room.ts
- minimap.ts
- getStorage
- DecorDrawer.tsx
- Sound Effect Assets
- art-cache.ts
- Custom HTTP Headers
- Sharp Layer Package
- SyncStore
- wire.ts
- LandingFx
- Confirmed issues
- domain/guestboard.ts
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
- wallet/body.ts
- Asset pipeline: fast loading without losing sharpness
- Guest Board SQL Schema
- Landscape Frame Asset
- ClosetView.tsx
- Bug Reports SQL Schema
- Vitals SQL Schema
- stage.ts
- snapshot.ts
- wardrobe.ts
- editor.ts
- Run-Once Schema
- exports
- RevealCard.tsx
- chat-history.ts
- pondgame/lib/api.ts
- GuestBoard.tsx
- hit
- graftCostume
- import-home-assets.mjs
- worker/tsconfig.json
- core/tsconfig.json
- rig.ts
- How to Design for Failures — ByteByteGo Newsletter
- Worker instructions — DSH headless agents
- Backend
- RigPreview.tsx
- Costume gallery doorway
- env.ts
- Fishing forest: painted asset pass
- Audio
- .claude/CLAUDE.md
- The Costume Atelier
- messages.ts
- studio/page.tsx
- Walkthrough.tsx
- sketchguess/lib/api.ts
- presence/tsconfig.json
- createPlacementLayer
- tsconfig.test.json
- lib/presence.ts
- layout.ts
- session.ts
- .webSocketMessage
- import-hall-assets.mjs
- ScreenChrome.tsx
- FishdexPanel.tsx
- room-places.ts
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
- admin/route.ts
- run.ts
- AtelierKeeps.tsx
- Walker
- wander.test.ts
- useMember
- Curating the paintings (2026-11-07)
- themes.ts
- names.ts
- Multiplayer ("other visitors") — plan v2 (Cloudflare)
- ticket/route.ts
- empty
- CrowdPreview.tsx
- tab-turn.ts
- museum/layout.tsx
- rooms/art.ts
- petals.ts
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
- Tasks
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
- S3Storage
- Low
- garlandRibbon
- PondPanels.tsx
- createHallRoom
- catalog.ts
- Medium
- atelier.ts
- npcs/README.md
- cat.ts
- studio/layout.tsx
- AccountSheet
- audience.ts
- BunnyArtist.tsx
- Your Room: a room you can freely furnish
- Rig
- createCharacter
- paintings/page.tsx
- Cafe
- PondRules.tsx
- Clock
- npc-sheet.cjs
- ktx2-atlases.mjs
- 4. Transport: Cloudflare Durable Objects
- doors.sql
- reel-report.ts
- s3-storage.ts
- setCostumeVisibility
- mutation-guard.ts
- painting-open
- Sitting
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

## Communities (232 total, 28 thin omitted)

### Community 0 - "RoomContents"
Cohesion: 0.05
Nodes (17): Pose, Room, RoomOptions, Grab, Entry, Stage, StageHandlers, Arrival (+9 more)

### Community 1 - "Traversal"
Cohesion: 0.08
Nodes (10): JumpPose, clamp(), fixture(), jump(), Traversal, MAX_CATCH_UP_SECONDS, MAX_STEP_SECONDS, movementSteps() (+2 more)

### Community 2 - "SketchGuess.tsx"
Cohesion: 0.08
Nodes (38): PlaceInfo, bestKeyFor(), BURST, clueUrl(), openingPlan(), Phase, pickAtRandom(), prepareSketchGame() (+30 more)

### Community 3 - "json"
Cohesion: 0.15
Nodes (28): GET(), GET(), GET(), PER_MEMBER, GET(), PER_MEMBER, BOARDS, GET() (+20 more)

### Community 4 - "assetUrl"
Cohesion: 0.14
Nodes (22): ArtByRoom, colorAt(), decoded(), disposePondArt(), EDGE_BAND, EDGE_BANDS, EDGE_OVERLAP, edgeTexture() (+14 more)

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
Nodes (53): AssetManifest, assetUrl(), bitmapTexture(), blankImage(), CAFE_CAT_FRAMES, CharacterSprites, CompressedLoader, elementTexture() (+45 more)

### Community 9 - "BugReportSheet.tsx"
Cohesion: 0.23
Nodes (13): BugReportHost(), BugReportSheet, Status, collectContext(), inAppBrowser(), onOpenBugReport(), recentErrors, referrerHost() (+5 more)

### Community 10 - "machine.ts"
Cohesion: 0.12
Nodes (37): FishingView(), CastMeter(), ReelMeter(), armCast(), BITE_WINDOW, biteGap(), CHARGE_PERIOD, chargePower() (+29 more)

### Community 12 - "Test Fakes and Helpers"
Cohesion: 0.12
Nodes (27): deferredFetch(), deviceSlot, FakeEvents, FakeStorage, fixture, fixtureB, fixtureRegistry, fixtureRegistryBoth (+19 more)

### Community 13 - "scene.ts"
Cohesion: 0.04
Nodes (34): disposeDisplayTexture(), HELM_PEDESTAL_FILE, prefersAvif(), HiddenCoin, createNotes(), createPedestal(), Notes, Pedestal (+26 more)

### Community 14 - "cozy.ts"
Cohesion: 0.06
Nodes (60): alphaCanvas(), ATELIER_PROPS, AtelierImage, atticWindowCanvas(), bareBulbCanvas(), boardsCanvas(), canvasTexture(), ceilingGeometry() (+52 more)

### Community 15 - "logic.ts"
Cohesion: 0.07
Nodes (69): errorReason(), overDrawer(), PersonalRoom(), canPlaceNew(), carriedTo(), carryEnd(), carryMove(), cleanNow() (+61 more)

### Community 16 - "room-events.ts"
Cohesion: 0.19
Nodes (26): ChatButton(), REFUSED, useVisibleStrip(), getChatHistory(), getPeople(), hasRoom(), history, isChatMuted() (+18 more)

### Community 17 - "schedule.ts"
Cohesion: 0.07
Nodes (56): addDwellEmotes(), addEmote(), addGap(), addStand(), addWalk(), along(), buildRoomTable(), buildStayPlan() (+48 more)

### Community 18 - "hall/room.ts"
Cohesion: 0.05
Nodes (56): MuseumProps, Assets, Scenery, CUTS, disposeBoards(), Mark, plane(), ROPE_CUTS (+48 more)

### Community 19 - "amplify/package.json"
Cohesion: 0.08
Nodes (26): amplifyDir, backend, everyMinutes, mediaBucket, missing, repoRoot, REQUIRED, setting() (+18 more)

### Community 20 - "defaultStore"
Cohesion: 0.13
Nodes (23): GLYPHS, PearlIcon(), POND_CRIMSON, PondIconName, PondStateView, PondTier, ensurePondStateStarted(), getPondStateSnapshot() (+15 more)

### Community 21 - "prepare-models.mjs"
Cohesion: 0.09
Nodes (28): paintedCostume(), BODIES, bruce, BRUCE_FIT, BRUCE_PLACE, bunny, CARDIGAN, closedWaist() (+20 more)

### Community 22 - "progress.ts"
Cohesion: 0.09
Nodes (51): latestLetter(), LetterMailbox(), open(), openNext(), LetterMailboxProps, QuestLine(), SERVER_PROGRESS, openCuratorLetter() (+43 more)

### Community 23 - "core/package.json"
Cohesion: 0.16
Nodes (13): devDependencies, @types/bcryptjs@^2.4.6, @types/pg@^8.11.10, main, name, private, scripts, typecheck (+5 more)

### Community 24 - "bug-reports.ts"
Cohesion: 0.18
Nodes (14): BugContext, BugReport, BugReportDto, BugReportRejected, BugRow, CONTEXT_KEYS, EVERYONE, normalizeBugPage() (+6 more)

### Community 25 - "handlers.ts"
Cohesion: 0.07
Nodes (53): loop(), sleep(), sweepStale(), DrainResult, handler(), repairFrames(), Design for Phases 5–7 (2026-11-05), Phase 5: themes, zones and arrangements (+45 more)

### Community 26 - "app/layout.tsx"
Cohesion: 0.10
Nodes (22): bethEllen, inspiratiq, metadata, notoSans, RootLayout(), sniglet, viewport, hasSound() (+14 more)

### Community 27 - "query"
Cohesion: 0.14
Nodes (21): pg@^8.13.1, deletePiece(), GalleryPiece, hangPiece(), MAX_STANDS, movePiece(), unhangPiece(), evaluatePublishBar() (+13 more)

### Community 28 - "ambience.ts"
Cohesion: 0.12
Nodes (29): blade(), bloom(), BLOOMS, createPondAmbience(), update(), fishTexture(), frond(), FRONT_ROWS (+21 more)

### Community 29 - "core/src/index.ts"
Cohesion: 0.04
Nodes (165): GET(), CatchExtra, clearCatches(), COLUMNS, grantPearls(), insertCatch(), member(), namedMember() (+157 more)

### Community 30 - "Web Package Dependencies"
Cohesion: 0.07
Nodes (34): dependencies, embla-carousel-react@^8.6.0, motion@^13.1.1, next@^15.0.3, react@^19.0.0, react-dom@^19.0.0, swr@^2.5.1, three@^0.169.0 (+26 more)

### Community 31 - "Gamifying Tiny Museum — genre direction & engagement research"
Cohesion: 0.10
Nodes (19): 0.1 The core experience, 0.2 Systems that make gamification cheap to build, 0.3 Constraints that shape any recommendation, 0. What the game is today (the deep dive), 1.1 The landscape (seven candidates, with verdicts), 1.2 Recommendation: a **cozy gallery life-sim** — "the gallery you live in", 1.3 The five design pillars the genre implies, 1. Genre direction (+11 more)

### Community 32 - "DoorEditor.tsx"
Cohesion: 0.06
Nodes (61): DoorsPage(), dynamic, hallPaintings(), hallDoorSpan(), doorArtUrl(), loadDoorArt(), loadRoomDoorArt(), pending (+53 more)

### Community 33 - "pond-api.ts"
Cohesion: 0.14
Nodes (30): AlbumPanel(), remove(), CameraView, openCamera(), keep(), buyPondBait(), claimPondBounty(), deletePondPhoto() (+22 more)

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
Cohesion: 0.13
Nodes (33): 3. The rooms draw what is placed, discardLocation(), hangableOnly(), hasUnpublished(), inUse(), locationStates(), nudgeInRow(), OWNER (+25 more)

### Community 38 - "wallet.ts"
Cohesion: 0.08
Nodes (32): baitOf(), PondBaitResult, applyClaim(), baitCounts(), BuyResult, ClaimBatchResult, ClaimOutcome, ensureWallet() (+24 more)

### Community 39 - "Web TSConfig"
Cohesion: 0.10
Nodes (19): compilerOptions, allowImportingTsExtensions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib (+11 more)

### Community 40 - "Root Package Manifest"
Cohesion: 0.10
Nodes (22): [, width, height], description, devDependencies, concurrently@^9.1.0, esbuild@^0.24.0, ktx2-encoder@^0.6.0, maxrects-packer@^2.7.3, playwright@^1.63.0 (+14 more)

### Community 41 - "pond-api.ts"
Cohesion: 0.06
Nodes (64): refreshWalletNow(), fetchPondFeed(), PondBoardId, PondBoardPeriod, PondBoardRow, PondBounties, PondFeedItem, PondLeaderboard (+56 more)

### Community 42 - "npc-layer.ts"
Cohesion: 0.11
Nodes (33): createDoorGuides(), HallGuide, PROJECTED, BY_ID, CAST, castMember(), FRAME, IDLE (+25 more)

### Community 43 - "actions.ts"
Cohesion: 0.11
Nodes (39): BugReportsPage(), dateFormat, dynamic, summary(), dateFormat, dynamic, GuestBoardPage(), dynamic (+31 more)

### Community 44 - "Base TSConfig"
Cohesion: 0.11
Nodes (17): compilerOptions, allowImportingTsExtensions, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, lib, module, moduleResolution (+9 more)

### Community 45 - "Amplify Build Spec"
Cohesion: 0.12
Nodes (16): applications, appRoot, backend, frontend, baseDirectory, files, phases, commands (+8 more)

### Community 46 - "createAtelierRoom"
Cohesion: 0.29
Nodes (16): aspectOf(), createAtelierRoom(), buildCollection(), form(), buildEntrance(), buildMirror(), buildRoom(), buildWardrobe() (+8 more)

### Community 47 - "three"
Cohesion: 0.05
Nodes (37): Attachment, Carried, CarriedState, createCarried(), Character, Perch, Pose, centerYFor() (+29 more)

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
Cohesion: 0.09
Nodes (33): water, depthAtLift(), FAR_LIFT, FAR_SCALE, liftAt(), pathHalfWidth(), pathX(), PondPath (+25 more)

### Community 54 - "shopkeeper.ts"
Cohesion: 0.19
Nodes (11): cache, queue, render(), snapshotLook(), trim(), createRigState(), RigPiece, createShopkeeper() (+3 more)

### Community 55 - "compose-atelier.mjs"
Cohesion: 0.12
Nodes (10): body, dressLayer, dressWidth, floralWidth, hanger, MANNEQUIN_CANVAS, mask, root (+2 more)

### Community 56 - "AtelierRoom"
Cohesion: 0.07
Nodes (11): AtelierRoom, createWardrobe(), enqueue(), reflect(), Options, bow, cardigan, dress (+3 more)

### Community 57 - "lib/assets.ts"
Cohesion: 0.09
Nodes (31): Loading(), dynamic, Hall(), MuseumPage(), [BRAND_OWNER, ...BRAND_REST], CurrentlyShowing(), Decor(), dynamic (+23 more)

### Community 58 - "members.ts"
Cohesion: 0.09
Nodes (39): shutdown(), registry, started(), grantPearls(), member(), now, piece(), randomId() (+31 more)

### Community 59 - "economy/store.ts"
Cohesion: 0.06
Nodes (82): serverSnapshot, useEarnEvents(), CARRY_CAP, carryAdd(), CarryEntry, carryPrune(), carryRemove(), chunk() (+74 more)

### Community 60 - "FishingView.tsx"
Cohesion: 0.11
Nodes (28): CAST_ERRORS, coarsePointer(), initialEasyReel(), isTyping(), LOST, PondGameProps, Toast, vibrate() (+20 more)

### Community 61 - "room.ts"
Cohesion: 0.14
Nodes (30): admitted(), Attachment, farewell(), GHOST_MS, HELLO_TIMEOUT_MS, holdsOf(), homeOf(), MAX_WAITING_PER_IP (+22 more)

### Community 62 - "minimap.ts"
Cohesion: 0.04
Nodes (60): place(), JOBS, NpcRoomInfo, FLAT, guides(), NpcFrame, NpcView, PROJECTED (+52 more)

### Community 63 - "getStorage"
Cohesion: 0.08
Nodes (31): CONTENT_TYPES, GET(), PUT(), listPieces(), pieceImageUrl(), PieceRow, toPieceDto(), addPondPhoto() (+23 more)

### Community 64 - "DecorDrawer.tsx"
Cohesion: 0.13
Nodes (17): DecorDrawer, DecorDrawerProps, SLOT_LABELS, Tab, TABS, categoryOf(), DrawerCategory, FINISH_SLOTS (+9 more)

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
Cohesion: 0.15
Nodes (7): encodeStored(), parseStored(), readStored(), writeStored(), deepEq(), SyncStore, upgrade()

### Community 70 - "wire.ts"
Cohesion: 0.14
Nodes (7): INTERPOLATION_DELAY_MS, PEER_TIMEOUT_MS, PeerTable, positionAt(), Sample, look, Peer

### Community 71 - "LandingFx"
Cohesion: 0.20
Nodes (11): glowSprite(), LandingFx(), onClick(), onVisibility(), psst(), spawnMist(), tick(), Mist (+3 more)

### Community 72 - "Confirmed issues"
Cohesion: 0.11
Nodes (18): Confirmed issues, E2E-002 — Valid edge placement rejected through floating-point precision, E2E-003 — One owned prop can be placed multiple times, E2E-004 — Reload before autosave silently loses the latest placement, E2E-005 — Failed save and failed Done have no visible mobile explanation, E2E-006 — Restoring connectivity does not retry a failed draft save, E2E-007 — Keyboard activation cannot place drawer items, E2E-008 — Creating an account from My Room leaves the signed-in user on the sign-in prompt (+10 more)

### Community 73 - "domain/guestboard.ts"
Cohesion: 0.13
Nodes (21): GET(), StickyNoteProps, decodeCursor(), encodeCursor(), GuestNoteInput, GuestNoteRejected, listGuestNotes(), NoteRow (+13 more)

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

### Community 85 - "wallet/body.ts"
Cohesion: 0.19
Nodes (16): PER_MEMBER, POST(), baitIdOf(), integerOffset(), isRecord(), itemIdOf(), MAX_CLAIM_BATCH, MAX_WALLET_BODY_BYTES (+8 more)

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
Nodes (42): ClosetView(), close(), onKeyDown(), shuffle(), tapMiddle(), wearAt(), LISTS, PLACE (+34 more)

### Community 93 - "stage.ts"
Cohesion: 0.04
Nodes (55): coverFloorTransition(), CameraRig, createPixelRatioGovernor(), reset(), stepTo(), PIXEL_RATIO_STEPS, pixelRatioSteps(), Renderer (+47 more)

### Community 94 - "snapshot.ts"
Cohesion: 0.23
Nodes (15): snap(), composeJpeg(), copyCanvas(), grabLayers(), Layer, loadImage(), paint(), px() (+7 more)

### Community 95 - "wardrobe.ts"
Cohesion: 0.08
Nodes (48): AtelierPage(), dynamic, metadata, allowedCharacter(), OwnedSnapshot, owns(), walletReady(), getWalletSnapshot() (+40 more)

### Community 96 - "editor.ts"
Cohesion: 0.24
Nodes (12): roomEditor, PER_EDITOR, PUT(), versionOf(), PER_MEMBER, POST(), PER_EDITOR, POST() (+4 more)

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
Cohesion: 0.13
Nodes (25): BoardScreen(), BoardScreenProps, ComposeScreen(), ComposeScreenProps, blankDraft(), GuestBoard(), GuestBoardProps, View (+17 more)

### Community 109 - "hit"
Cohesion: 0.13
Nodes (34): PER_MEMBER, PUT(), PER_MEMBER, POST(), catchIdOf(), isRecord(), MAX_POND_BODY_BYTES, pearlsOf() (+26 more)

### Community 110 - "graftCostume"
Cohesion: 0.27
Nodes (14): canvasFit(), compose(), graftCostume(), copyAccessor(), copyMaterial(), copyMesh(), copyTexture(), copyView() (+6 more)

### Community 111 - "import-home-assets.mjs"
Cohesion: 0.14
Nodes (11): DOOR, DOOR_BACKDROP, drop, FURNITURE, manifest, manifestPath, masters, ORNATE_PAPER (+3 more)

### Community 112 - "worker/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 113 - "core/tsconfig.json"
Cohesion: 0.33
Nodes (5): compilerOptions, types, extends, include, ../../tsconfig.base.json

### Community 114 - "rig.ts"
Cohesion: 0.14
Nodes (23): follow(), canvasToModel(), createRenderer(), disposeRigLayer(), Frame, loadRig(), dispose(), poseJump() (+15 more)

### Community 115 - "How to Design for Failures — ByteByteGo Newsletter"
Cohesion: 0.40
Nodes (4): How to Design for Failures — ByteByteGo Newsletter, Preview, What the article covers, Where the paywall starts

### Community 116 - "Worker instructions — DSH headless agents"
Cohesion: 0.40
Nodes (4): graphify-first codebase navigation, Keep the graph current, Product and design direction, Worker instructions — DSH headless agents

### Community 117 - "Backend"
Cohesion: 0.50
Nodes (3): AWS prerequisites, Backend, Deploying by hand

### Community 118 - "RigPreview.tsx"
Cohesion: 0.27
Nodes (10): RigPreviewPage(), NEXT, PROPS, RigPreview(), draw(), approach(), GROUNDED, rigFacing() (+2 more)

### Community 119 - "Costume gallery doorway"
Cohesion: 0.50
Nodes (3): Costume gallery doorway, Curtain colour edit, Prompt

### Community 120 - "env.ts"
Cohesion: 0.13
Nodes (13): bodyTextures, COATS, { json, bin }, manifest, maps, target, SCHEMA_DIR, isProduction() (+5 more)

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

### Community 126 - "studio/page.tsx"
Cohesion: 0.16
Nodes (18): AnalyticsPage(), dynamic, HangPage(), dynamic, StudioHome(), placePaintingAction(), returnTo(), AtelierFrame() (+10 more)

### Community 127 - "Walkthrough.tsx"
Cohesion: 0.14
Nodes (20): BACKDROP_STYLE, MoreArrow(), NavArrow(), Props, SLIDE, Walkthrough(), XIcon(), decodedFrames (+12 more)

### Community 128 - "sketchguess/lib/api.ts"
Cohesion: 0.15
Nodes (16): sameOriginUrl(), PreparedGame, decodeImage(), fetchBitmap(), fetchRound(), guarded(), InkMap, LoadedRound (+8 more)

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
Nodes (24): PresencePreviewPage(), PresencePreview(), Entry, RemoteVisitor, Connect, fetchTicket, HEARTBEAT_MS, HIDDEN_LIMIT_MS (+16 more)

### Community 133 - "layout.ts"
Cohesion: 0.14
Nodes (13): cafeAfterIndex(), computeLayout(), clear(), placeCafe(), cutRooms(), DoorSpan, HALL_DOOR_FOOT, HallRoomKind (+5 more)

### Community 134 - "session.ts"
Cohesion: 0.19
Nodes (14): GET(), PaintingRow, POST(), UPLOADS_PER_ARTIST, POST(), UPLOADS_PER_ARTIST, dynamic, HomePage() (+6 more)

### Community 135 - ".webSocketMessage"
Cohesion: 0.44
Nodes (3): attachmentOf(), Room, sendTo()

### Community 136 - "import-hall-assets.mjs"
Cohesion: 0.09
Nodes (17): BASEBOARD, CURTAIN, drop, EXPECTED, file(), manifest, manifestPath, masters (+9 more)

### Community 137 - "ScreenChrome.tsx"
Cohesion: 0.18
Nodes (13): ScreenChrome(), LockableOrientation, lockOrientation(), unlockOrientation(), useBrowserOutOfTheWay(), listeners, subscribe(), useInOwnRoom() (+5 more)

### Community 138 - "FishdexPanel.tsx"
Cohesion: 0.21
Nodes (10): POND_SIGN_NAME, JOURNAL_FAMILIES, JOURNAL_GRADES, JOURNAL_SIZE, PondDex, FishdexPanel(), FishdexPanelProps, FishJournal() (+2 more)

### Community 139 - "room-places.ts"
Cohesion: 0.14
Nodes (20): HallLayout, NpcGround, PlaceKind, atelierRoomInfo(), atelierX(), copy(), FurniturePlacement, hallCache (+12 more)

### Community 140 - "react"
Cohesion: 0.07
Nodes (49): AccountHost(), AccountSheet, NAME_ERRORS, Pending, View, AccountMode, onOpenAccount(), openAccount() (+41 more)

### Community 141 - "player-card.ts"
Cohesion: 0.09
Nodes (16): createPlayerCard(), hide(), onPointerDown(), Door, doorOf(), PlayerCard, wallpaperOf(), cozyLevel (+8 more)

### Community 142 - "epoch.ts"
Cohesion: 0.09
Nodes (32): GET(), intParam(), GET(), sketchPool, unavailable(), EMPTY, firstSlice(), memo (+24 more)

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
Nodes (47): Loading(), ColorRecall(), ColorRecallProps, Phase, readBest(), AtelierLoading(), coin, CoinFound() (+39 more)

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
Cohesion: 0.10
Nodes (33): POST(), ALLOWED, PER_VISITOR, POST(), POST(), POST(), GLOBAL, PER_IP (+25 more)

### Community 153 - "admin/route.ts"
Cohesion: 0.26
Nodes (9): PER_MEMBER, PER_MEMBER, ADMIN_MODE, ADMIN_STAMPS, buy(), lockWallet(), undoAdminUnlock(), unlockEverything() (+1 more)

### Community 154 - "run.ts"
Cohesion: 0.20
Nodes (7): admin, childEnv, client, database, fresh, migrations, target

### Community 155 - "AtelierKeeps.tsx"
Cohesion: 0.16
Nodes (20): Purse(), Stamp(), useWallet(), STAMP_ASPECT, STAMP_SVG, STAMP_URL, stampLabel(), buy() (+12 more)

### Community 156 - "Walker"
Cohesion: 0.19
Nodes (3): FloorPoint, WalkArea, Walker

### Community 157 - "wander.test.ts"
Cohesion: 0.16
Nodes (11): Job, Place, WalkState, BASE_JOB, context(), L_GROUND, mulberry32(), room() (+3 more)

### Community 158 - "useMember"
Cohesion: 0.18
Nodes (3): KeepOnOtherDevices(), Probe(), useMember

### Community 159 - "Curating the paintings (2026-11-07)"
Cohesion: 0.13
Nodes (14): hang(), 1. The registry and the table, 2. The studio's Location picker, 4. Credits, 5. Retiring self-serve artists, Building it, Curating the paintings (2026-11-07), Decided (+6 more)

### Community 160 - "themes.ts"
Cohesion: 0.06
Nodes (47): Catalogue, Data model (core), 1. Items placed against a zone edge fail to save, and the whole draft reverts, 2. One owned item can be placed many times, 3. Any save rejection throws away all unsaved work, 4. Changes made just before leaving are lost, 5. Fish trophies can be claimed without playing, High (+39 more)

### Community 161 - "names.ts"
Cohesion: 0.12
Nodes (23): Props, WalkAlone(), announceNameChange(), NameError, useVisitorName(), VisitorName, useSlot(), Code (+15 more)

### Community 162 - "Multiplayer ("other visitors") — plan v2 (Cloudflare)"
Cohesion: 0.17
Nodes (11): 0. Summary, 10. Decisions, 1. Product contract changes (approved 2026-10-31), 2. What already exists that this builds on, 3.1 Generated names (everyone has one), 3. Names, 5.1 Emotes (v1), 5. Protocol (`packages/core/src/presence/protocol.ts`) (+3 more)

### Community 163 - "ticket/route.ts"
Cohesion: 0.23
Nodes (13): GET(), PER_MEMBER, PUT(), PER_IP, POST(), presenceUrl(), exportMember(), memberName (+5 more)

### Community 164 - "empty"
Cohesion: 0.35
Nodes (8): POST(), POST(), POST(), POST(), readCapped(), checkPasswordRateLimit(), empty(), clearMemberCookie()

### Community 165 - "CrowdPreview.tsx"
Cohesion: 0.33
Nodes (7): CrowdPreviewPage(), CrowdPreview(), draw(), KINDS, Stats, Window, clearRigLayer()

### Community 166 - "tab-turn.ts"
Cohesion: 0.16
Nodes (5): createTabTurn(), TabTurn, tab(), TurnEnv, TurnMessage

### Community 167 - "museum/layout.tsx"
Cohesion: 0.33
Nodes (7): MuseumLayout(), CoinToast(), WalletProvider(), setMuseumDoors(), MuseumDoors(), MuseumStage(), publishedDoors()

### Community 168 - "rooms/art.ts"
Cohesion: 0.25
Nodes (8): AtelierArt, AtelierArtwork, HallArt, PersonalArt, ROOM_ART, RoomArt, DoorArt, CozyArt

### Community 169 - "petals.ts"
Cohesion: 0.24
Nodes (6): createDoorPetals(), DoorPetals, mulberry(), Petal, petalTexture(), PondDoor

### Community 170 - "Conn"
Cohesion: 0.27
Nodes (5): send(), connectWebSocket(), SocketHandlers, Conn, message()

### Community 171 - "Atelier: the dressing mirror, and show-don't-tell keeping"
Cohesion: 0.13
Nodes (14): Atelier: the dressing mirror, and show-don't-tell keeping, Build order, Built (2026-11-20), Decisions (2026-11-19), Follow-ups (2026-11-20), Goal, In the room, Keeping (+6 more)

### Community 172 - "personal/room.ts"
Cohesion: 0.11
Nodes (21): createDecorController(), targetRise(), isRemovedProceduralFish(), createPersonalRoom(), light(), shade(), showArrangement(), signFilter() (+13 more)

### Community 173 - "Other visitors"
Cohesion: 0.29
Nodes (6): How it plays, Other visitors, Privacy, Running it in production, Running it locally, Staying consistent

### Community 174 - "a/[slug]/page.tsx"
Cohesion: 0.31
Nodes (6): ArtistPage(), dynamic, generateMetadata(), GET(), FollowForm(), getArtistPage()

### Community 175 - "ref_node_assert"
Cohesion: 0.09
Nodes (34): SlotState, valid, defineSlot(), docBytes(), SlotDef, SLOTS, byAtThenKey(), encoded() (+26 more)

### Community 176 - "join-room.ts"
Cohesion: 0.32
Nodes (13): joinRoom(), STANDING, emit(), leaveRoom(), onNameChange(), onSayRequest(), openChat(), recordMessage() (+5 more)

### Community 177 - "visits.ts"
Cohesion: 0.06
Nodes (46): state(), PER_VISITOR, POST(), dynamic, format(), grade(), METRICS, PAGES (+38 more)

### Community 178 - "ticket.ts"
Cohesion: 0.22
Nodes (13): isCatalogItem(), decoder, encoder, fromBase64Url(), HmacKey, isOwn(), isTicket(), keyFor() (+5 more)

### Community 179 - "protocol.ts"
Cohesion: 0.17
Nodes (20): fetch(), Env, isHome(), isItem(), isName(), isPid(), isSeq(), MAX_HOLDS (+12 more)

### Community 180 - "Placement"
Cohesion: 0.07
Nodes (8): Carry, PersonalRoomProps, CozyBackdrop, GhostOptions, PlacementLayer, PlacementTheme, The closet: where every room starts (2026-11-17), Placement

### Community 181 - "Tasks"
Cohesion: 0.20
Nodes (8): Follow-ups after Phases 4–7, Personal room polish (2026-11-05), Phase 2: hall on the stage, Phase 3: one persistent stage, Phase 6: decorating mode, Phase 7: personal rooms, Stress-test fixes (2026-11-06), Tasks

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
Cohesion: 0.32
Nodes (13): createPondRoom(), approach(), busy(), finishWalk(), goTo(), leave(), move(), nearest() (+5 more)

### Community 189 - "createRemoteVisitors"
Cohesion: 0.23
Nodes (10): createRigLayer(), createRemoteVisitors(), ensureLayer(), hideSprites(), load(), placeOwn(), show(), showProp() (+2 more)

### Community 190 - "dependencies"
Cohesion: 0.22
Nodes (9): dependencies, bcryptjs@^2.4.3, obscenity@^0.4.6, sharp@^0.33.5, thumbhash@^0.1.1, sharp, thumbhash, bcryptjs (+1 more)

### Community 191 - "lib/slots/index.ts"
Cohesion: 0.13
Nodes (18): ANON_PREFIX, anonKey(), deviceKey(), isMemberSlotKey(), listKeys(), MEMBER_KEY, memberKey(), memberPrefix() (+10 more)

### Community 192 - "scripts"
Cohesion: 0.14
Nodes (14): scripts, build, db:schema, deploy:backend, dev, dev:presence, dev:web, dev:worker (+6 more)

### Community 193 - "Monets Lily Pond: exploration, UX and multiplayer QA"
Cohesion: 0.29
Nodes (6): Browser and interaction coverage, Changes made from the walkthrough, Monets Lily Pond: exploration, UX and multiplayer QA, Multiplayer and load, Practical limits, Regression checks and cleanup

### Community 194 - "walk"
Cohesion: 0.16
Nodes (13): walk(), 1. What is in this bundle, 2. How the game draws the bunny today (read from the repo, not run), 3. The rig, 4. Suggested plan, 5. Blender-side work still to do (needs Blender; the author has it with an MCP bridge), 6. Open questions for the author, Handoff: move the Tiny Museum bunny from sprite frames to a rig (+5 more)

### Community 196 - "Low"
Cohesion: 0.25
Nodes (8): 13. Pages that redirect or don't exist answer 200, 14. Error codes reveal which room slugs exist, 15. The name sign slides under the top-right buttons in Decorate, 16. Level-up celebrations can be farmed, 17. No hint of where things are after panning away, 18. Too many items is only discovered by the server, 19. Development-only: page payloads include the full room row, Low

### Community 197 - "garlandRibbon"
Cohesion: 0.33
Nodes (7): shape(), garlandRibbon(), at(), GarlandShape, Ribbon, sag(), shape

### Community 198 - "PondPanels.tsx"
Cohesion: 0.08
Nodes (27): config, SECURITY_HEADERS, Loading(), metadata, PondPage(), POND_NAME, PondLoading(), BOARD_TABS (+19 more)

### Community 199 - "createHallRoom"
Cohesion: 0.16
Nodes (21): earn(), maybeInvite(), writeSession(), createHallRoom(), buildRoom(), buildRoomContents(), cafeRoom(), tap() (+13 more)

### Community 200 - "catalog.ts"
Cohesion: 0.15
Nodes (17): shopFinishIds(), CatalogItem, CatalogKind, FREE_CHARACTERS, isBuyable(), ITEMS, ItemSlot, STARTER_PROPS (+9 more)

### Community 201 - "Medium"
Cohesion: 0.17
Nodes (12): 10. Long names run off the name sign, 11. The rooms API skips the stale-tab member check, 12. The bunny is dragged along while you pan in Decorate, 6. Failed saves are nearly invisible, and nothing retries, 7. Two tabs editing the same room overwrite each other, 8. The drawer's card row can't be scrolled on touch screens, Checked and fine, Medium (+4 more)

### Community 202 - "atelier.ts"
Cohesion: 0.04
Nodes (41): Work, AtelierActions, AtelierDoor, AtelierImage, BuiltRoom, Cardigan, CARDIGAN_NAMES, ClothingItem (+33 more)

### Community 204 - "cat.ts"
Cohesion: 0.32
Nodes (7): between(), CAT, Edge, EDGES, runLandingCat(), choosePeeker(), peek()

### Community 205 - "studio/layout.tsx"
Cohesion: 0.36
Nodes (6): StudioLayout(), Badge(), Icon(), ICONS, StudioNav(), countOpenBugReports()

### Community 206 - "AccountSheet"
Cohesion: 0.29
Nodes (9): AccountSheet(), continueAnyway(), doSignOut(), runDelete(), runName(), submit(), submitDelete(), submitName() (+1 more)

### Community 207 - "audience.ts"
Cohesion: 0.11
Nodes (22): ConfirmFollow(), dynamic, dynamic, Unsubscribe(), GET(), FollowNotice(), AnalyticsSummary, confirmFollow() (+14 more)

### Community 208 - "BunnyArtist.tsx"
Cohesion: 0.50
Nodes (4): BunnyArtist(), BunnyMood, Pencil(), POSES

### Community 209 - "Your Room: a room you can freely furnish"
Cohesion: 0.22
Nodes (8): Admin mode (gamma), Decisions (2026-11-17, with the user), Room look (web, `features/rooms/themes/cozy.ts`, `features/rooms/personal/room.ts`), Scale, Testing locally, What other games do (research, 2026-11-17), Work plan, Your Room: a room you can freely furnish

### Community 211 - "createCharacter"
Cohesion: 0.28
Nodes (8): createCharacter(), contextLost(), loadFallbackWalk(), loadKind(), loseRig(), setFrame(), Angler(), layer()

### Community 212 - "paintings/page.tsx"
Cohesion: 0.12
Nodes (21): dynamic, PaintingsPage(), createCodeAction(), deleteCodeAction(), CodeRow, CodesSection(), create(), remove() (+13 more)

### Community 214 - "PondRules.tsx"
Cohesion: 0.21
Nodes (7): gradeLabel(), journalCatch, journalFamily, BOARD_ART, PondRules(), PondRulesProps, RULES

### Community 216 - "npc-sheet.cjs"
Cohesion: 0.31
Nodes (8): CFG, closeEye(), eraseMouth(), inpaint(), sample(), sharp, [src, out, cfgPath], warp()

### Community 218 - "4. Transport: Cloudflare Durable Objects"
Cohesion: 0.25
Nodes (8): 4. Transport: Cloudflare Durable Objects, Decision (2026-10-31), Deploying, Identity cannot be forged, Local development and tests, Rooms and capacity, Shape of `apps/presence` (about 200 lines), main()

### Community 221 - "reel-report.ts"
Cohesion: 0.48
Nodes (5): landedRetryDelay(), MAX_REPORT_RETRIES, MIN_REPORT_MS, ReelFailure, reportDelay()

### Community 222 - "s3-storage.ts"
Cohesion: 0.33
Nodes (5): @aws-sdk/client-s3@^3.1121.0, @aws-sdk/s3-request-presigner@^3.1121.0, S3StorageOptions, @aws-sdk/client-s3, @aws-sdk/s3-request-presigner

### Community 223 - "setCostumeVisibility"
Cohesion: 0.50
Nodes (3): Layer, setCostumeVisibility(), setCostume()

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
- **28 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `react` to `SketchGuess.tsx`, `lib/presence.ts`, `BugReportSheet.tsx`, `FishdexPanel.tsx`, `ScreenChrome.tsx`, `Test Fakes and Helpers`, `logic.ts`, `room-events.ts`, `Museum.tsx`, `tables.ts`, `defaultStore`, `progress.ts`, `useBackgroundMusic.ts`, `app/layout.tsx`, `AtelierKeeps.tsx`, `Web Package Dependencies`, `useMember`, `DoorEditor.tsx`, `pond-api.ts`, `risk.ts`, `names.ts`, `CrowdPreview.tsx`, `museum/layout.tsx`, `pond-api.ts`, `a/[slug]/page.tsx`, `Water.tsx`, `lib/assets.ts`, `economy/store.ts`, `FishingView.tsx`, `lib/slots/index.ts`, `DecorDrawer.tsx`, `PondPanels.tsx`, `LandingFx`, `paintings/page.tsx`, `ClosetView.tsx`, `wardrobe.ts`, `RevealCard.tsx`, `GuestBoard.tsx`, `RigPreview.tsx`, `studio/page.tsx`, `Walkthrough.tsx`?**
  _High betweenness centrality (0.071) - this node is a cross-community bridge._
- **What connects `../tsconfig.base.json`, `../../tsconfig.base.json`, `../../tsconfig.base.json` to the rest of the system?**
  _5 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `RoomContents` be split into smaller, more focused modules?**
  _Cohesion score 0.051207729468599035 - nodes in this community are weakly interconnected._
- **Why does `useSound()` connect `react` to `SketchGuess.tsx`, `BugReportSheet.tsx`, `machine.ts`, `logic.ts`, `room-events.ts`, `Museum.tsx`, `tables.ts`, `progress.ts`, `AtelierKeeps.tsx`, `pond-api.ts`, `risk.ts`, `museum/layout.tsx`, `pond-api.ts`, `a/[slug]/page.tsx`, `FishingView.tsx`, `DecorDrawer.tsx`, `PondPanels.tsx`, `LandingFx`, `AccountSheet`, `ClosetView.tsx`, `wardrobe.ts`, `GuestBoard.tsx`, `Walkthrough.tsx`?**
  _High betweenness centrality (0.045) - this node is a cross-community bridge._
- **Should `Traversal` be split into smaller, more focused modules?**
  _Cohesion score 0.08292682926829269 - nodes in this community are weakly interconnected._
- **Why does `three` connect `three` to `assetUrl`, `scene/assets.ts`, `scene.ts`, `cozy.ts`, `hang-tag.ts`, `hall/room.ts`, `prepare-models.mjs`, `ambience.ts`, `Web Package Dependencies`, `rooms/art.ts`, `petals.ts`, `npc-layer.ts`, `join-room.ts`, `pond/room.ts`, `shopkeeper.ts`, `backdrop.ts`, `minimap.ts`, `atelier.ts`, `stage.ts`, `wardrobe.ts`, `rig.ts`?**
  _High betweenness centrality (0.034) - this node is a cross-community bridge._
- **Should `SketchGuess.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.08048103607770583 - nodes in this community are weakly interconnected._