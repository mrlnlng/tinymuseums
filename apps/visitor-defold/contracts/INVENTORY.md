# Server contract inventory, v1

The routes the Defold player will call, read from the route handlers at `apps/web/src/app/api/` (repo at
`7965d7d`). Plan section 4. Nothing here changes the server.

## Identity and the write guard, everywhere

- **Member identity is the `tm_member` cookie only** (`shared/lib/member-route.ts`). `memberFromRequest`
  also requires the `X-TM-Member` header to equal the cookie's member id, else `409 member_mismatch`
  (a stale tab cannot act for whoever signed in last). No cookie: `401 unauthorized`.
- **Writes are same-origin** (`shared/lib/mutation-guard.ts`): the `Origin` header must be the public base
  URL (outside production, a loopback origin equal to the `Host`), and most writes must be
  `application/json`. Otherwise `403 forbidden`. An installed app sends no browser origin: **every member
  write below refuses a native client today.** Phase 3's native identity has to add a path, additively.
- Reads that use `currentMember()` directly (wallet, pond state, dex, bounties, photos list) need only the
  cookie, not `X-TM-Member`.
- Bodies are capped per route; over the cap is `413` with no body. Unparseable JSON is `400 invalid`.
- Rate limits answer `429` with `retry-after` (`limited()`); the per-member and per-IP windows are in each
  row. A `429` is always safe to retry after the stated time.
- The artist session (`tm_session`) appears only in `rooms/[slug]` (read), the room-editing routes (where
  the hall-owner artist may edit hall rooms) and the studio. The game sends it only from the hall arranger on same-origin html5 (see "Hall arranger from the game"); the installed apps never do.

Legend for **duplicates**: *refused* means the server recognises a repeat and changes nothing; *repeat
changes nothing* means a repeat is harmless by construction; *not protected* means a repeat performs the
action again; *unverified* means the core function was not read for this.

## Hall and art

| Route | Who | Fields | Answers | Errors | Duplicates, retry |
| --- | --- | --- | --- | --- | --- |
| `GET /api/hall` | anyone | `epoch`, `after` (0..1e6), `limit` (1..1000, capped at 12), `stable=1` (added in Phase 3: see below) | `{ epochId, revision, slots[{ index, display{ pieceId, artistId, slug, artistName, title, statement, description, canvas{w,h}, image{ url, avifUrl, thumbhash, width, height } } }], nextIndex, totalSlots, maxAgeSeconds }`; cache 30 s | `400 Invalid page`, `400 Invalid epoch`; no epoch: empty page | read; retry freely |
| `GET /api/media/[...key]` | anyone; owner-only keys need the owner | path | the file; public immutable, or `private, no-store` for owner-only keys | 404, also for someone else's owner-only file | read |
| `GET /api/sketch` | anyone | `round` (0..10000), `epoch` | a round; cache 300 s | `400`, `404 The hall is empty` / `Not enough sketches yet` | read |

**Stable indices** (added in Phase 3, plan 4.5): without `stable=1` the route numbers the visible slots
at read time, so a takedown mid-visit renumbers every later slot and a client that already holds some
pages skips a piece (the database test `packages/core/db-tests/hall.test.ts` shows it). With `stable=1`
each slot keeps its epoch index, and a slot no longer on view comes back as
`{ index, display: null, withdrawn: true, canvas: { w, h } | null }`, keeping its place on the wall. The
Defold hall asks for `stable=1` and shows a withdrawn slot as its empty frame, with nothing to tap.

**Revision and cache age** (added in Phase 3, plan 4.5): every hall answer carries `revision`, one value
for the whole epoch (frame keys and versions, text, artist status, takedowns; `hallRevision` in
`domain/epoch.ts`). It is equal while nothing shown changes. It also carries `maxAgeSeconds` (604800): show
cached pages for at most that long, and on launch, on resume or past that age refetch the first page and
keep the cache only while `revision` matches.

