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
  timeout = 20,              -- seconds from first request to a terminal state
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

-- resource.create_atlas data for a whole w x h image shown as one frame named `name`.
function M.atlas(name, texture_path, w, h)
  return {
    texture = texture_path,
    animations = { { id = name, width = w, height = h, frames = { 1 } } },
    geometries = { {
      id = name, width = w, height = h, pivot_x = 0.5, pivot_y = 0.5,
      vertices = { 0, 0, 0, h, w, h, w, 0 },
      uvs = { 0, 0, 0, h, w, h, w, 0 },
      indices = { 0, 1, 2, 0, 2, 3 },
    } },
  }
end

-- RGBA bytes a tier/aspect texture will hold. The estimate is an upper bound (an RGB PNG is 3/4 of
-- it), used before the actual image dimensions are known to keep the resident total under the cap.
local function estimate(cfg, tier, aspect)
  local long = cfg.tiers[tier]
  local short = math.max(1, math.floor(long * aspect + 0.5))
  return long * short * 4
end

-- The art queue. A job walks queued -> fetching -> fetched -> decoded -> uploaded, or ends failed or
-- cancelled. The caller does the work each `frame` returns and reports back; every report carries the
-- generation the job started in, and a report from an older generation is dropped.
--
-- At a high DPR a job first fetches the smallest tier ("preview") and draws it; once the hall is at
-- rest the queue queues the needed tier as a second round (round == 2) with a fresh resource path and
-- uid. The old texture stays until the caller has switched the sprite and reported the new one, then it
-- is released (released bytes are reported back with Queue:released). A late report from the preview
-- round is dropped by gen/state, so it can never replace the upgrade.
local Queue = {}
Queue.__index = Queue

function M.queue(cfg)
  return setmetatable({ cfg = cfg, gen = 1, jobs = {}, uid = 0, resident = 0, peak = 0, longest_placeholder = 0 }, Queue)
end

-- job: { name, x, need_px, aspect }. `dpr` (optional) turns on the 640-first preview at the config's
-- preview_dpr. Returns the job, or nil when no tier fits the caps.
function Queue:add(job, now, dpr)
  job.target_tier = M.tier(job.need_px, job.aspect, self.cfg)
  if not job.target_tier then return nil end
  job.tier = job.target_tier
  if dpr and self.cfg.preview_dpr and dpr >= self.cfg.preview_dpr and job.target_tier > 1 then job.tier = 1 end
  job.preview = job.tier < job.target_tier
  job.round = 1
  job.displayed = false
  job.gen, job.state, job.added = self.gen, "queued", now
  job.est_bytes = estimate(self.cfg, job.tier, job.aspect)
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

-- Only a call that is actually holding the main thread times out; a decoded job waiting for room
-- under the total cap is not halfway through a request.
local function in_flight(job)
  return job.state == "fetching" or job.state == "decoding" or job.state == "uploading"
end

local function fail(job, why, now)
  job.state, job.why, job.ended = "failed", why, now
end

-- A slot leaving the window: its job, if unfinished, is cancelled; a late report for it is dropped.
function Queue:cancel(job, now)
  if not live(job) then return false end
  job.state, job.ended = "cancelled", now
  for i, j in ipairs(self.jobs) do if j == job then table.remove(self.jobs, i) break end end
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
  return cancelled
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

local function pick(jobs, state, x, oldest, ok)
  local best
  for _, job in ipairs(jobs) do
    if job.state == state and (not ok or ok(job)) then
      if not best or (oldest and job.added < best.added)
        or (not oldest and math.abs(job.x - x) < math.abs(best.x - x)) then best = job end
    end
  end
  return best
end

local function nearest(jobs, state, x) return pick(jobs, state, x, false) end

-- A preview step is the cheap first 640 texture: `job.preview` was set at add() and it has not drawn yet.
local function is_preview(job)
  return job.preview and not job.displayed and (job.round or 1) == 1
end

-- Uploads first (a decoded image is held in memory until its texture exists), else the next decode.
-- The total cap gates only the upload (creating the texture); a decode below it is cheap and lets the
-- slot be ready the moment resident bytes fall. `oldest` makes the fairness path serve the slot that
-- has waited longest instead of the nearest one. `preview_only` is the post-release fling path: the
-- 640 preview may go, every full-size/upgrade step waits.
local function step_job(self, x, oldest, preview_only)
  local ok = preview_only and is_preview or nil
  local job = pick(self.jobs, "decoded", x, oldest, ok)
  if job and not fits(self, job) then job = nil end
  if not job then job = pick(self.jobs, "fetched", x, oldest, ok) end
  return job
