local Art = require "lua.art"

-- The wall's sources for one piece, failing as the CDN failed on the slow-paint lab: a dead URL is
-- never asked for again, an artwork JPEG that fails falls back to the framed PNG once, transient
-- failures are capped, and a piece with nothing left is unavailable until revived.
local CFG = {
  tiers = { 640, 1024 }, max_inflight = 4, jobs_per_frame = 1, max_job_bytes = 2000000,
  max_job_pixels = 2000000, backoff = { 1, 2, 4, 8 }, max_retries = 4,
}

local FRAMED = { ["640"] = "p@640.png", ["1024"] = "p@1024.png" }

local function piece(extra)
  local job = { name = "p", key = "p", x = 1, w = 1, need_px = 500, aspect = 0.7, framed = FRAMED,
    preview_url = "p@320.jpg", preview_w = 320, preview_h = 457 }
  for k, v in pairs(extra or {}) do job[k] = v end
  return job
end

-- Drive the queue as the hall does. answer(url, stage) gives the fetch's status (default 200), and
-- false for a decode or upload that fails. Returns requests per URL and the clock.
local function run(q, frames, answer, t)
  local req = {}
  t = t or 0
  for _ = 1, frames do
    t = t + 0.1
    local f = q:frame(t, 0, false, true)
    for _, j in ipairs(f.fetch) do
      req[j.src] = (req[j.src] or 0) + 1
      q:fetched(j, q.gen, t, answer(j.src, "fetch") or 200, 10, j.attempt)
    end
    for _, j in ipairs(f.step) do
      if j.state == "decoding" then
        q:decoded(j, q.gen, t, answer(j.src, "decode") ~= false, 1)
      else
        q:uploaded(j, q.gen, t, answer(j.src, "upload") ~= false, 1, 100)
      end
    end
  end
  return req, t
end