**Owner-only media** (plan 4.5, `media/audience.ts`): `members/<id>/…` and `artists/<id>/originals/…` are
served only to their owner (member cookie or bearer, or the artist session). A not-yet-live artist's
`derivatives`/`pieces` files go only to that artist. These answers are `private, no-store`, are never
redirected to the CDN, and are 404 for anyone else. Pond photo URLs point at the app's `/api/media`, not the
CDN. Live art is unchanged. Production still needs the CDN to refuse `members/*` and `artists/*/originals/*`.

`GET /api/bootstrap` (added in Phase 3, plan 4.1): what the web player gets from its pages, versioned so
fields are only added. v1: `{ v: 1, doors: [{ id, to, x, style, scale, under, width, height }] }`, the
hall's published doors with sizes resolved by `rooms/doors.ts`; public, cached 60 s. The Defold hall
starts from its bundled copy (`assets/hall-pages/epoch-33/doors.json`) and lays out again with the live
doors.

Also on `GET /api/bootstrap` (still `v: 1`, fields only added):
- `?atelier=1` adds `atelier: { spots: { [zone]: { pieceId, title, description, imageUrl, width, height } } }`,
  the same `spotPaintings('atelier')` the atelier page shows; empty on a database error, as the page.
- `?room=<slug>` adds `room: { slug, theme, placements, ownerName, open, canEdit, width }`, the room page's
  own view (`roomPageView`): published placements only, `ownerName` a display name or null, `width` the
  bought closet size for a cozy room. 404 `{ error: "not_found" }` when the room is unknown or the caller may
  not enter it (a closed personal room is for its owner only; shared and open rooms for anyone). Identity is
  the member cookie or a native bearer token, plus the hall-owner artist session for `canEdit` on shared
  rooms; no emails or member ids. When the owner's Christmas tree (`prop:advent-tree`) stands in the room,
  `tree: [{ day, x, y }]` lists the treats hung on it (from their `advent` slot, oldest first). Cache: public 60 s without `room`, `private, no-store` with it. Drafts stay
  on `GET /api/rooms/[slug]`; the caller's own room slug comes from `POST /api/rooms/home`. Checked against a
  production build (owner, other member, guest, opened and closed again, malformed slugs, a bad bearer with
  a valid cookie).

## Member

| Route | Guard | Fields | Answers | Errors | Duplicates, retry |
| --- | --- | --- | --- | --- | --- |
| `GET /api/me` | cookie | - | `{ member: { id, email } \| null }` | - | read |
| `POST /api/me/sign-in` | origin + JSON; 10/15 min per IP, 500/h all; password limiter per email | `email`, `password` (56 KB) | `{ id, email }` + cookie | `400 bad_credentials`, 403, 429 | a repeat signs in again (new session); safe |
| `POST /api/me/sign-up` | origin + JSON; 10/h per IP, 300/h all | `email`, `password` | `{ id, email }` + cookie; welcome grant | `400 <error>` | refused by email (`on conflict (email) do nothing` in core); safe |
| `POST /api/me/sign-out` | member + origin | - | 204 | 401, 409 | repeat after success is 401; harmless |
| `POST /api/me/delete` | member + origin + JSON; password limiter | `password` | 204 | `400 bad_credentials` | after success the member is gone (401); do not retry blindly |
| `GET /api/me/export` | member (cookie + header) | - | member export + `wallet` | 401, 409 | read |
| `GET /api/me/slots` | member | - | `{ slots }` | 401, 409 | read |
| `PUT /api/me/slots/[name]` | member + origin + JSON; 60/min | `version` (int ≥ 1), `doc` (object) | `{ version, doc }` merged | `404 unknown_slot`, `413`, `409 version_ahead`, `400 invalid` | merge per register with timestamps (`slots/outfit.ts`): a repeat merges to the same doc; safe |

## Wallet

