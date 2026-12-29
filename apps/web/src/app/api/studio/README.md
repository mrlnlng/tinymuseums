# Studio REST API

The Defold Studio talks to the same core functions as the web Studio's server actions. Every
route here goes through `apps/web/src/features/studio/service.ts`; the web actions call the
same service, so the rules do not drift.

## Auth and transport

- **Artist session only.** Every route except `POST /api/studio/sign-in` and
  `POST /api/studio/sign-out` requires the `HttpOnly` `tm_session` artist cookie. The
  signed-in artist must also be the hall owner (`HALL_OWNER_EMAIL`). This is the same check
  as `requireArtist` / `isHallOwner` in `apps/web/src/shared/lib/session.ts`.
  - no session → `401 { "error": "unauthorized" }`
  - a valid artist session that is not the owner → `403 { "error": "forbidden" }`
- `POST /api/studio/sign-out` is cookie-only, like `signOutAction`: it needs no live session,
  destroys the token when one is present and always clears the cookie. It still needs the
  same-origin guard.
- **Never send the member credential.** `tm_member` and the native member bearer are a
  different account system and are not accepted as an artist session.
- The game is served same-origin at `/` and `/__defold`, so its `fetch` calls carry the
  cookie. Do not copy the cookie into a header.
- **Mutations** (`POST`, `PUT`, `DELETE`) must come from this site's origin
  (`PUBLIC_BASE_URL`; loopback matching the request `Host` is accepted outside production)
  and, when there is a body, use `Content-Type: application/json`. Otherwise
  `403 { "error": "forbidden" }`.
- **Responses** are JSON. Errors use `{ "error": "<message>" }` plus a `4xx` status.
  `POST /api/studio/publish` also returns `checks` on failure.
- Sign-in sets `tm_session`; sign-out deletes it. Both are cookie-only, so no token is ever
  returned in the body.

## Routes

### Session

| Method | Path | Body | Success | Other |
| --- | --- | --- | --- | --- |
| `GET` | `/api/studio/session` | — | `200 { "artist": { "id", "name", "slug", "email", "status" } }` | `401`, `403` |

`name` is the artist's display name. Use this at startup to decide whether the Studio can open.

### Overview

| Method | Path | Body | Success | Other |
| --- | --- | --- | --- | --- |
| `GET` | `/api/studio/overview` | — | `200 StudioOverview` | `401`, `403` |

`StudioOverview` is the same object the web `/studio` page renders (`studioService.overview`): the
artist, whether the wall is hidden, counts (paintings, hanging/storage, empty frames, missing
details, wall views, open bugs), the waiting locations and doors, each room with its door and
preview counts, the empty frames and paintings that need a look, and the Studio's links. The web
page and this route read the one function, so their counting rules cannot drift.

### Sign-in / sign-out

| Method | Path | Body | Success | Other |
| --- | --- | --- | --- | --- |
| `POST` | `/api/studio/sign-in` | `{ "email": string, "password": string }` | `200 { "artist": {...} }`, sets `tm_session` | `400`, `401` bad credentials, `403` not the owner, `429` rate limited |
| `POST` | `/api/studio/sign-out` | — | `200 { "ok": true }`, clears `tm_session` | `403` cross-origin only; no live session needed |

Sign-in is rate limited per IP (`10 / 15 min`) and per email (`10 / 15 min`).

### Artist wall

| Method | Path | Body | Success | Other |
| --- | --- | --- | --- | --- |
| `POST` | `/api/studio/publish` | — | `200 { "ok": true, "checks": PublishCheck[] }` | `400` with `{ "error", "checks" }` when the checklist fails |
| `POST` | `/api/studio/unpublish` | — | `200 { "ok": true }` | `401`, `403` |
| `POST` | `/api/studio/publish-all` | — | `200 { "ok": true }` | `400 { "error" }` on the first location that cannot publish |

`publish-all` mirrors the web: it publishes each waiting location in turn and then the doors.
It is **not atomic**; a failure halfway leaves earlier locations live and returns the error
for the first one that stopped.

`PublishCheck` is `{ code, label, ok, detail }`.

### Paintings

| Method | Path | Body | Success | Other |
| --- | --- | --- | --- | --- |
| `GET` | `/api/studio/paintings` | — | `200 { "paintings": StudioPainting[] }` | `401`, `403` |
| `GET` | `/api/studio/paintings/[id]` | — | `200 { "painting": StudioPainting, "placement": PlacementInfo }` | `401`, `403`, `404` not your painting |
| `PUT` | `/api/studio/pieces/[id]` | `{ "title", "description"?, "shopUrl"?, "wallpaperUrl"? }` | `200 { "ok": true }` | `400` bad title/link, `404` not your painting |
| `DELETE` | `/api/studio/pieces/[id]` | — | `200 { "ok": true }` | `401`, `403` |

