-- Paintings streamed at runtime (as the web hall's scene.ts beginLoad does): where to fetch one, which
-- size tier to fetch, the one-frame atlas that shows it, and the queue that spreads fetch, decode and
-- texture upload across frames. No Defold calls, so it runs under plain LuaJIT.
local M = {}

-- One table for every art limit. The hall script reads it; tests pass their own.
M.CONFIG = {
  tiers = { 640, 1024 },     -- long edge in pixels, ascending (tools/export-fixture.mjs TIERS); originals are close-up only
  max_inflight = 4,          -- fetches in flight at once
  jobs_per_frame = 1,        -- decode or upload steps per frame; each step is one call that cannot be split
  max_job_bytes = 1200000,   -- encoded bytes one decode may take; a bigger response drops to a smaller tier
  max_job_pixels = 1048576,  -- pixels one decode or texture may hold
  -- The 15-unit window holds at most ~8 pieces (3.8 units apart); 8 full 1024 textures are ~23.8 MB,
  -- plus one preview still resident while its upgrade is created (~1.2 MB). 28 MiB bounds that peak
  -- and still lets every visible piece reach 1024 at rest.
  max_total_bytes = 29360128, -- resident texture bytes (RGBA) the queue will keep uploaded; uploads wait past this
  preview_dpr = 3,           -- at or above this devicePixelRatio a slot previews the smallest tier...
  max_placeholder = 2.0,     -- ...and no visible slot waits longer than this (s) of an ongoing drag/fling for its first picture
  -- A slow transfer is not a failed one. A request that has started receiving bytes is only given up
  -- once no new byte has come for `stall` seconds; one that never reports progress (no first byte, or a
  -- platform whose progress callbacks are not reliable) gets `first_byte` seconds, stretched for a big
  -- file to its expected size at `min_rate` bytes a second, doubling per attempt up to `max_wait`. A
  -- given-up or transiently failed request waits `backoff[attempt]` seconds (the last value repeats) and
  -- is asked again while its piece is on screen or the next one the visitor walks to.
  stall = 10,
  first_byte = 20,
  min_rate = 25000,          -- bytes/s: 200 kbit/s, under the 400 kbit/s the slow lab runs at
  max_wait = 90,
  backoff = { 1, 2, 4, 8 },
  max_retries = 4,           -- transient failures one source is asked again after; the next one gives it up
  preview_bytes = 80000,     -- a 320 px artwork JPEG, for the no-progress deadline
}

-- base: a URL ending in "/" (the page's directory on the web, tiny.art_base on native).
function M.url(base, remote)
  if base:sub(-1) ~= "/" then base = base .. "/" end
  return base .. remote:gsub("^/", "")
end

-- "pieces/piece-a" and 640 -> "pieces/piece-a@640.png".
function M.tier_path(stem, tier)
  return ("%s@%d.png"):format(stem, tier)
end

-- Index into cfg.tiers of the smallest tier at least `need_px` long, else the largest, never one whose
-- pixels (long edge x long edge x aspect) break max_job_pixels. aspect = short / long side.
function M.tier(need_px, aspect, cfg)
  local fits = 0
  for i, t in ipairs(cfg.tiers) do
    if t * t * aspect <= cfg.max_job_pixels then fits = i end
  end
  for i = 1, fits do
    if cfg.tiers[i] >= need_px then return i end
  end
  return fits > 0 and fits or nil
end

-- resource.create_atlas data for a whole w x h image shown as one frame named `name`. `crop` (optional,
-- texture pixels { x, y, w, h }) shows only that part of the texture, as a frame of crop.w x crop.h.
function M.atlas(name, texture_path, w, h, crop)
  local x0, y0, cw, ch = 0, 0, w, h
  if crop then x0, y0, cw, ch = crop.x, crop.y, crop.w, crop.h end
  return {
    texture = texture_path,
    animations = { { id = name, width = cw, height = ch, frames = { 1 } } },
    geometries = { {
      id = name, width = cw, height = ch, pivot_x = 0.5, pivot_y = 0.5,
      vertices = { 0, 0, 0, ch, cw, ch, cw, 0 },
      uvs = { x0, y0, x0, y0 + ch, x0 + cw, y0 + ch, x0 + cw, y0 },
      indices = { 0, 1, 2, 0, 2, 3 },
    } },
  }
end

-- The framed PNG the image worker renders (packages/core/src/media/collage.ts renderSinglePieceFrame)
-- is the bundled frame ornament over the artwork, which is cover-fitted into the frame's window grown by
-- ARTWORK_OVERSCAN and centred on it. The hall's placeholder is that same ornament at the slot's size, so
-- a raw artwork JPEG drawn behind it at this rect, cropped as the worker crops, looks like the framed
-- PNG before the PNG has arrived. Windows are the manifest's (packages/core/assets/manifest.json).
M.FRAME_WINDOW = {
  portrait = { x = 0.1993, y = 0.1554, w = 0.5899, h = 0.659 },
  landscape = { x = 0.1856, y = 0.1993, w = 0.659, h = 0.5899 },
}
M.ARTWORK_OVERSCAN = 1.2

-- Where a raw artwork goes in a slot drawn at centre (x, y), w x h world units (y up), and which part of
-- an img_w x img_h image shows there. Returns { x, y, w, h } in world units and a crop in image pixels.
function M.preview_rect(x, y, w, h, img_w, img_h)
  local win = w > h and M.FRAME_WINDOW.landscape or M.FRAME_WINDOW.portrait
  local ww, wh = w * win.w, h * win.h
  local dw, dh = ww * M.ARTWORK_OVERSCAN, wh * M.ARTWORK_OVERSCAN
  -- The worker clamps the grown box inside the canvas; at these windows it always fits.
  local left = math.max(0, math.min(w - dw, w * win.x - (dw - ww) / 2))
  local top = math.max(0, math.min(h - dh, h * win.y - (dh - wh) / 2))
  local rect = { x = x - w / 2 + left + dw / 2, y = y + h / 2 - top - dh / 2, w = dw, h = dh }
  -- sharp's fit: cover, position: centre.
  local box = dw / dh
  local cw, ch = img_w, img_h
  if img_w / img_h > box then cw = img_h * box else ch = img_w / box end
  local crop = { x = (img_w - cw) / 2, y = (img_h - ch) / 2, w = cw, h = ch }
  return rect, crop
end

-- The sharp picture for a slot whose server lists its artwork JPEGs (GET /api/hall image.variants): the
-- smallest that still covers the artwork's rect (preview_rect, the frame's window grown by the overscan)
-- in device pixels after the cover crop, else the largest that fits the decode cap. It is drawn inside
-- the slot's own frame exactly as the preview is, so a 122 KB JPEG stands in for a ~1 MB framed PNG.
-- w, h: the slot in world units; px_per_unit: device pixels per world unit. nil without variants.
function M.variant_for(variants, w, h, px_per_unit, cfg)
  if type(variants) ~= "table" or #variants == 0 then return nil end
  cfg = cfg or M.CONFIG
  local rect = M.preview_rect(0, 0, w, h, 1, 1)
  local need_w, need_h = rect.w * px_per_unit, rect.h * px_per_unit
  local box = rect.w / rect.h
  local best, largest
  for _, v in ipairs(variants) do
    local fits = v.width * v.height <= (cfg.max_job_pixels or math.huge)
      and (not v.bytes or v.bytes == 0 or v.bytes <= (cfg.max_job_bytes or math.huge))
    if fits then
      local cw, ch = math.min(v.width, v.height * box), math.min(v.height, v.width / box)
      if cw >= need_w * 0.98 and ch >= need_h * 0.98 and (not best or v.width < best.width) then best = v end
      if not largest or v.width > largest.width then largest = v end
    end
  end
  return best or largest
end

-- The pixel size a job's tier names, for logs and resource paths: 0 for the preview, the variant's
-- width for a slot sharpened from its artwork JPEG, else the PNG tier's long edge.
function M.tier_px(job, cfg)
  cfg = cfg or M.CONFIG
  if job.tier == 0 then return 0 end
  if job.sharp then return job.sharp.width end
  return cfg.tiers[job.tier] or 0
end

-- A failed request worth asking again: no answer at all (offline, a dropped connection, an aborted
-- stalled transfer), a timeout or rate limit, or a server error. A 404 or a 403 will not change.
function M.transient(status)
  status = tonumber(status) or 0
  return status == 0 or status == 408 or status == 425 or status == 429 or status >= 500
end

-- Where a job's step is fetched from and what it is: tier 0 is the artwork preview, a job with `sharp`
-- the sharp artwork JPEG, else a framed PNG tier from job.framed (keyed "640"/"1024"; nil when the
-- caller names none). `framed` asks for the framed PNG of `tier` whatever the job's own source is.
local function source_of(job, cfg, tier, framed)
  tier = tier or job.tier
  if tier == 0 and not framed then return job.preview_url, "preview" end
  if job.sharp and not framed then return job.sharp.url, "sharp" end
  local px = cfg.tiers[tier]
  return job.framed and px and job.framed[tostring(px)] or nil, "framed"
end

-- The current step's url (raw, as the record names it) and kind: "preview", "sharp" or "framed".
function M.source(job, cfg)
  return source_of(job, cfg or M.CONFIG)
end

-- A source's key in the queue's dead set: its URL, or a stand-in for this slot (or this job) when the
-- caller named none.
local function source_key(job, cfg, tier, framed)
  local url, kind = source_of(job, cfg, tier, framed)
  return url or ("%s#%s@%d"):format(tostring(job.key or job), kind, tier or job.tier), url, kind
end

-- RGBA bytes a tier/aspect texture will hold. The estimate is an upper bound (an RGB PNG is 3/4 of
-- it), used before the actual image dimensions are known to keep the resident total under the cap.
-- Tier 0 is the piece's small artwork JPEG (job.preview_w x job.preview_h, 320 px wide).
local function estimate(cfg, tier, aspect, job)
  if tier > 0 and job and job.sharp then return job.sharp.width * job.sharp.height * 4 end
  if tier == 0 then
    local w = job and job.preview_w or 320
    local h = job and job.preview_h or math.floor(320 / math.max(aspect, 0.01) + 0.5)
    return w * h * 4
  end
  local long = cfg.tiers[tier]
  local short = math.max(1, math.floor(long * aspect + 0.5))
  return long * short * 4
end

-- Encoded bytes a tier's response is expected to be, for the deadline of a request that reports no
-- progress: the preview's own size, else the per-decode byte cap scaled by the tier's area.
local function expected_bytes(cfg, tier)
  if tier == 0 then return cfg.preview_bytes or 80000 end
  local top = cfg.tiers[#cfg.tiers]
  local t = cfg.tiers[tier] or top
  return math.floor((cfg.max_job_bytes or 1200000) * (t * t) / (top * top))
end

-- The art queue. A job walks queued -> fetching -> fetched -> decoded -> uploaded, or ends failed or
-- cancelled. The caller does the work each `frame` returns and reports back; every report carries the
-- generation the job started in, and a report from an older generation is dropped.
--
-- A job with a preview (job.preview_url: the piece's 320 px artwork JPEG) first fetches that (tier 0)
-- and draws it inside the slot's frame; at a high DPR a job without one first fetches the smallest
-- tier. Once the hall is at rest the queue queues the needed tier as a second round (round == 2) with a
-- fresh resource path and uid. The old texture stays until the caller has switched the sprite and
-- reported the new one, then it is released (released bytes are reported back with Queue:released). A
-- late report from the preview round is dropped by gen/state, so it can never replace the upgrade.
--
-- Order: the tapped piece, then pieces on screen, then the nearest piece the visitor is walking to, then
-- the rest. While a piece the visitor is waiting for has no picture yet, pieces off screen wait.
--
-- A request that stalls or fails transiently is asked again with bounded backoff (cfg.backoff) while
-- its piece is wanted (rank 3 or better); every request carries an attempt number, and an answer for
-- an older attempt is dropped, so a retry can never show two answers or attach one to another piece.
-- A sharper tier that fails for good leaves the picture already drawn in place.
--
-- A source (one URL) that answers 4xx, will not decode or upload, or still fails transiently after
-- cfg.max_retries backoffs is dead for the visit (self.dead) and is never asked for again. A piece
-- with nothing drawn then falls back to the smallest framed PNG not yet dead, drawn whole; with every
-- source dead it fails as unavailable until Queue:revive clears its sources (a tap, or the connection
-- coming back). q.log (optional) hears function(event, job, detail) for "dead", "fallback" and
-- "unavailable".
local Queue = {}
Queue.__index = Queue

function M.queue(cfg)
  return setmetatable({ cfg = cfg, gen = 1, jobs = {}, uid = 0, resident = 0, peak = 0, longest_placeholder = 0, dead = {} }, Queue)
end

-- job: { name, x, need_px, aspect, [w], [kind], [preview_url, preview_w, preview_h] }. `dpr` (optional)
-- turns on the 640-first preview at the config's preview_dpr for a piece without a preview_url.
-- Returns the job, or nil when no tier fits the caps.
function Queue:add(job, now, dpr)
  job.target_tier = M.tier(job.need_px, job.aspect, self.cfg)
  if not job.target_tier then return nil end
  -- job.sharp (a variant_for answer) replaces the PNG tiers with one sharp round, the artwork JPEG; when
  -- the preview itself already covers the slot there is nothing to sharpen.
  if job.sharp then
    job.sharp_url = job.sharp.url
    job.target_tier = 1
    if job.preview_url and job.sharp.width <= (job.preview_w or 0) then job.target_tier, job.sharp = 0, nil end
  end
  job.tier = job.target_tier
  if job.preview_url then
    job.tier = 0
  elseif dpr and self.cfg.preview_dpr and dpr >= self.cfg.preview_dpr and job.target_tier > 1 then
    job.tier = 1
  end
  job.preview = job.tier < job.target_tier
  job.round = 1
  job.attempt = 0
  job.displayed = false
  job.gen, job.state, job.added = self.gen, "queued", now
  job.est_bytes = estimate(self.cfg, job.tier, job.aspect, job)
  self.uid = self.uid + 1
  job.uid = self.uid
  self.jobs[#self.jobs + 1] = job
  return job
end

local function upgrade_pending(job)
  return job.state == "uploaded" and job.display_tier and job.target_tier and job.display_tier < job.target_tier
end

local function live(job)
  if job.state == "failed" or job.state == "cancelled" then return false end
  if job.state == "uploaded" then return upgrade_pending(job) end
  return true
end

local function fail(job, why, now)
  job.state, job.why, job.ended = "failed", why, now
end

-- A sharper tier that cannot be had: keep the picture on screen and stop asking for more.
local function keep_shown(job, why, now)
  job.state, job.why, job.ended = "uploaded", why, now
  job.tier, job.target_tier = job.display_tier, job.display_tier
end

-- Nothing drawn yet and the current source is dead: the smallest framed PNG that fits the caps and is
-- not dead, drawn whole at the slot's rect (no sharp round after it; a framed target above it still
-- follows as the upgrade). False when there is none.
local function fall_back(self, job, why)
  -- Only the smallest tier, on every visit: a dead 640 does not lead on to the 1 MB 1024.
  if not M.tier(math.huge, job.aspect, self.cfg) or self.dead[source_key(job, self.cfg, 1, true)] then return false end
  if job.sharp or (job.target_tier or 0) < 1 then job.target_tier = 1 end
  job.sharp, job.tier, job.state, job.why = nil, 1, "queued", why
  job.preview = job.tier < job.target_tier
  job.attempt = 0
  job.est_bytes = estimate(self.cfg, job.tier, job.aspect, job)
  if self.log then self.log("fallback", job, "framed") end
  return true
end

-- The current source is dead: keep what is drawn, else (an artwork JPEG that failed) fall back to a
-- framed PNG once, else the piece is unavailable. A framed PNG that fails is the last resort.
local function advance(self, job, why, now)
  if job.displayed then return keep_shown(job, why, now) end
  local _, kind = source_of(job, self.cfg)
  if kind ~= "framed" and fall_back(self, job, why) then return end
  fail(job, why, now)
  job.unavailable = true
  if self.log then self.log("unavailable", job, why) end
end

-- Mark the job's current source dead for the visit: "transient" (it ran out of retries) or "permanent".
local function kill(self, job, why, transient)
  local k = job.src_key or source_key(job, self.cfg)
  self.dead[k] = transient and "transient" or "permanent"
  job.tried = job.tried or {}
  job.tried[k] = true
  if self.log then self.log("dead", job, k .. " " .. tostring(why)) end
end

-- Give up on this attempt for good (`terminal`) or for now (wait and ask again, at most
-- cfg.max_retries times per source; past that the source is dead too).
local function give_up(self, job, why, now, terminal)
  if not terminal then
    local waits = self.cfg.backoff or { 1, 2, 4, 8 }
    local k = job.src_key or source_key(job, self.cfg)
    job.fails = job.fails or {}
    local n = (job.fails[k] or 0) + 1
    job.fails[k] = n
    if n <= (self.cfg.max_retries or #waits) then
      job.state, job.why = "backoff", why
      job.retry_at = now + (waits[n] or waits[#waits])
      job.retries = (job.retries or 0) + 1
      return
    end
  end
  kill(self, job, why, not terminal)
  return advance(self, job, why, now)
end

-- Ask again for a piece that could not be had: the visitor tapped it (every source of the piece is
-- cleared) or the connection came back (`transient_only`: only sources that ran out of retries; a 4xx
-- or a broken image stays dead). Returns how many sources were cleared; the caller adds it again.
function Queue:revive(job, transient_only)
  local keys = {}
  for k in pairs(job.tried or {}) do keys[k] = true end
  if job.preview_url then keys[source_key(job, self.cfg, 0)] = true end
  if job.sharp_url then keys[job.sharp_url] = true end
  for i = 1, #self.cfg.tiers do keys[source_key(job, self.cfg, i, true)] = true end
  local n = 0
  for k in pairs(keys) do
    local d = self.dead[k]
    if d and (not transient_only or d == "transient") then
      self.dead[k] = nil
      n = n + 1
    end
  end
  return n
end

-- The connection came back: every source that ran out of retries may be asked again, including those
-- of pieces off the window now. Returns how many were cleared.
function Queue:revive_transient()
  local n = 0
  for k, d in pairs(self.dead) do
    if d == "transient" then
      self.dead[k] = nil
      n = n + 1
    end
  end
  return n
end

-- A slot leaving the window: its job, if unfinished, is cancelled; a late report for it is dropped.
function Queue:cancel(job, now)
  if not live(job) then return false end
  job.state, job.ended = "cancelled", now
  for i, j in ipairs(self.jobs) do if j == job then table.remove(self.jobs, i) break end end
  if self.tapped == job then self.tapped = nil end
  return true
end

-- Leaving the room: every unfinished job is cancelled and late reports for it are dropped.
function Queue:cancel_all(now)
  self.gen = self.gen + 1
  local cancelled = {}
  for _, job in ipairs(self.jobs) do
    if live(job) then
      job.state, job.ended = "cancelled", now
      cancelled[#cancelled + 1] = job
    end
  end
  self.jobs = {}
  self.tapped = nil
  return cancelled
end

-- The visitor tapped this piece: it goes first, ahead of everything on screen.
function Queue:tap(job)
  self.tapped = job
end

-- The connection came back: every piece waiting out a backoff is asked again on the next frame.
function Queue:retry_now(now)
  local n = 0
  for _, job in ipairs(self.jobs) do
    if job.state == "backoff" then job.retry_at = now; n = n + 1 end
  end
  return n
end

-- The caller released a texture it had reported: resident bytes go down. Peak keeps the high-water mark.
function Queue:released(bytes)
  if type(bytes) == "number" and bytes > 0 then
    self.resident = math.max(0, self.resident - bytes)
  end
end

-- True when this step's estimated texture still fits the total cap. The old tier of an upgrade is
-- still resident while the new one is created (the sprite switches atomically, then the old goes), so
-- both count toward the cap: the peak is strictly bounded. The hall reports the new upload before it
-- releases the old bytes.
local function fits(self, job)
  local cap = self.cfg.max_total_bytes
  if not cap then return true end
  local bytes = job.est_bytes or 0
  return bytes <= cap and (self.resident or 0) + bytes <= cap
end

-- Rank: 0 the tapped piece, 1 a painting on screen, 2 scenery on screen, 3 the nearest painting off
-- screen (the one the visitor is walking to), 4 any other painting, 5 any other scenery. With no view
-- (a caller that does not say what is on screen) everything counts as on screen.
local function on_screen(job, cx, view)
  return math.abs(job.x - cx) - (job.w or 0) / 2 < view.half
    and (not (job.y and view.y) or math.abs(job.y - view.y) - (job.h or 0) / 2 < view.half_y)
end

-- How far a job is from the middle of the view: along the wall, or over the floor where the caller gives heights.
local function away(job, cx, view)
  local dx = math.abs(job.x - cx)
  if not (job.y and view and view.y) then return dx end
  local dy = job.y - view.y
  return math.sqrt(dx * dx + dy * dy)
end

local function painting(job) return job.kind ~= "scenery" end

local function rank_all(self, cx, view)
  local half = view and view.half
  local nearest, nd
  for _, job in ipairs(self.jobs) do
    job.away = away(job, cx, view)
    if job == self.tapped then
      job.rank = 0
    elseif not half or on_screen(job, cx, view) then
      job.rank = painting(job) and 1 or 2
    else
      job.rank = painting(job) and 4 or 5
      if painting(job) and not job.displayed and live(job) then
        local d = job.away
        -- The one ahead wins a tie: it is the one the visitor is walking to.
        if not nd or d < nd or (d == nd and view.dir and (job.x - cx) * view.dir > 0) then nearest, nd = job, d end
      end
    end
  end
  if nearest then nearest.rank = 3 end
end

-- The lowest rank among live jobs that still have no picture, or nil.
local function first_waiting(self, below)
  local best
  for _, job in ipairs(self.jobs) do
    if live(job) and not job.displayed and job.rank and job.rank < below and (not best or job.rank < best) then best = job.rank end
  end
  return best
end

-- May a job of this rank start a request now? A piece off screen waits while a piece the visitor is
-- waiting for (rank 3 or better) has no picture; scenery off screen also waits for every painting, and
-- scenery on screen for the paintings on screen.
local function may_start(self, job, view)
  local r = job.rank or 1
  -- The painting viewer is open over the hall: its pictures own the connection, and only the tapped
  -- piece's own wall picture may still start.
  if view and view.hold and r > 0 then return false end
  -- Scenery on screen (the cafe, the boards) waits while a painting on screen has no picture yet: the
  -- missing previews get the first use of the connection.
  if r == 2 and first_waiting(self, 2) then return false end
  if r <= 3 then return true end
  if first_waiting(self, 4) then return false end
  if r >= 5 and first_waiting(self, 5) then return false end
  return true
end

local function better(a, b)
  if not b then return true end
  local ra, rb = a.rank or 1, b.rank or 1
  if ra ~= rb then return ra < rb end
  return a.away < b.away
end

local function pick(jobs, state, oldest, ok)
  local best
  for _, job in ipairs(jobs) do
    if job.state == state and (not ok or ok(job)) then
      if oldest then
        if not best or job.added < best.added then best = job end
      elseif better(job, best) then
        best = job
      end
    end
  end
  return best
end

-- A preview step is the cheap first texture: `job.preview` was set at add() and it has not drawn yet.
local function is_preview(job)
  return job.preview and not job.displayed and (job.round or 1) == 1
end

-- Uploads first (a decoded image is held in memory until its texture exists), else the next decode.
-- The total cap gates only the upload (creating the texture); a decode below it is cheap and lets the
-- slot be ready the moment resident bytes fall. `oldest` makes the fairness path serve the slot that
-- has waited longest instead of the nearest one. `preview_only` is the post-release fling path: the
-- preview may go, every full-size/upgrade step waits.
local function step_job(self, oldest, preview_only)
  local ok = preview_only and is_preview or nil
  local job = pick(self.jobs, "decoded", oldest, ok)
  if job and not fits(self, job) then job = nil end
  if not job then job = pick(self.jobs, "fetched", oldest, ok) end
  return job
end

-- Only what the visitor can see (or tapped) is sharpened: an upgrade off screen is speculative, and a
-- 1 MB framed tier for a piece behind them held the one-at-a-time upgrade slot for the painting in front.
local function nearest_upgrade(jobs)
  local best
  for _, job in ipairs(jobs) do
    if upgrade_pending(job) and (job.rank or 1) <= 2 and better(job, best) then best = job end
  end
  return best
end

-- How long a request may go without any progress before it is given up and asked again.
local function deadline(cfg, job)
  local bytes = (job.tier > 0 and job.sharp and (job.sharp.bytes or 0) > 0) and job.sharp.bytes or expected_bytes(cfg, job.tier)
  local base = math.max(cfg.first_byte or 20, bytes / (cfg.min_rate or 25000))
  return math.min(cfg.max_wait or 90, base * 2 ^ math.max(0, (job.attempt or 1) - 1))
end

-- One frame's work, best rank and then nearest the camera first:
-- { fetch = {...}, step = {...}, timed_out = {...}, abort = {...} }.
-- `step` jobs are "fetched" (decode them) or "decoded" (upload them). `abort` lists requests given up
-- this frame (a stalled transfer): the caller cancels them so a retry never runs beside the old one.
-- `timed_out` is kept for the probes: the same given-up jobs.
-- busy (a touch is down or a fling is fast): decode and upload wait, but fetches keep starting. Under
-- the finger (touch=true) the exception is fairness: once a slot has shown its placeholder through
-- cfg.max_placeholder seconds of *this* gesture, one step a frame goes to the slot that waited longest,
-- so a long slow drag cannot starve it. Once the finger is up (touch=false) the cheap previews decode at
-- once even while a fling still runs; full-size work and upgrades keep waiting.
-- rest (finger up, camera still for a while): a displayed preview queues its target tier.
-- view (optional): { half = half the view's width in world units, y and half_y = its middle and half its height where jobs have a y, dir = -1/1 the way the visitor faces,
-- hold = true while the painting viewer is open over the hall }.
function Queue:frame(now, camera_x, busy, rest, touch, view)
  if touch == nil then touch = busy end
  local out = { fetch = {}, step = {}, timed_out = {}, abort = {} }
  -- Finished jobs leave the queue; their reports would be dropped as stale anyway.
  for i = #self.jobs, 1, -1 do
    if not live(self.jobs[i]) then table.remove(self.jobs, i) end
  end
  rank_all(self, camera_x, view)
  local inflight = 0
  for _, job in ipairs(self.jobs) do
    if job.state == "fetching" and view and view.hold and (job.rank or 1) >= 2 and not job.held_back then
      -- The viewer just opened over the hall: a piece off screen gives its share of the connection back
      -- to the tapped painting and asks again (no backoff) once the viewer closes.
      out.abort[#out.abort + 1] = { job = job, attempt = job.attempt, tier = job.tier }
      job.state, job.why, job.held_back = "queued", "viewer", true
    elseif job.state == "fetching" then
      -- Bytes still arriving: a slow transfer is never given up. No byte for `stall` seconds after
      -- some came, or none at all by the deadline, is a stall.
      local stalled
      if job.progress_at then
        stalled = now - job.progress_at > (self.cfg.stall or 10)
      else
        stalled = now - (job.sent_at or job.requested or job.added) > deadline(self.cfg, job)
      end
      if stalled then
        out.abort[#out.abort + 1] = { job = job, attempt = job.attempt, tier = job.tier }
        out.timed_out[#out.timed_out + 1] = job
        give_up(self, job, "stall", now, false)
      else
        inflight = inflight + 1
      end
    elseif job.state == "backoff" and now >= (job.retry_at or 0) and (job.rank or 1) <= 3 then
      -- Only a piece the visitor wants is asked again; the rest wait until they are on screen.
      job.state, job.retry_at = "queued", nil
    end
  end
  while inflight < self.cfg.max_inflight do
    local best
    for _, job in ipairs(self.jobs) do
      if job.state == "queued" and may_start(self, job, view) and better(job, best) then best = job end
    end
    if not best then break end
    local k, url, kind = source_key(best, self.cfg)
    if self.dead[k] then
      -- Dead this visit (another slot's answer, or a piece added again): never asked for again.
      best.tried = best.tried or {}
      best.tried[k] = true
      advance(self, best, "dead", now)
    else
      best.src_key, best.src, best.src_kind = k, url, kind
      best.state, best.requested, best.held_back = "fetching", best.requested or now, nil
      best.attempt = (best.attempt or 0) + 1
      best.sent_at, best.progress_at, best.received = now, nil, nil
      out.fetch[#out.fetch + 1] = best
      inflight = inflight + 1
    end
  end
  -- Preview first: upgrade only once every piece on screen (and the tapped one) has its first texture,
  -- and one upgrade at a time, so the full-size decodes that follow do not land in one burst on an
  -- otherwise still hall. A piece off screen still waiting does not hold the one in front of the visitor.
  if rest and not (view and view.hold) then
    local waiting_first, upgrading = first_waiting(self, 2) ~= nil, false
    for _, job in ipairs(self.jobs) do
      if live(job) and (job.round or 1) > 1 and job.state ~= "uploaded" and (job.rank or 1) <= 2 then upgrading = true end
    end
    local job = not waiting_first and not upgrading and nearest_upgrade(self.jobs) or nil
    if job then
      -- A sharper picture for a piece the visitor has walked away from gives the connection back to the
      -- one in front: it is paused, its preview stays, and it is asked again once on screen. (An older
      -- server has only 1 MB framed tiers: three of them shared a slow link and all landed late.)
      for _, other in ipairs(self.jobs) do
        if other ~= job and (other.round or 1) > 1 and (other.rank or 1) > 2 and other.displayed
          and (other.state == "fetching" or other.state == "queued" or other.state == "backoff") then
          if other.state == "fetching" then
            out.abort[#out.abort + 1] = { job = other, attempt = other.attempt, tier = other.tier }
          end
          other.state, other.tier, other.round, other.why = "uploaded", other.display_tier, other.round - 1, "paused"
        end
      end
      job.state, job.round, job.tier = "queued", (job.round or 1) + 1, job.target_tier
      job.est_bytes, job.requested = estimate(self.cfg, job.tier, job.aspect, job), nil
      job.attempt = 0
      self.uid = self.uid + 1
      job.uid = self.uid
    end
  end
  -- A forced step during a drag only exists for slots still showing their placeholder, never for an
  -- upgrade (its preview is already on screen and can wait for the finger to lift).
  if busy then self.busy_since = self.busy_since or now else self.busy_since = nil end
  local forced = false
  if busy and touch and now - self.busy_since >= (self.cfg.max_placeholder or math.huge) then
    for _, job in ipairs(self.jobs) do
      if (job.state == "fetched" or job.state == "decoded") and not job.displayed then
        forced = true
        break
      end
    end
  end
  local preview_only = busy and not touch
  if not busy or forced or preview_only then
    for _ = 1, self.cfg.jobs_per_frame do
      local job = step_job(self, forced, preview_only)
      if not job then break end
      out.step[#out.step + 1] = job
      job.state = job.state == "decoded" and "uploading" or "decoding"
    end
  end
  return out
end

-- Paintings the visitor is waiting for, as of the last frame: those with no picture yet (the tapped one,
-- those on screen and the nearest one ahead) and, with `sharp`, those on screen still showing a preview
-- below their sharp tier. lua/fetch_gate.lua holds optional downloads behind them, so a sharp tier is not
-- shared with an NPC's walk sheet or a room pack.
function Queue:waiting(sharp)
  local n = 0
  for _, job in ipairs(self.jobs) do
    if live(job) and painting(job) then
      local r = job.rank or 1
      if not job.displayed and r <= 3 then n = n + 1
      elseif sharp and job.displayed and r <= 1 then n = n + 1 end
    end
  end
  return n
end

local function current(self, job, gen, state, attempt)
  if attempt ~= nil and attempt ~= job.attempt then return false end
  return gen == self.gen and job.gen == gen and job.state == state
end

-- Bytes arriving for the request in flight (report_progress). Returns false for a stale report.
function Queue:progress(job, gen, now, received, attempt)
  if not current(self, job, gen, "fetching", attempt) then return false end
  if received == nil or received > (job.received or -1) then
    job.received = received
    job.progress_at = now
  end
  return true
end

-- The response for a fetch. Returns false when the report is stale and was dropped. attempt (optional):
-- the attempt the request was made for; an answer to an older attempt is dropped.
function Queue:fetched(job, gen, now, status, bytes, attempt)
  if not current(self, job, gen, "fetching", attempt) then return false end
  job.responded = now
  if status ~= 200 then
    give_up(self, job, "http " .. tostring(status), now, not M.transient(status))
  elseif job.tier > 0 and bytes > self.cfg.max_job_bytes then
    if job.tier > 1 then
      -- Dropping below the target also drops the target, so a too-big upgrade is not retried forever.
      if job.target_tier and job.tier >= job.target_tier then job.target_tier = job.tier - 1 end
      if job.displayed and job.display_tier and job.display_tier >= job.target_tier then
        keep_shown(job, "too big", now)
      else
        job.tier, job.state = job.tier - 1, "queued"
        job.attempt = 0
        job.est_bytes = estimate(self.cfg, job.tier, job.aspect, job)
      end
    else
      give_up(self, job, "too big", now, true)
    end
  else
    job.state = "fetched"
  end
  return true
end

function Queue:decoded(job, gen, now, ok, ms)
  if not current(self, job, gen, "decoding") then return false end
  job.decode_ms = ms
  if ok then job.state = "decoded" else give_up(self, job, "decode", now, true) end
  return true
end

-- `bytes` is the actual RGBA texture size the caller created (nil for tests that only walk states).
-- A successful upload of a preview keeps the job live (upgrade_pending) until its target tier is drawn.
function Queue:uploaded(job, gen, now, ok, ms, bytes, why)
  if not current(self, job, gen, "uploading") then return false end
  job.upload_ms = ms
  if not ok then
    give_up(self, job, why or "upload", now, true)
    return true
  end
  if type(bytes) == "number" and bytes > 0 then
    job.texture_bytes = bytes
    self.resident = self.resident + bytes
    if self.resident > self.peak then self.peak = self.resident end
  end
  job.display_tier = job.tier
  job.state, job.ended = "uploaded", now
  if not job.displayed then
    job.displayed = true
    job.placeholder_ms = math.floor((now - job.added) * 1000 + 0.5)
    if job.placeholder_ms > self.longest_placeholder then self.longest_placeholder = job.placeholder_ms end
  end
  return true
end

-- True when every job has reached a terminal state.
function Queue:settled()
  for _, job in ipairs(self.jobs) do
    if live(job) then return false end
  end
  return true
end

-- Where the visitor's card sits: a popover over the hung painting (mock 07b). `r` is the painting's rect in
-- CSS px of the current layout. The popover is `w` wide, centred on the painting and kept `edge` from the
-- sides; it sits above the painting with its pointer down, or below it (pointer up) when there is no room.
function M.popover(css_w, css_h, r, w, h, edge, gap)
  edge, gap = edge or 12, gap or 18
  w = math.min(w, css_w - 2 * edge)
  local cx = r.x + r.w / 2
  local x = math.max(edge, math.min(css_w - edge - w, cx - w / 2))
  local y, up = r.y - gap - h, false
  if y < edge then
    local below = r.y + r.h + gap
    if below + h <= css_h - edge then y, up = below, true
    else y = math.max(edge, math.min(css_h - edge - h, y)) end
  end
  local arrow = math.max(x + 26, math.min(x + w - 26, cx))
  return { x = x, y = y, w = w, h = h, arrow_x = arrow, up = up }
end

return M