| Route | Guard | Fields | Answers | Errors | Duplicates, retry |
| --- | --- | --- | --- | --- | --- |
| `GET /api/wallet` | cookie | `tz` | wallet for the local day | `401 signed_out` | read |
| `POST /api/wallet/claim` | member + origin + JSON; 60/min | single or batch claims (`parseWalletClaim`), `tz` | `{ granted, balance, ... }` | `400 invalid` | **refused** by `claim_key` (`coin_claims`): a repeat grants 0 with `already: true`; retry safe |
| `POST /api/wallet/buy` | member + origin + JSON; 20/min | `itemId` | wallet | `400 unknown_item`, `402 insufficient` | **repeat changes nothing**: an owned item returns the wallet uncharged; retry safe |

## Pond

| Route | Guard | Fields | Answers | Errors | Duplicates, retry |
| --- | --- | --- | --- | --- | --- |
| `GET /api/pond/state` | cookie; 120/min | `bait` (default worm), `chain=1` | pond state, including `bucket` (`{[itemId]: count}` fish and junk), `junk` (the junk slice, kept for older clients), and `prices` (`{[itemId]: stamps}` for every fish and junk id) | `401 signed_out`, `400 unknown_bait` | read |
| `POST /api/pond/cast` | member + origin (JSON not required); 40/min | optional body (bait, wager, chain) | a signed cast ticket | `402 no_bait` / `insufficient`, `400 wager_cap` / `no_chain` / `invalid_bait` / `invalid_wager` | not protected: a repeat casts again (and may spend bait); after an unknown outcome reload `pond/state` |
| `POST /api/pond/reel` | member + origin + JSON; 120/min | the cast ticket | the catch | `400 expired`, `400 used_ticket`, ... | **refused**: a reused ticket is `used_ticket`; retry safe, then read the journal |
| `POST /api/pond/net` | member + origin; 20/min | - | wallet / pond | `402 insufficient`, `409 owned` | repeat is `409 owned`; safe |
| `POST /api/pond/scoop` | member + origin; 60/min | - | the catch | `409 no_net`, `429 too_soon` (2,500 ms apart) | not protected (no operation id); a fast repeat is `too_soon`. After an unknown outcome reload |
| `GET /api/pond/dex` | cookie; 120/min | - | the journal | 401 | read |
| `GET /api/pond/photos` | cookie; 120/min | - | `{ photos }` | 401 | read |
| `POST /api/pond/photos` | member + origin, `image/jpeg`; 30/h | JPEG ≤ `POND_PHOTO_MAX_BYTES` (1,500,000); optional `Idempotency-Key` header (16-64 of `[A-Za-z0-9_-]`) | `201 { photo }`, or `200 { photo }` for a repeat | `403 no_camera`, `400 invalid` (also a malformed key), `413`, `409 album_full`, `415` | **refused with a key** (added in Phase 3): the same key returns the photo already saved, even for racing retries; without a key a repeat stores a second photo |
| `DELETE /api/pond/photos/[id]` | member + origin; 60/min | uuid | `{ ok: true }` | `404 not_found` | repeat is 404; safe |
| `POST /api/pond/bait` | member + origin + JSON; 20/min | bait id | wallet / bait counts | `400 unknown_bait`, `402 insufficient` | unverified (core `buyPondBait` adds to a count, so likely not protected) |
| `POST /api/pond/bait-chain` | member + origin + JSON; 30/min | `catchId` | chain bait | `400 not_chainable`, ... | unverified |
| `POST /api/pond/trade` | member + origin + JSON; 20/min | `item` (a fish id or junk id), optional `count` (integer, default 1); the old `junk` one-item body still works | `{ stamps, balance, bucket, junk, item, sold: { item, count, price, stamps }, state }`; fish pay the server's listed price (one landed-fish value), boot 8, tin-can 5, old-tire grants `prop:tire-swing` once or pays 15 after; `item` is the granted prop or null | `400 unknown_item` (legacy `unknown_junk`), `400 invalid_count`, `409 no_item` (legacy `no_junk`) | **refused**: the bucket rows are removed in the same transaction as the credit, so a retry is `409 no_item`; safe. Because the atomic transaction can still have an unknown outcome, read `pond/state` before retrying |
| `POST /api/pond/exchange` | member + origin + JSON; 20/min | pearls, `tz` | wallet | `400 invalid`, `402 insufficient` | unverified (daily stamp limit server-side) |
| `GET /api/pond/bounties` | cookie; 120/min | - | bounties | 401 | read |
| `POST /api/pond/bounties/claim` | member + origin + JSON; 30/min | `id` | claim result | `400 invalid`, ... | unverified |
| `GET /api/pond/feed` | anyone; 120/min per IP | - | 20 recent catches; cache 15 s | 429 | read |
| `GET /api/pond/leaderboard` | anyone (cookie optional); 120/min per IP | `board` (biggest, haul, rarest), `period` (week, all) | board; private when signed in | `400 invalid_board` / `invalid_period` | read |
| `GET /api/pond/special` | anyone | - | `{ day, ..., pearls }`; cache to midnight UTC (max 300 s) | - | read |