`shopUrl` and `wallpaperUrl` must start with `http://` or `https://`; send `null` or `""` to
clear one. The id is the painting's `pieces.id` (the `id` from the existing painting lists).

`GET /api/studio/paintings` is the library, including processing and rejected pieces the room
route omits. `StudioPainting` carries the editor fields (`id,title,description,shopUrl,
wallpaperUrl,imageUrl,aspect,status,error`), the web's list `tag`/`tagKind`, `hungAt`, and the
`placementTarget` string the place route takes. `placement` is `{ current, where, options }`,
where each option is `{ target, label, current }`. This is the same composition the web
`/studio/paintings` page renders (`paintingsService.library`).

The binary upload flow is unchanged and lives outside this transport:

1. `POST /api/studio/uploads/presign` — `{ contentType, digest, bytes }`
2. `PUT <presigned URL>` with the returned headers
3. `POST /api/studio/pieces` — `{ contentType, digest, title, description?, shopUrl?, wallpaperUrl? }`

Both upload calls run through `apps/web/src/features/studio/upload-service.ts` behind the same
artist/owner gate and same-origin JSON guard as the other mutations. The game's HTML5 Studio
picks the file, hashes it with `crypto.subtle`, and PUTs it from the page; native has no picker.

### QR codes

| Method | Path | Body | Success | Other |
| --- | --- | --- | --- | --- |
| `GET` | `/api/studio/codes` | — | `200 { "baseUrl": string, "codes": [{ "token", "placement", "scans", "link" }] }` | `401`, `403` |
| `POST` | `/api/studio/codes` | `{ "placement": string }` | `201 { "ok": true, "token": string }` | `400` empty placement, `409` a live code already exists for that placement |
| `DELETE` | `/api/studio/codes/[token]` | — | `200 { "ok": true }` | `401`, `403` |

The public link is `{PUBLIC_BASE_URL}/q/{token}`. `GET` returns only live codes (a revoked code
is omitted) and the same `baseUrl` the web page prints; the game uses it to copy the link.

### Moderation

| Method | Path | Body | Success | Other |
| --- | --- | --- | --- | --- |
| `GET` | `/api/studio/bugs?resolved=` | — | `200 { "resolved", "reports", "open" }` | `401`, `403` |
| `GET` | `/api/studio/guestboard?cursor=` | — | `200 { "notes": GuestNote[], "nextCursor": string \| null }` | `401`, `403` |
| `DELETE` | `/api/studio/guestboard/[id]` | — | `200 { "ok": true }` | `401`, `403` |
| `POST` | `/api/studio/bugs/[id]/resolved` | `{ "resolved": boolean }` | `200 { "ok": true }` | `400` body is not a boolean, `401`, `403` |

Bug reports: `resolved=true` is the fixed list, anything else is open; reports are newest first
(core limit 200) with their stored `message`, `contact`, `page`, typed `context`, `createdAt` and
`resolvedAt`. `open` is the open count, so the tabs can show it on either list. The web page reads
the same `bugsService.list`, so its filter cannot drift from this route.

The guest-board list is the web page's own read: newest first, 50 per page, `cursor` from the
previous answer's `nextCursor`. No cursor (or an empty one) is the first page.

Hiding a guest note is a soft hide. The public `GET /api/guestboard` is cached for 10 s
(`stale-while-revalidate=60`), so a hidden note can linger in that cache window.

### Hang board (locations / room drafts)

| Method | Path | Body | Success | Other |
| --- | --- | --- | --- | --- |
| `GET` | `/api/studio/hang?room=` | — | `200 HangBoard` | `401`, `403`, `404` no locations |
| `POST` | `/api/studio/locations/place` | `{ "id": paintingId, "target": string }` | `200 { "ok": true, "label"?: string }` | `400` unknown painting/spot/location, `404` room gone |
| `POST` | `/api/studio/locations/nudge` | `{ "location", "id", "by": "up" \| "down" }` | `200 { "ok": true }` | `400`, `404` |
| `POST` | `/api/studio/locations/publish` | `{ "location": string }` | `200 { "ok": true, "label": string }` | `400` could not publish, `404` unknown location |
| `POST` | `/api/studio/locations/discard` | `{ "location": string }` | `200 { "ok": true }` | `400`, `404` |

