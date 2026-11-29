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

-- The art queue. A job walks queued -> fetching -> fetched -> decoded -> uploaded, or ends failed or
-- cancelled. The caller does the work each `frame` returns and reports back; every report carries the
-- generation the job started in, and a report from an older generation is dropped.
local Queue = {}
Queue.__index = Queue

function M.queue(cfg)
  return setmetatable({ cfg = cfg, gen = 1, jobs = {} }, Queue)
end

-- job: { name, x, need_px, aspect }. Returns the job, or nil when no tier fits the caps.
function Queue:add(job, now)
  job.tier = M.tier(job.need_px, job.aspect, self.cfg)
  if not job.tier then return nil end
  job.gen, job.state, job.added = self.gen, "queued", now
  self.jobs[#self.jobs + 1] = job
  return job
end

local function live(job)
  return job.state ~= "uploaded" and job.state ~= "failed" and job.state ~= "cancelled"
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

local function nearest(jobs, state, x)
  local best
  for _, job in ipairs(jobs) do
    if job.state == state and (not best or math.abs(job.x - x) < math.abs(best.x - x)) then best = job end
  end
  return best
end

-- One frame's work, nearest the camera first: { fetch = {...}, step = {...}, timed_out = {...} }.
-- `step` jobs are "fetched" (decode them) or "decoded" (upload them). On a frame with a new press the
-- decode and upload steps wait, so the press is never behind a stall; fetches still start.
function Queue:frame(now, camera_x, pressed)
  local out = { fetch = {}, step = {}, timed_out = {} }
  -- Finished jobs leave the queue; their reports would be dropped as stale anyway.
  for i = #self.jobs, 1, -1 do
    if not live(self.jobs[i]) then table.remove(self.jobs, i) end
  end
  local inflight = 0
  for _, job in ipairs(self.jobs) do
    if live(job) and now - job.added > self.cfg.timeout then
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
  if not pressed then
    for _ = 1, self.cfg.jobs_per_frame do
      -- Uploads first: a decoded image is held in memory until its texture exists.
      local job = nearest(self.jobs, "decoded", camera_x) or nearest(self.jobs, "fetched", camera_x)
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
      job.tier, job.state = job.tier - 1, "queued"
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

function Queue:uploaded(job, gen, now, ok, ms, why)
  if not current(self, job, gen, "uploading") then return false end
  job.upload_ms = ms
  if ok then job.state, job.ended = "uploaded", now else fail(job, why or "upload", now) end
  return true
end

-- True when every job has reached a terminal state.
function Queue:settled()
  for _, job in ipairs(self.jobs) do
    if live(job) then return false end
  end
  return true
end

return M