local function log_into(q)
  local events = {}
  q.log = function(event, job) events[#events + 1] = event .. " " .. job.name end
  return events
end

test("art: a 403 preview with nothing to sharpen is asked once, then the framed PNG once", function()
  local q = Art.queue(CFG)
  local events = log_into(q)
  local j = q:add(piece({ sharp = { url = "p@320.jpg", width = 320, height = 457 } }), 0)
  eq(j.target_tier, 0); eq(j.sharp, nil)
  local req = run(q, 200, function(url, stage) if url == "p@320.jpg" and stage == "fetch" then return 403 end end)
  eq(req["p@320.jpg"], 1); eq(req["p@640.png"], 1); eq(req["p@1024.png"], nil)
  ok(j.displayed); eq(j.display_tier, 1); eq(j.sharp, nil, "drawn as framed")
  eq(j.state, "uploaded"); ok(q:settled())
  ok(events[2] == "fallback p", table.concat(events, ","))
  -- The same piece added again (it left the window and came back) skips the dead preview.
  local again = q:add(piece({ sharp = { url = "p@320.jpg", width = 320, height = 457 } }), 30)
  local req2 = run(q, 50, function() end, 30)
  eq(req2["p@320.jpg"], nil); eq(req2["p@640.png"], 1); ok(again.displayed)
end)

test("art: a preview that will not decode or upload is not asked again; the framed PNG stands in", function()
  for _, stage in ipairs({ "decode", "upload" }) do
    local q = Art.queue(CFG)
    local j = q:add(piece({ sharp = { url = "p@320.jpg", width = 320, height = 457 } }), 0)
    local req = run(q, 200, function(url, s) if url == "p@320.jpg" and s == stage then return false end end)
    eq(req["p@320.jpg"], 1, stage); eq(req["p@640.png"], 1, stage)
    ok(j.displayed, stage); eq(j.display_tier, 1, stage)
  end
end)

test("art: transient failures are retried four times per source, then the piece is unavailable", function()
  local q = Art.queue(CFG)
  local events = log_into(q)
  local j = q:add(piece(), 0)
  local req = run(q, 600, function(_, stage) if stage == "fetch" then return 503 end end)
  eq(req["p@320.jpg"], 5); eq(req["p@640.png"], 5); eq(req["p@1024.png"], nil)
  eq(j.state, "failed"); ok(j.unavailable)
  eq(events[#events], "unavailable p")
  -- The connection came back: both sources ran out of retries, so both are asked again.
  eq(q:revive(j, true), 2)
  q:add(piece(), 100)
  local req2 = run(q, 50, function() end, 100)
  eq(req2["p@320.jpg"], 1)
end)

test("art: a sharp JPEG that fails keeps the preview on the wall and is not swapped for a framed PNG", function()
  for _, stage in ipairs({ "fetch", "decode" }) do
    local q = Art.queue(CFG)
    local j = q:add(piece({ sharp = { url = "p@640.jpg", width = 640, height = 914 } }), 0)
    eq(j.target_tier, 1)
    local req = run(q, 200, function(url, s)
      if url == "p@640.jpg" and s == stage then return stage == "fetch" and 403 or false end
    end)
    eq(req["p@320.jpg"], 1, stage); eq(req["p@640.jpg"], 1, stage); eq(req["p@640.png"], nil, stage)
    eq(j.state, "uploaded", stage); eq(j.display_tier, 0, stage); eq(j.target_tier, 0, stage)
  end
end)

test("art: an old record with only framed PNGs still loads", function()
  local q = Art.queue(CFG)
  local j = q:add({ name = "old", key = "old", x = 1, w = 1, need_px = 500, aspect = 0.7, framed = FRAMED }, 0)
  eq(j.tier, 1)
  local req = run(q, 50, function() end)
  eq(req["p@640.png"], 1); ok(j.displayed); eq(j.display_tier, 1)
  eq(Art.source(j, CFG), "p@640.png")
end)

test("art: every source gone leaves the piece unavailable and silent until a tap asks again", function()
  local q = Art.queue(CFG)
  local j = q:add(piece(), 0)
  local req, t = run(q, 200, function(url, stage)
    if stage == "fetch" then return url == "p@320.jpg" and 403 or 404 end
  end)
  eq(req["p@320.jpg"], 1); eq(req["p@640.png"], 1); eq(req["p@1024.png"], nil)
  eq(j.state, "failed"); ok(j.unavailable)
  local quiet = run(q, 200, function() end, t)
  eq(next(quiet), nil, "nothing more is asked")
  -- A 403 or 404 is not a connection problem: coming back online changes nothing.
  eq(q:revive(j, true), 0)
  -- A tap clears the piece's sources and its new job asks again.
  eq(q:revive(j), 2)
  local k = q:add(piece(), t + 30)
  local req2 = run(q, 50, function() end, t + 30)
  eq(req2["p@320.jpg"], 1); ok(k.displayed)
end)

test("art: a piece added again after it was unavailable stays silent, and a tap clears all its URLs", function()
  local q = Art.queue(CFG)
  local j = q:add(piece(), 0)
  local _, t = run(q, 300, function(url, stage)
    if stage == "fetch" then return url == "p@320.jpg" and 403 or 0 end
  end)
  eq(j.state, "failed")
  -- Walked away and back: the new job finds both sources dead, asks for nothing (not even the 1024).
  local again = q:add(piece(), t)
  local quiet = run(q, 100, function() end, t)
  eq(next(quiet), nil); eq(again.state, "failed"); ok(again.unavailable)
  -- Online again: only the 640 (it ran out of retries) is cleared, for pieces off the window too.
  eq(q:revive_transient(), 1)
  local k = q:add(piece(), t + 20)
  local req = run(q, 50, function() end, t + 20)
  eq(req["p@320.jpg"], nil); eq(req["p@640.png"], 1); ok(k.displayed)
  -- A tap on a respawned piece clears the preview too, though this job never asked for it.
  local q2 = Art.queue(CFG)
  q2:add(piece(), 0)
  local _, t2 = run(q2, 100, function(_, stage) if stage == "fetch" then return 404 end end)
  local back = q2:add(piece(), t2)
  run(q2, 10, function() end, t2)
  eq(q2:revive(back), 2)
  local req2 = run(q2, 50, function() end, t2 + 1)
  eq(req2["p@320.jpg"], nil, "revived, but the job that would ask is gone")
  q2:add(piece(), t2 + 10)
  eq(run(q2, 50, function() end, t2 + 10)["p@320.jpg"], 1)
end)

test("art: a piece cancelled mid-request never draws its late answer", function()
  local q = Art.queue(CFG)
  local j = q:add(piece(), 0)
  local f = q:frame(0.1, 0, false, true)
  eq(f.fetch[1], j)
  ok(q:cancel(j, 0.2))
  eq(q:fetched(j, q.gen, 0.3, 200, 10, 1), false)
  eq(j.state, "cancelled")
end)