`target` is the same string the web Hang board uses:

- `"none"` — take the painting down (draft only)
- `"<location>|end"` — put it at the end of a row
- `"<location>|<paintingId>"` — put it after that painting in a row
- `"<location>|<spot>"` — put it in a fixed frame (for example `"atelier|bruce.left"`)

Placing changes drafts only. Publish the location (or `publish-all`) to make it live. A
painting can only hang in one location; placing it removes it from the others' drafts.

`GET /api/studio/hang` is the board's read model: `{ states, state, works, tray }`. `states` is
every location's `LocationState` (room tabs, spots or row, live copies, `unpublished`); `state` is
`?room=` or the first location; `works` maps every painting the wall or tray can show to
`{ id, title, imageUrl, aspect, elsewhere }`; `tray` is the finished works not on this wall, storage
first then paintings hanging elsewhere. The web `/studio/hang` page reads the same
`hangService.board`, so the two boards cannot drift. Each move is one request (a cross-room move is a
single `place`, never two draft writes), and publish/discard act on one location at a time.

### Reports

| Method | Path | Body | Success | Other |
| --- | --- | --- | --- | --- |
| `GET` | `/api/studio/visits?days=1\|7\|30` | — | `200 VisitSummary` | `401`, `403` |
| `GET` | `/api/studio/analytics` | — | `200 AnalyticsSummary` | `401`, `403` |

`days` defaults to `7`; any other value is the same default.
`VisitSummary` is a visits report (totals, reach, paintings, features, days,
landing pages). `AnalyticsSummary` is who came by: wall and work views,
enquiries, followers, scans by placement and the most-looked-at works. The
routes read `apps/web/src/features/studio/visits-service.ts`; the performance
route reads `apps/web/src/features/studio/performance-service.ts`. The performance report
is the web's one; the game sends no Core Web Vitals, so it shows whatever the website measured.

### Doors

| Method | Path | Body | Success | Other |
| --- | --- | --- | --- | --- |
| `GET` | `/api/studio/doors` | — | `200 DoorsEditorData` | `401`, `403` |
| `PUT` | `/api/studio/doors` | `{ "doors": MuseumDoor[], "doorFormat": 2, "draftRevision": string }` | `200 { "ok": true, "draftRevision": string }` | `400` the whole set was rejected, `409` the draft changed since it was read |
| `POST` | `/api/studio/doors/publish` | — | `200 { "ok": true, "draftRevision": string }` | `401`, `403` |
| `POST` | `/api/studio/doors/discard` | — | `200 { "ok": true, "draftRevision": string }` | `401`, `403` |

An installed editor that knows nothing of anchors sends only `doors`: its save always wins, any
`anchorId` in it is ignored, and each stored `anchorId` stays with its door unless the door's
`room` or `to` changed. Any other `doorFormat` is a `400`.

`DoorsEditorData` is everything the web page renders and the game editor needs:
`{ draft, published, unpublished, draftRevision, paintings, rooms, styles, limits }`. Every hall
door in `draft` and `published` carries the `anchorId` it stands at. `paintings` are the
hall's published paintings in walking order (`title`, `imageUrl`, `w`, `h`); `rooms` and
`styles` are the core's `DOOR_ROOMS` / `DOOR_STYLES`; `limits` carries the scale, label,
guide and door-count limits. The page and this route read one `doorsService.state()`, so the
wall the game draws cannot drift from the web page.

The editor owns its copy and saves the whole set; the server re-checks it with the same
`checkDoors` rules before keeping it. `MuseumDoor` is defined in
`packages/core/src/rooms/doors.ts`.

## Code map

- `apps/web/src/features/studio/service.ts` — the shared business logic (validation, core calls,
  status mapping). Both the actions and these routes call it; its `saveDoors` / `publishDoors` /
  `discardDoors` delegate to `doors-service.ts`.
- `apps/web/src/features/studio/doors-service.ts` — the Doors editor's read composition (draft,
  live copy, hall paintings, room/style/limit metadata) and its three writes, shared by the web
  page, the server actions and the game routes. `doors-http.ts` is their route shell.
- `apps/web/src/features/studio/http.ts` — the HTTP shell: 401/403 session gate, origin/JSON
  guard, body parsing, result-to-status mapping.
- `apps/web/src/app/api/studio/_lib/studio.ts` — production wiring of the shell.
- `apps/web/src/features/studio/actions.ts` — the existing Next server actions (same service).