### Fish bucket and Wade's trade (server-authoritative)

Landing a fish adds it to the member's bucket instead of paying catch stamps; sunken-treasure
stamps, the daily special, bounties, wagers and the chain still pay on landing. The journal row keeps
the catch-time value as `pearls`, so the `haul` board and the stamp bounty are unchanged. The bucket
and prices are read from the server, never computed by the client:

```json
GET /api/pond/state
{
  "stamps": 12,
  "bucket": { "star-snapper": 2, "blobfish": 1, "boot": 1 },
  "junk": { "boot": 1 },
  "prices": { "star-snapper": 1, "crab": 1, "puffer": 1, "blobfish": 4, "boot": 8, "tin-can": 5, "old-tire": 15 },
  "bait": {}, "streak": 2, "chain": { "level": 0, "pot": 0 }, "lucky": 0, "pity": 3,
  "wageredToday": 0, "ownsNet": false, "moon": "other",
  "odds": { "tiers": { "common": 0.63, "uncommon": 0.28, "rare": 0.06, "legendary": 0.03 },
            "payouts": { "common": 1.4, "uncommon": 3.2, "rare": 15, "legendary": 30 } }
}
```

`state.bucket` is the species total (variants summed). `state.fish` lists the bucket's fish by variant, so a client can
name the fish actually caught: `[{ "item": "star-snapper", "variant": "golden", "count": 1 }, ...]`. A trade may add
`"variant": "golden"` to sell that exact kind (`409 no_item` when none is held); without it the species sells plainest
first.

`POST /api/pond/reel` and `POST /api/pond/scoop` carry the same `state`, and their `catch` adds
`tradePrice` (the server price for that fish) beside the catch-time `stamps` value.

```json
POST /api/pond/trade        {"item": "blobfish", "count": 1}
POST /api/pond/trade        {"item": "boot", "count": 2}
POST /api/pond/trade        {"junk": "boot"}          // old one-item body
{
  "stamps": 20, "balance": 20,
  "bucket": { "star-snapper": 2, "boot": 1 },
  "junk": { "boot": 1 },
  "item": null,
  "sold": { "item": "blobfish", "count": 1, "price": 4, "stamps": 4 },
  "state": { "...": "same shape as GET /api/pond/state" }
}
```
`400 unknown_item` (legacy `unknown_junk`), `400 invalid_count`, `409 no_item` (legacy `no_junk`).
A retry after an unknown outcome is safe but returns the 409 because the bucket rows are already gone;
read `pond/state` to confirm. The first old tire still grants `prop:tire-swing` (then `item` is that
prop and `sold.stamps` is 0 for it); later tires pay 15 each.

## Rooms