end

local function nearest_upgrade(jobs, x)
  local best
  for _, job in ipairs(jobs) do
    if upgrade_pending(job) and (not best or math.abs(job.x - x) < math.abs(best.x - x)) then best = job end
  end
  return best
end

-- One frame's work, nearest the camera first: { fetch = {...}, step = {...}, timed_out = {...} }.
-- `step` jobs are "fetched" (decode them) or "decoded" (upload them).
-- busy (a touch is down or a fling is fast): decode and upload wait, but fetches keep starting. Under
-- the finger (touch=true) the exception is fairness: once a slot has shown its placeholder through
-- cfg.max_placeholder seconds of *this* gesture, one step a frame goes to the slot that waited longest,
-- so a long slow drag cannot starve it. Once the finger is up (touch=false) the cheap 640 previews
-- decode at once even while a fling still runs; full-size work and upgrades keep waiting.
-- rest (finger up, camera still for a while): a displayed preview queues its target tier.
function Queue:frame(now, camera_x, busy, rest, touch)
  if touch == nil then touch = busy end
  local out = { fetch = {}, step = {}, timed_out = {} }
  -- Finished jobs leave the queue; their reports would be dropped as stale anyway.
  for i = #self.jobs, 1, -1 do
    if not live(self.jobs[i]) then table.remove(self.jobs, i) end
  end
  local inflight = 0
  for _, job in ipairs(self.jobs) do
    if live(job) and in_flight(job) and now - (job.requested or job.added) > self.cfg.timeout then
      fail(job, "timeout", now)
      out.timed_out[#out.timed_out + 1] = job
    elseif job.state == "fetching" then
      inflight = inflight + 1
    end
  end
  while inflight < self.cfg.max_inflight do
    local job = nearest(self.jobs, "queued", camera_x)
    if not job then break end
    job.state, job.requested = "fetching", job.requested or now
    out.fetch[#out.fetch + 1] = job
    inflight = inflight + 1
  end
  -- Preview first: upgrade only once every visible picture has its first texture, and one upgrade at
  -- a time, so the 1024 decodes that follow do not land in one burst on an otherwise still hall.
  if rest then
    local waiting_first, upgrading = false, false
    for _, job in ipairs(self.jobs) do
      if live(job) then
        if not job.displayed then waiting_first = true end
        if (job.round or 1) > 1 then upgrading = true end
      end
    end
    local job = not waiting_first and not upgrading and nearest_upgrade(self.jobs, camera_x) or nil
    if job then
      job.state, job.round, job.tier = "queued", (job.round or 1) + 1, job.target_tier
      job.est_bytes, job.requested = estimate(self.cfg, job.tier, job.aspect), nil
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
      local job = step_job(self, camera_x, forced, preview_only)
      if not job then break end
      out.step[#out.step + 1] = job
      job.state = job.state == "decoded" and "uploading" or "decoding"
    end
  end
  return out
end

local function current(self, job, gen, state)
  return gen == self.gen and job.gen == gen and job.state == state
end

-- The response for a fetch. Returns false when the report is stale and was dropped.
function Queue:fetched(job, gen, now, status, bytes)
  if not current(self, job, gen, "fetching") then return false end
  job.responded = now
  if status ~= 200 then
    fail(job, "http " .. tostring(status), now)
  elseif bytes > self.cfg.max_job_bytes then
    if job.tier > 1 then
      -- Dropping below the target also drops the target, so a too-big upgrade is not retried forever.
      if job.target_tier and job.tier >= job.target_tier then job.target_tier = job.tier - 1 end
      job.tier, job.state = job.tier - 1, "queued"
      job.est_bytes = estimate(self.cfg, job.tier, job.aspect)
    else
      fail(job, "too big", now)
    end
  else
    job.state = "fetched"
  end
  return true
end

function Queue:decoded(job, gen, now, ok, ms)
  if not current(self, job, gen, "decoding") then return false end
  job.decode_ms = ms
  if ok then job.state = "decoded" else fail(job, "decode", now) end
  return true
end

-- `bytes` is the actual RGBA texture size the caller created (nil for tests that only walk states).
-- A successful upload of a preview keeps the job live (upgrade_pending) until its target tier is drawn.
function Queue:uploaded(job, gen, now, ok, ms, bytes, why)
  if not current(self, job, gen, "uploading") then return false end
  job.upload_ms = ms
  if not ok then
    fail(job, why or "upload", now)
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