| Route | Guard | Fields | Answers | Errors | Duplicates, retry |
| --- | --- | --- | --- | --- | --- |
| `GET /api/rooms/[slug]` | cookie optional, artist session optional | - | `{ slug, theme, kind, published, canEdit, draft?, draftVersion?, open, owner? }` | `404 not_found` (also when not allowed to view) | read |
| `PUT /api/rooms/[slug]/draft` | editor (`rooms/editor.ts`): can edit, personal room needs `X-TM-Member`, origin + JSON; 120/min | `placements`, `version` | `{ ok, version }` | `409 conflict` with the server's `{ version, draft }`, `404`, `400 invalid` with `reason`, `413 too_large` | optimistic version check: a stale write is refused with the current draft; the client merges or reloads |
| `POST /api/rooms/[slug]/publish` | editor; 20/min | optional `version` | `{ ok, publishedAt }` | `409 conflict`, `400 invalid` | repeat publishes the same draft again; safe |
| `POST /api/rooms/[slug]/open` | editor of a personal room; 30/min | `open` (boolean) | `{ open }` | `404`, `400 invalid`, `413` | sets a value; safe |
| `POST /api/rooms/home` | cookie (no origin check, no body); 30/min | - | `{ slug }` (creates the room once) | `401 unauthorized` | repeat returns the same room; safe |
| `POST /api/rooms/closet` | admin mode only | - | `{ slug }` | 404 outside admin mode | not for the game |

## Social

| Route | Guard | Fields | Answers | Errors | Duplicates, retry |
| --- | --- | --- | --- | --- | --- |
| `POST /api/presence/ticket` | origin + JSON (no member required); 120/h per IP | `room`, `seed` | `{ ticket, exp, url }`; ticket carries `pid`, `name`, `room`, `exp`, owned piece and character items, `home` | `404 off`, `403 forbidden` (room not viewable), `400 invalid` | a new ticket each time; safe |
| `GET /api/guestboard` | anyone | `limit`, `cursor` | a page; cache 10 s | `400 Invalid limit` | read |
| `POST /api/guestboard` | none (IP rate limit in core) | `name`, `message`, `color`, `tzOffset` | `201 { note }`; grants a note reward to a signed-in member | rejected / rate-limited responses from core | **not protected**: a repeat posts twice |
| `POST /api/visit` | none; 240/h per visitor | visit report (4 KB) | 204 | 400, 413 | analytics; fire and forget |
| `POST /api/follow` | none; 10/h per IP | `slug`, `email` | `{ ok, message }` | 400, 429 | core `follow`; unverified |

## Installed apps (added in Phase 3, plan 4.2)

The cookie path above is unchanged. An installed app signs in through the system browser and then sends
`Authorization: Bearer <token>` with `X-TM-Member: <its member id>`.

1. The app makes a PKCE pair (`verifier`, `challenge = base64url(sha256(verifier))`) and a random `state`,
   and opens `GET /native/sign-in?challenge=..&state=..` in the system browser.
2. There the visitor signs in (or already is), and the page calls `POST /api/me/native/code`: a web
   session only (`memberMutation`: cookie, `X-TM-Member`, our Origin, JSON; a bearer session gets 403),
   10/min per member, body `challenge` (43 base64url chars). Answers `{ code, expiresAt }`: one use, 120 s.
   `400 invalid` for a malformed challenge.
3. The page sends the browser to the fixed `tinymuseums://auth?code=..&state=..`; nothing in the URL can
   change where the code goes. The app checks `state`.
4. The app calls `POST /api/native/token` with `{ code, verifier }`: no Origin needed, 20 per 15 min per
   IP. Answers `{ token, expiresAt, member: { id, email } }` (`no-store`), or `400 invalid_code` for an
   unknown, expired or spent code or a verifier that does not match. The first attempt spends the code,
   right or wrong.

Rules (`member-session.ts`, `member-route.ts`, `mutation-guard.ts`):
- A native token is a `member_sessions` row with `kind = 'native'` (180 days, sliding, like a web
  session). With an `Authorization` header only a native session counts and the cookie is not read; a
  web session counts only as the cookie. A native session never sets a cookie.
- Member writes with a native session skip the Origin check (CSRF does not apply to a header a browser
  never sends by itself) but keep `X-TM-Member` and the JSON content type. Sign-in and sign-up stay
  browser only.
- `POST /api/me/sign-out` with the token deletes that session. A password change ends every other
  session, native ones included. Deleting the account deletes its sessions and codes.
- `POST /api/presence/ticket` with a native session needs no Origin and signs `kind: 'native'` with a
  60 s expiry (the room cannot ask whether the account still exists). The presence service
  (`apps/presence`) lets a socket with no Origin upgrade but marks it native; the room admits a native
  socket only with a native ticket, and a native ticket only once (its pid is kept in Durable Object
  storage until it expires). A wrong Origin is still refused.

Checked: 4 database tests (`packages/core/db-tests/members.test.ts`), unit tests for the guard, the bearer
header, the ticket field and admission, and an end-to-end run of 29 checks against a production build
with a throwaway database (replayed and intercepted codes, a forged Origin, a caller-supplied member id, a
cookie as a bearer and a token as a cookie, a bearer with someone else's cookie, sign-out, account
deletion). The presence service was not run end to end here at first; the presence stream's lab later ran it under wrangler dev, with a native-ticket client admitted without an Origin. Plan 4.2 asks for a
review by someone other than the author before this ships.

### Presence from the game (presence stream)
- `POST /api/presence/ticket`, body `{ room, seed }`: room is a valid base (`hall-e0`, `atelier`, `pond`,
  `r-xxxxxxxx`); seed is an integer, random once and kept in the game's "presence" save file. The web
  build sends origin + JSON; the installed app sends its bearer token and gets a native ticket.
- `404 {"error":"off"}`: the game stays quiet and does not retry. `400`, `403` and `429` are retried with
  backoff (1, 2, 4, 8, 15, 30 s).
- Socket: `<url with http(s) changed to ws(s)>/room/<base>-s<instance>`; protocol v1 in
  `packages/core/src/presence`.

### The atelier from the game (atelier stream)
- `GET /api/wallet?tz=<minutes east of UTC>` (member cookie): kept items and balance.
- `POST /api/wallet/buy {"itemId":"<slot>:<id>"}` (member, same origin, JSON): answers with the new
  wallet. `402 insufficient` shows as short of stamps; a repeat for an owned item is uncharged.
- `PUT /api/me/slots/outfit {"version":3,"doc":{...}}` after every change, only the changed places
  restamped; the merged doc in the answer is merged back into the visit's copy.
- Guests write nothing to the server: `localStorage['tm_slot:anon:outfit']` holds `{version, doc, dirty}`,
  as the web stores it.

### Personal rooms from the game (rooms stream)
- `PUT /api/rooms/<slug>/draft {placements, version}`: `409 {error:'conflict', version, draft}` on a
  stale version. `POST /api/rooms/<slug>/publish {version}`. `POST /api/rooms/<slug>/open {open}`.
- `POST /api/rooms/home` gives `{slug}`, `401` signed out (the house button then does nothing).
- `GET /api/me/slots` / `PUT /api/me/slots/letters {version:1, doc}`: counters and seen are objects, not
  lists (400 otherwise).
- Writes carry the X-TM-Member header. Installed apps do not handle `/museum/r/<slug>` deep links yet.

### The pond from the game (pond stream)
- `GET /api/wallet` (keepsakes, for the camera), `GET /api/pond/state` (`bucket` counts and `prices`; the client never computes a trade price).
- `POST /api/pond/cast {bait}`: never retried.
- `POST /api/pond/reel`: sent at least 1.9 s after the cast reply; a landed fish is retried up to twice on
  `too_soon`, network or 5xx; `used_ticket` on a retry means it was kept.
- `POST /api/pond/photos` (image/jpeg) with a random 32-character Idempotency-Key, retried with the same
  key. `GET /api/pond/photos`: thumbnails from `photo.url`.

### The mini-games from the game (mini-games stream)
- `GET /api/sketch`: rounds fetched ahead. The answer's `image` and `detail` carry an optional `jpgUrl`,
  the JPEG of the same width (additive; the web ignores it).
- `POST /api/wallet/claim` at the end of a game, members only:
  `{source:"game", game:"sketch"|"colorrecall", score, runId, tzOffset}` with `?tz=`, X-TM-Member. Safe
  to retry: the claim key `game:<day>:<runId>` refuses a repeat.
- `GET /api/media/...` (sketch PNGs and derivative JPEGs) fetched directly.

### Economy and the guest board from the game (economy stream)
- `GET /api/wallet?tz=` (member; 401 guest). `POST /api/wallet/claim {source,...,tzOffset}` or
  `{batch,tzOffset}` (member): safe to retry, claim_key dedupes. `POST /api/wallet/buy {itemId}`
  (member): safe to retry, an owned item is not charged, `402 insufficient`.
- `GET /api/guestboard?limit=50&cursor=` (public, cached 10 s).
- `POST /api/guestboard {name,message,color,tzOffset}` (anyone): never retried, because a repeat posts
  twice; `400 {error}` rejected by moderation, `429 {error}` rate limited; a member also gets the daily
  note stamps.

### Account and support from the game (account stream)
- Account card: `GET /api/me`; `PUT /api/me/name` with `{device}` (read), `{name}` or `{seed}`;
  `POST /api/me/password {current, next}`; `POST /api/me/delete {password}`; `POST /api/me/sign-out` (web
  build; the installed app signs out through `main/account/account.script`). Web build only:
  `POST /api/me/sign-in` and `POST /api/me/sign-up {email, password}` with the cookie and the page's
  Origin. Member writes send X-TM-Member, plus `Authorization: Bearer` on installed apps. None retried.
- `POST /api/bugs` (unauthenticated JSON `{ message, contact, page, context }`): the game sends
  `page: "/museum"`; context holds userAgent, viewport, screen, dpr, touch, language, online, errors.
- `GET /native/sign-in` takes an optional `mode=create` (`nativeSignInMode`; only the exact value counts):
  the page signs up through `/api/me/sign-up` in the browser before the unchanged code handover.

### Native write coverage (P1.4)

Every route the game writes to, checked by `apps/web/src/shared/lib/mutation-guard.test.ts` (a static test
of each route's guard). "Bearer ok" means an installed app's session writes with no Origin; X-TM-Member and
the JSON content type still apply where the route asks for them.

| Route | Guard | Bearer ok? |
| --- | --- | --- |
| POST /api/wallet/claim, /api/wallet/buy | memberMutation (JSON) | yes |
| PUT /api/me/name; POST /api/me/password, /api/me/delete | memberMutation (JSON) | yes |
| POST /api/me/sign-out | memberMutation | yes |
| PUT /api/me/slots/[name] (outfit, letters) | memberMutation (JSON) | yes |
| POST /api/pond/cast, /net, /photos; DELETE /api/pond/photos/[id] | memberMutation | yes |
| POST /api/pond/reel | memberMutation (JSON) | yes |
| PUT /api/rooms/[slug]/draft; POST .../open, .../publish | roomEditor -> checkMemberMutation | yes |
| POST /api/presence/ticket | checkMemberMutation (JSON) | yes with a token; a native guest gets 403 (open question) |
| POST /api/rooms/home | currentMember | yes |
| POST /api/guestboard, /api/bugs, /api/events | none (open) | yes |
| POST /api/native/token | none (PKCE code) | n/a |
| POST /api/me/sign-in, /api/me/sign-up | checkMutation (same origin) | no: browser only by design |

### P1 foundations from the game

GET /api/me, GET /api/me/slots and PUT /api/me/slots/letters now come from `main/quests/quests.script` (the
member header, any room). POST /api/wallet/claim for games goes only through economy's outbox
(`lua/economy.lua`). The atelier no longer calls GET /api/wallet or POST /api/wallet/buy itself; economy does.

### Pond fishing view from the game (P2a)

Member routes, X-TM-Member header: GET /api/pond/state; POST /api/pond/bait `{bait}` -> `{state}` (402
insufficient, 400 unknown_bait); POST /api/pond/cast `{bait, wager?:{tier,stake}, chain?:true}` ->
`{ticket, shadow, nibbles, fight, treasure, wager, state}`; POST /api/pond/reel `{ticket, landed}`; POST
/api/pond/bait-chain `{catchId}` -> `{state}`; POST /api/pond/scoop -> `{catch, treasure, wagerWon,
chainPaid, trophyCollected, state}`; POST /api/pond/trade `{item, count?}` (or `{junk}`) -> `{stamps, balance, bucket, junk, item, sold, state}`
(400 unknown_item or legacy unknown_junk, 400 invalid_count, 409 no_item or legacy no_junk). Guests make no pond calls (local rolls only).

### Hall arranger from the game (rooms part 2)

- GET /api/rooms/hall: on entering the hall; `canEdit` decides whether "Arrange hall" shows; draft and
  published give the order.
- GET /api/rooms/paintings: the hall-owner artist's flattened pieces; 401/403 for anyone else.
- PUT /api/rooms/hall/draft `{placements}`: hallPlacements order, no version (as the web sends it); a 400
  reason goes through reasonLabel.
- POST /api/rooms/hall/publish: after a successful save; then the hall reloads.

These depend on the artist session (`tm_session`), which only same-origin html5 requests carry, so the game
now does send it there; the installed apps never see the button. Room page: a failed GET /api/rooms/[slug]
(404, including private rooms) shows the failure line.

### The atelier from the game (part 2)

- On sign-in, PUT /api/me/slots/outfit carries the merged guest-and-member outfit once (slots store.ts
  claim); the device copy (localStorage `tm_slot:anon:outfit`) is removed.
- Entering still posts the atelier secret through economy's earn (POST /api/wallet/claim). No new routes.

### The pond room from the game (P2b)

- GET /api/bootstrap?pond=1: public. Adds `pond.doors` (that room's published doors, sizes in world units).
- GET /api/pond/special, GET /api/pond/feed, GET /api/pond/leaderboard?board=&period=: public.
- GET /api/pond/bounties, POST /api/pond/bounties/claim {id}, GET /api/pond/dex, GET /api/pond/state?bait=,
  POST /api/pond/bait {bait}, POST /api/pond/net, POST /api/pond/exchange?tz= {pearls, tzOffset} (then GET
  /api/wallet): member only (401 signed_out).
- DELETE /api/pond/photos/[id]: member mutation, 404 not_found.
- POST /api/presence/ticket {room:"pond"}, then over the socket: claim/release of items pond-spot-1..3.

### Presence, part 2, from the game

- POST /api/presence/ticket: a caller with no session and no Origin (an installed-app guest) gets a guest
  name and a `kind: 'native'` ticket (60 s, single use). Browser guests with our Origin are unchanged; a
  wrong Origin still gets 403, and so does a cookie session without Origin. Rule: `isNativeGuest` in
  `apps/web/src/shared/lib/mutation-guard.ts` (tested).
- GET /api/rooms/<home> (player cards): reads `open` and `published`; anything but 200 with `open: true`
  shows a closed door.
- Presence room keys from the game: `hall-e0`, `atelier`, `pond`, `r-<slug>`.

### Hall from the game (part 2)

- GET /api/guestboard?limit=50: the hall's pinned notes, fetched once the board hangs and again after the
  board overlay closes. Guest or member, read-only.
- POST /api/wallet/claim {source:"secret", feature:"beanbag"|"helm"} through `bootstrap:/economy#economy`.
- POST /api/visit (sendBeacon): the visit report also counts features beanbag and helm.

## Letters (added in Phase 3, plan 4.4)

`PUT /api/me/slots/letters` (the slot route above, `version: 1`): `{ delivered, opened, completed }` letter
ids, `counters` by quest kind and `seen` details by quest kind (`packages/core/src/slots/letters.ts`).
Merged by unions and maxima, so a repeat changes nothing; `seen` keeps the 16 smallest details per kind.
The web player syncs a member's letters through it; a guest's stay on the device.

## Still missing for the native client

1. A switch from member A to member B while a request is in flight is handled in the client
   (`lua/net.lua` account generations), not on the server.
