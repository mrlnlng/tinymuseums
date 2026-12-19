local Art = require "lua.art"

test("painting URLs join the base and the fixture's relative path", function()
  eq(Art.url("http://127.0.0.1:8080/", "pieces/piece-a.png"), "http://127.0.0.1:8080/pieces/piece-a.png")
  eq(Art.url("http://host/app", "pieces/piece-a.png"), "http://host/app/pieces/piece-a.png")
  eq(Art.url("http://host/", "/pieces/piece-a.png"), "http://host/pieces/piece-a.png")
end)

test("a painting's atlas is one frame covering the whole image", function()
  local a = Art.atlas("piece-a", "/pieces/piece-a.texturec", 821, 1160)
  eq(a.texture, "/pieces/piece-a.texturec")
  eq(a.animations[1].id, "piece-a")
  eq(a.geometries[1].vertices[6], 1160)
  eq(a.geometries[1].uvs[5], 821)
  eq(#a.geometries[1].indices, 6)
end)

local CFG = { tiers = { 640, 1024 }, max_inflight = 2, jobs_per_frame = 1, max_job_bytes = 1000, max_job_pixels = 800000, timeout = 5 }

test("tier: the smallest at least as long as drawn, else the largest that fits the pixel cap", function()
  eq(Art.tier(500, 0.7, CFG), 1)
  eq(Art.tier(640, 0.7, CFG), 1)
  eq(Art.tier(800, 0.7, CFG), 2)
  eq(Art.tier(5000, 0.7, CFG), 2)
  -- 1024 x 1024 x 0.9 breaks the 800,000 pixel cap, so the hall gets 640 however large it draws.
  eq(Art.tier(5000, 0.9, CFG), 1)
  eq(Art.tier(100, 1, { tiers = { 1024 }, max_job_pixels = 10 }), nil)
  eq(Art.tier_path("pieces/piece-a", 640), "pieces/piece-a@640.png")
end)

local function jobs(q, xs)
  local out = {}
  for i, x in ipairs(xs) do out[i] = q:add({ name = "p" .. i, x = x, need_px = 900, aspect = 0.7 }, 0) end
  return out
end

test("queue: fetches start nearest the camera, at most max_inflight at once", function()
  local q = Art.queue(CFG)
  local j = jobs(q, { 30, 5, 20, 1 })
  local f = q:frame(0, 0, false)
  eq(#f.fetch, 2)
  eq(f.fetch[1], j[4])
  eq(f.fetch[2], j[2])
  eq(#q:frame(0, 0, false).fetch, 0)
  q:fetched(j[4], q.gen, 0.1, 200, 10)
  eq(q:frame(0.1, 0, false).fetch[1], j[3])
end)

test("queue: one decode or upload per frame, uploads first, none on a press frame", function()
  local q = Art.queue(CFG)
  local j = jobs(q, { 1, 2 })
  q:frame(0, 0, false)
  q:fetched(j[1], q.gen, 0.1, 200, 10)
  q:fetched(j[2], q.gen, 0.1, 200, 10)
  eq(#q:frame(0.2, 0, true).step, 0)
  local s = q:frame(0.3, 0, false).step
  eq(#s, 1); eq(s[1], j[1]); eq(j[1].state, "decoding")
  q:decoded(j[1], q.gen, 0.3, true, 12)
  s = q:frame(0.4, 0, false).step
  eq(s[1], j[1]); eq(j[1].state, "uploading")
  q:uploaded(j[1], q.gen, 0.4, true, 3)
  eq(q:frame(0.5, 0, false).step[1], j[2])
  q:decoded(j[2], q.gen, 0.5, true, 12)
  q:frame(0.6, 0, false)
  q:uploaded(j[2], q.gen, 0.6, true, 3)
  ok(q:settled())
  eq(j[1].decode_ms, 12); eq(j[1].upload_ms, 3)
end)

test("queue: a missing or broken picture is terminal; a dropped connection is asked again", function()
  local q = Art.queue(CFG)
  local j = jobs(q, { 1, 2 })
  q:frame(0, 0, false)
  q:fetched(j[1], q.gen, 0.1, 404, 0)
  eq(j[1].state, "failed"); eq(j[1].why, "http 404")
  q:fetched(j[2], q.gen, 0.1, 200, 10)
  q:frame(0.2, 0, false)
  q:decoded(j[2], q.gen, 0.2, false, 5)
  eq(j[2].why, "decode")
  ok(q:settled())
  local f = q:frame(1, 0, false)
  eq(#f.fetch + #f.step, 0)
  -- Status 0 (offline, aborted) and server errors are transient: the piece waits, then asks again.
  for _, status in ipairs({ 0, 408, 429, 500, 503 }) do ok(Art.transient(status), "transient " .. status) end
  for _, status in ipairs({ 400, 403, 404, 410 }) do ok(not Art.transient(status), "terminal " .. status) end
  local r = jobs(q, { 3 })[1]
  q:frame(2, 0, false)
  eq(r.attempt, 1)
  q:fetched(r, q.gen, 2.1, 0, 0, 1)
  eq(r.state, "backoff"); eq(r.why, "http 0")
  ok(not q:settled(), "a piece waiting out a backoff is not settled")
  eq(#q:frame(2.5, 0, false).fetch, 0) -- the first wait is a second
  local again = q:frame(3.2, 0, false).fetch
  eq(again[1], r); eq(r.attempt, 2)
  q:fetched(r, q.gen, 3.3, 503, 0, 2)
  eq(r.state, "backoff")
  eq(#q:frame(4.5, 0, false).fetch, 0) -- the second wait is two seconds
  eq(q:frame(5.4, 0, false).fetch[1], r); eq(r.attempt, 3)
  q:fetched(r, q.gen, 5.5, 200, 10, 3)
  eq(r.state, "fetched")
end)

test("queue: backoff is bounded and keeps asking while the piece is on screen", function()
  local q = Art.queue(CFG)
  local j = jobs(q, { 1 })[1]
  local t = 0
  for attempt = 1, 8 do
    local f = q:frame(t, 0, false)
    eq(f.fetch[1], j, "attempt " .. attempt); eq(j.attempt, attempt)
    q:fetched(j, q.gen, t, 0, 0, attempt)
    eq(j.state, "backoff")
    local wait = j.retry_at - t
    ok(wait <= 8, "wait " .. wait .. " is bounded")
    t = j.retry_at
  end
  -- A connection that comes back skips the rest of the wait.
  q:frame(t, 0, false) -- attempt 9 in flight
  q:fetched(j, q.gen, t, 0, 0, 9)
  eq(q:retry_now(t + 0.1), 1)
  eq(q:frame(t + 0.1, 0, false).fetch[1], j)
end)
test("queue: a response over the byte cap drops to the next smaller tier, then fails", function()
  local q = Art.queue(CFG)
  local j = jobs(q, { 1 })[1]
  q:frame(0, 0, false)
  eq(j.tier, 2)
  q:fetched(j, q.gen, 0.1, 200, 5000)
  eq(j.tier, 1); eq(j.state, "queued")
  q:frame(0.2, 0, false)
  q:fetched(j, q.gen, 0.3, 200, 5000)
  eq(j.state, "failed"); eq(j.why, "too big")
end)

test("queue: a slow transfer still receiving bytes is never given up; a stalled one is retried", function()
  local cfg = setmetatable({ stall = 10, first_byte = 20, min_rate = 25000, max_wait = 90 }, { __index = CFG })
  local q = Art.queue(cfg)
  local j = jobs(q, { 1 })[1]
  q:frame(0, 0, false)
  -- 60 s of a trickle: a byte count that keeps rising keeps the request alive.
  for t = 5, 60, 5 do
    ok(q:progress(j, q.gen, t, t * 1000, 1))
    local f = q:frame(t + 0.1, 0, false)
    eq(#f.abort, 0, "alive at " .. t); eq(j.state, "fetching")
  end
  -- Then nothing for longer than `stall`: given up, cancelled by the caller, and asked again.
  local f = q:frame(70.2, 0, false)
  eq(#f.abort, 1); eq(f.abort[1].job, j); eq(f.abort[1].attempt, 1); eq(j.state, "backoff"); eq(j.why, "stall")
  eq(q:frame(71.3, 0, false).fetch[1], j); eq(j.attempt, 2)
  -- The given-up attempt's late answer and progress are dropped; the new attempt's answer counts.
  eq(q:progress(j, q.gen, 71.5, 999999, 1), false)
  eq(q:fetched(j, q.gen, 71.6, 200, 10, 1), false)
  eq(j.state, "fetching")
  eq(q:fetched(j, q.gen, 72, 200, 10, 2), true)
  eq(j.state, "fetched")
end)

test("queue: with no progress reports, a request gets a deadline sized for the file", function()
  local cfg = setmetatable({ stall = 10, first_byte = 20, min_rate = 25000, max_wait = 90, max_job_bytes = 1200000 }, { __index = CFG })
  local q = Art.queue(cfg)
  -- A 1024 tier may be 1.2 MB: 48 s at 200 kbit/s, not 20.
  local j = q:add({ name = "big", x = 1, need_px = 900, aspect = 0.7 }, 0)
  eq(j.tier, 2)
  q:frame(0, 0, false)
  eq(#q:frame(30, 0, false).abort, 0)
  eq(#q:frame(47, 0, false).abort, 0)
  local f = q:frame(48.5, 0, false)
  eq(#f.abort, 1); eq(f.timed_out[1], j)
  -- The next attempt doubles it.
  q:frame(50, 0, false)
  eq(j.attempt, 2)
  eq(#q:frame(50 + 90, 0, false).abort, 0)
  eq(#q:frame(50 + 90.5, 0, false).abort, 1) -- capped at max_wait
  ok(not q:settled())
end)

test("queue: leaving cancels pending jobs; reports from before re-entering are dropped", function()
  local q = Art.queue(CFG)
  local old = jobs(q, { 1, 2 })
  q:frame(0, 0, false)
  local gen = q.gen
  local cancelled = q:cancel_all(0.1)
  eq(#cancelled, 2); eq(old[1].state, "cancelled")
  local new = jobs(q, { 1 })[1]
  q:frame(0.2, 0, false)
  eq(q:fetched(old[1], gen, 0.3, 200, 10), false)
  eq(new.state, "fetching")
  eq(q:fetched(new, q.gen, 0.4, 200, 10), true)
end)

test("queue: cancelling one job leaves the others running and drops its late report", function()
  local q = Art.queue(CFG)
  local j = jobs(q, { 1, 2 })
  q:frame(0, 0, false)
  ok(q:cancel(j[1], 0.1)); eq(j[1].state, "cancelled")
  eq(q:fetched(j[1], q.gen, 0.2, 200, 10), false)
  eq(q:fetched(j[2], q.gen, 0.2, 200, 10), true)
  ok(not q:cancel(j[1], 0.3))
end)

-- Line B: a touch down or a fast fling holds decode/upload, but fetching keeps going, and fairness
-- lets a placeholder wait no longer than max_placeholder of an ongoing drag.
local HOLD = {
  tiers = { 640, 1024 }, max_inflight = 2, jobs_per_frame = 1, max_job_bytes = 1000,
  max_job_pixels = 800000, timeout = 5, preview_dpr = 3, max_placeholder = 2.0,
  max_total_bytes = 10000000,
}

test("queue: a held touch does not decode or upload, but new fetches still start", function()
  local q = Art.queue(HOLD)
  local j = jobs(q, { 1, 2 })
  local f = q:frame(0, 0, true)
  eq(#f.fetch, 2); eq(#f.step, 0)
  q:fetched(j[1], q.gen, 0.1, 200, 10)
  eq(#q:frame(0.2, 0, true).step, 0)
  local s = q:frame(0.3, 0, false).step
  eq(#s, 1); eq(s[1], j[1]); eq(j[1].state, "decoding")
end)

test("queue: a fast fling holds steps until it ends, and fetches keep starting", function()
  local cfg = setmetatable({ max_inflight = 1 }, { __index = HOLD })
  local q = Art.queue(cfg)
  local j = jobs(q, { 1, 2 })
  eq(#q:frame(0, 0, true).fetch, 1) -- one slot in flight, a fling does not stop it
  q:fetched(j[1], q.gen, 0.1, 200, 10)
  local f = q:frame(0.2, 0, true)
  eq(#f.fetch, 1); eq(f.fetch[1], j[2]); eq(#f.step, 0)
  eq(#q:frame(0.3, 0, false).step, 1)
end)

test("queue: fairness bounds a held painting's placeholder on a long slow drag", function()
  local q = Art.queue(HOLD)
  local j = jobs(q, { 1 })[1]
  q:frame(0, 0, false)
  q:fetched(j, q.gen, 0.05, 200, 10)
  local t = 0
  -- A held painting that has already waited before the drag (fetch held) is not rushed on frame one:
  -- the fairness clock is this gesture's continuous busy time, not the job's age.
  eq(#q:frame(0.001, 0, true).step, 0)
  while j.state ~= "uploaded" and t < 6 do
    t = t + 1 / 60
    for _, job in ipairs(q:frame(t, 0, true).step) do
      if job.state == "decoding" then q:decoded(job, q.gen, t, true, 10)
      else q:uploaded(job, q.gen, t, true, 10, 1146880) end
    end
  end
  ok(j.state == "uploaded", "still " .. tostring(j.state) .. " after 6 s")
  ok(j.placeholder_ms <= 2200, "placeholder " .. tostring(j.placeholder_ms) .. " ms")
  ok(q.longest_placeholder <= 2200, "longest placeholder " .. tostring(q.longest_placeholder) .. " ms")
  ok(j.placeholder_ms >= 1500, "the first swipe frames stayed free of the decode: " .. tostring(j.placeholder_ms) .. " ms")
end)

-- Walks one job's current round to its upload. `t` is advanced a frame per returned step.
local function walk_round(q, j, t)
  q:frame(t, 0, false, false)
  q:fetched(j, q.gen, t + 0.1, 200, 10)
  local s = q:frame(t + 0.2, 0, false, false).step
  eq(#s, 1); eq(s[1], j); eq(j.state, "decoding")
  q:decoded(j, q.gen, t + 0.2, true, 5)
  s = q:frame(t + 0.3, 0, false, false).step
  eq(#s, 1); eq(s[1], j); eq(j.state, "uploading")
  return t + 0.3
end

test("queue: at DPR 3 a slot previews 640 and upgrades to 1024 only when the hall is at rest", function()
  local q = Art.queue(HOLD)
  local j = q:add({ name = "p", x = 1, need_px = 900, aspect = 0.7 }, 0, 3)
  eq(j.tier, 1); eq(j.target_tier, 2); eq(j.round, 1); eq(j.preview, true)
  walk_round(q, j, 0)
  q:uploaded(j, q.gen, 0.4, true, 2, 1146880)
  eq(j.state, "uploaded"); eq(j.display_tier, 1)
  ok(not q:settled(), "a preview with a pending upgrade is not settled")
  -- Not at rest: the preview stays, no upgrade request.
  eq(#q:frame(0.5, 0, false, false).fetch, 0); eq(j.state, "uploaded")
  -- At rest: the target tier is queued as round 2.
  q:frame(0.6, 0, false, true)
  eq(j.state, "queued"); eq(j.tier, 2); eq(j.round, 2)
  local t = walk_round(q, j, 0.6)
  q:uploaded(j, q.gen, t + 0.1, true, 2, 2969600)
  eq(j.display_tier, 2); eq(j.target_tier, 2); eq(j.tier, 2)
  ok(q:settled(), "the upgraded slot is settled")
  eq(q.resident, 1146880 + 2969600)
  q:released(1146880)
  eq(q.resident, 2969600); eq(q.peak, 1146880 + 2969600)
end)

test("queue: a late 640 report never replaces the 1024 upgrade", function()
  local q = Art.queue(HOLD)
  local j = q:add({ name = "p", x = 1, need_px = 900, aspect = 0.7 }, 0, 3)
  walk_round(q, j, 0)
  q:uploaded(j, q.gen, 0.4, true, 2, 1146880)
  q:frame(0.5, 0, false, true) -- upgrade queued
  eq(j.round, 2); eq(j.tier, 2)
  q:frame(0.6, 0, false, false) -- upgrade fetch in flight
  local gen = j.gen
  -- Reports from the preview round arrive after the sprite is still on 640.
  eq(q:decoded(j, gen, 0.7, true, 999), false)
  eq(q:uploaded(j, gen, 0.7, true, 999, 1146880), false)
  eq(j.display_tier, 1); eq(j.state, "fetching")
  -- Finish the upgrade; an older generation's report and a late preview upload are both dropped.
  q:fetched(j, gen, 0.8, 200, 10)
  q:frame(0.9, 0, false, false)
  q:decoded(j, gen, 0.9, true, 5)
  local s = q:frame(1.0, 0, false, false).step
  eq(s[1], j)
  q:uploaded(j, gen, 1.0, true, 2, 2969600)
  eq(j.display_tier, 2); eq(j.state, "uploaded")
  eq(q:uploaded(j, gen - 1, 1.1, true, 1, 1146880), false)
  eq(q:uploaded(j, gen, 1.1, true, 1, 1146880), false)
  eq(j.display_tier, 2); eq(j.texture_bytes, 2969600)
end)

test("queue: total resident texture bytes are capped; an upload waits for a release", function()
  local cfg = setmetatable({ max_total_bytes = 1500000 }, { __index = HOLD })
  local q = Art.queue(cfg)
  -- Two 640 previews (1,146,880 texture bytes each): one fits the cap, the second must wait.
  local j1 = q:add({ name = "p1", x = 1, need_px = 500, aspect = 0.7 }, 0)
  local j2 = q:add({ name = "p2", x = 2, need_px = 500, aspect = 0.7 }, 0)
  eq(j1.tier, 1); eq(j2.tier, 1)
  eq(#q:frame(0, 0, false).fetch, 2)
  q:fetched(j1, q.gen, 0.1, 200, 10)
  q:fetched(j2, q.gen, 0.1, 200, 10)
  local s = q:frame(0.2, 0, false).step -- nearest first: j1 decodes
  eq(s[1], j1); q:decoded(j1, q.gen, 0.2, true, 5)
  s = q:frame(0.3, 0, false).step -- j1 uploads
  eq(s[1], j1); q:uploaded(j1, q.gen, 0.3, true, 2, 1146880)
  eq(q.resident, 1146880)
  s = q:frame(0.4, 0, false).step -- j2 decodes
  eq(s[1], j2); q:decoded(j2, q.gen, 0.4, true, 5)
  -- Its texture would take resident past the cap: no upload step until something is released.
  eq(#q:frame(0.5, 0, false).step, 0)
  eq(q.resident, 1146880)
  q:released(1146880)
  s = q:frame(0.6, 0, false).step
  eq(s[1], j2); q:uploaded(j2, q.gen, 0.6, true, 2, 1146880)
  eq(q.resident, 1146880)
  ok(q.peak >= 1146880 and q.peak <= cfg.max_total_bytes, "peak " .. tostring(q.peak))
  ok(q:settled())
end)

test("queue: after release a fling decodes 640 previews at once, full-size work still waits", function()
  local q = Art.queue(HOLD)
  local p = q:add({ name = "preview", x = 1, need_px = 900, aspect = 0.7 }, 0, 3)
  local f = q:add({ name = "full", x = 2, need_px = 900, aspect = 0.7 }, 0, 1)
  eq(p.tier, 1); eq(p.preview, true); eq(f.tier, 2); eq(f.preview, false)
  q:frame(0, 0, false)
  q:fetched(p, q.gen, 0.1, 200, 10)
  q:fetched(f, q.gen, 0.1, 200, 10)
  -- A finger still down holds both.
  eq(#q:frame(0.2, 0, true, false, true).step, 0)
  -- Finger up with a fast fling: the 640 preview decodes, the full-size job stays fetched.
  local s = q:frame(0.3, 0, true, false, false).step
  eq(#s, 1); eq(s[1], p); eq(p.state, "decoding"); eq(f.state, "fetched")
  q:decoded(p, q.gen, 0.3, true, 5)
  s = q:frame(0.4, 0, true, false, false).step
  eq(#s, 1); eq(s[1], p); q:uploaded(p, q.gen, 0.4, true, 2, 1146880)
  -- The full-size job still waits for the fling to end.
  eq(#q:frame(0.5, 0, true, false, false).step, 0)
  s = q:frame(0.6, 0, false).step
  eq(#s, 1); eq(s[1], f)
end)

test("the card's popover sits above the painting, or below when the top is crowded", function()
  local p = Art.popover(390, 844, { x = 60, y = 250, w = 270, h = 191 }, 298, 126)
  eq(p.x, 46); eq(p.y, 106); eq(p.w, 298); eq(p.up, false); eq(p.arrow_x, 195)
  local low = Art.popover(390, 844, { x = 60, y = 60, w = 270, h = 191 }, 298, 126)
  eq(low.up, true); eq(low.y, 60 + 191 + 18)
  local edge = Art.popover(390, 844, { x = 0, y = 250, w = 80, h = 60 }, 298, 126)
  eq(edge.x, 12); eq(edge.arrow_x, 40)
  local narrow = Art.popover(300, 600, { x = 40, y = 250, w = 200, h = 150 }, 298, 126)
  eq(narrow.w, 276)
end)

-- Order and holds across the wall: the tapped piece, then what is on screen, then the next one ahead.
local VIEW = { half = 2, dir = 1 }

local function pieces(q, list)
  local out = {}
  for i, p in ipairs(list) do
    out[i] = q:add({ name = p[2] or ("p" .. i), x = p[1], w = 1, kind = p[3] or "painting", need_px = 500, aspect = 0.7 }, 0)
  end
  return out
end

test("queue: on-screen paintings start first and off-screen ones wait for their first picture", function()
  local cfg = setmetatable({ max_inflight = 4 }, { __index = CFG })
  local q = Art.queue(cfg)
  -- Camera at 0, view +/-2: "on" is on screen, "ahead" is the nearest off screen, the rest wait.
  local j = pieces(q, { { 1, "on" }, { 4, "ahead" }, { 9, "far" }, { -9, "behind" }, { 6, "cafe", "scenery" } })
  local f = q:frame(0, 0, false, false, false, VIEW)
  eq(#f.fetch, 2); eq(f.fetch[1], j[1]); eq(f.fetch[2], j[2])
  eq(j[1].rank, 1); eq(j[2].rank, 3); eq(j[3].rank, 4); eq(j[5].rank, 5)
  eq(q:waiting(), 2)
  -- The on-screen piece draws: the one ahead still waits, so the rest still hold.
  q:fetched(j[1], q.gen, 0.1, 200, 10); q:frame(0.2, 0, false, false, false, VIEW)
  q:decoded(j[1], q.gen, 0.2, true, 1); q:frame(0.3, 0, false, false, false, VIEW)
  q:uploaded(j[1], q.gen, 0.3, true, 1)
  eq(#q:frame(0.4, 0, false, false, false, VIEW).fetch, 0)
  eq(q:waiting(), 1)
  q:fetched(j[2], q.gen, 0.5, 200, 10); q:frame(0.6, 0, false, false, false, VIEW)
  q:decoded(j[2], q.gen, 0.6, true, 1); q:frame(0.7, 0, false, false, false, VIEW)
  q:uploaded(j[2], q.gen, 0.7, true, 1)
  eq(q:waiting(), 0)
  eq(q:waiting(true), 0, "both are at their own tier")
  -- Now the other paintings, and scenery only after every painting has its picture.
  -- One at a time, nearest first (the one ahead wins a tie), so each lands as soon as it can.
  f = q:frame(0.8, 0, false, false, false, VIEW)
  eq(#f.fetch, 1); eq(f.fetch[1], j[3]); eq(j[3].rank, 3)
  eq(j[5].state, "queued")
end)

test("variant_for: the smallest artwork JPEG covering the slot's window after the cover crop", function()
  local V = { { url = "320", width = 320, height = 472, bytes = 30000 }, { url = "640", width = 640, height = 944, bytes = 122000 },
    { url = "1080", width = 1080, height = 1593, bytes = 300000 }, { url = "2400", width = 2400, height = 3541, bytes = 1500000 } }
  -- A portrait slot 2.05 x 2.9 units; its artwork rect is the window (0.59 x 0.66) grown 1.2 times.
  local W, H = 2.0525, 2.9
  local rect = Art.preview_rect(0, 0, W, H, 1, 1)
  local cfg = { max_job_pixels = 1048576 * 4, max_job_bytes = 1200000 }
  eq(Art.variant_for(V, W, H, 200 / rect.w, cfg).url, "320", "200 device px across: the preview size is enough")
  eq(Art.variant_for(V, W, H, 600 / rect.w, cfg).url, "640")
  eq(Art.variant_for(V, W, H, 900 / rect.w, cfg).url, "1080")
  eq(Art.variant_for(V, W, H, 5000 / rect.w, cfg).url, "1080", "nothing covers: the largest within the decode caps")
  eq(Art.variant_for({ V[1], V[2] }, W, H, 900 / rect.w, cfg).url, "640", "a piece with nothing above 640")
  eq(Art.variant_for(nil, W, H, 600, cfg), nil, "an older server: no variants, the PNG tiers")
  eq(Art.tier_px({ tier = 1, sharp = V[2] }), 640); eq(Art.tier_px({ tier = 0 }), 0); eq(Art.tier_px({ tier = 2 }, CFG), 1024)
end)

test("queue: a slot with an artwork JPEG previews, then sharpens with that JPEG instead of a PNG tier", function()
  local q = Art.queue(setmetatable({ max_inflight = 4, max_job_bytes = 2000000 }, { __index = CFG }))
  local sharp = { url = "640.jpg", width = 640, height = 944, bytes = 122000 }
  local j = q:add({ name = "a", x = 0, w = 1, need_px = 900, aspect = 0.7, preview_url = "p.jpg", preview_w = 320, preview_h = 472,
    sharp = sharp }, 0)
  eq(j.tier, 0); eq(j.target_tier, 1); eq(j.preview, true)
  q:frame(0, 0, false, false, false, VIEW)
  q:fetched(j, q.gen, 0.1, 200, 10); q:frame(0.2, 0, false, false, false, VIEW)
  q:decoded(j, q.gen, 0.2, true, 1); q:frame(0.3, 0, false, false, false, VIEW)
  q:uploaded(j, q.gen, 0.3, true, 1, 320 * 472 * 4)
  q:frame(1, 0, false, true, false, VIEW) -- at rest: the sharp round is queued...
  local f = q:frame(1.1, 0, false, true, false, VIEW) -- ...and asked for on the next frame
  eq(j.tier, 1); eq(j.round, 2); eq(f.fetch[1], j); eq(j.est_bytes, 640 * 944 * 4)
  eq(Art.tier_px(j), 640)
  -- The preview already covers the slot: no second round at all.
  local k = q:add({ name = "b", x = 0, w = 1, need_px = 300, aspect = 0.7, preview_url = "p.jpg", preview_w = 320, preview_h = 472,
    sharp = { url = "320.jpg", width = 320, height = 472 } }, 0)
  eq(k.target_tier, 0); eq(k.preview, false); eq(k.sharp, nil)
end)

test("queue: only a piece on screen is sharpened; one behind the visitor keeps its preview", function()
  local q = Art.queue(setmetatable({ max_inflight = 4 }, { __index = CFG }))
  local j = pieces(q, { { 9, "behind" } })
  j[1].preview_url, j[1].preview, j[1].tier = "p.jpg", true, 0
  q:frame(0, 9, false, false, false, VIEW)
  q:fetched(j[1], q.gen, 0.1, 200, 10); q:frame(0.2, 9, false, false, false, VIEW)
  q:decoded(j[1], q.gen, 0.2, true, 1); q:frame(0.3, 9, false, false, false, VIEW)
  q:uploaded(j[1], q.gen, 0.3, true, 1)
  -- The visitor walked on: the camera is now far from it and at rest.
  q:frame(1, 0, false, true, false, VIEW); q:frame(1.1, 0, false, true, false, VIEW)
  eq(j[1].round, 1, "no speculative upgrade off screen")
  q:frame(2, 9, false, true, false, VIEW)
  eq(j[1].round, 2, "back in front of it: it sharpens")
end)

test("queue: a late answer for an older attempt of the sharp JPEG is dropped and the preview stays", function()
  local q = Art.queue(setmetatable({ max_inflight = 4, max_job_bytes = 2000000 }, { __index = CFG }))
  local j = q:add({ name = "a", x = 0, w = 1, need_px = 900, aspect = 0.7, preview_url = "p.jpg", preview_w = 320, preview_h = 472,
    sharp = { url = "640.jpg", width = 640, height = 944, bytes = 122000 } }, 0)
  q:frame(0, 0, false, false, false, VIEW)
  q:fetched(j, q.gen, 0.1, 200, 10, j.attempt); q:frame(0.2, 0, false, false, false, VIEW)
  q:decoded(j, q.gen, 0.2, true, 1); q:frame(0.3, 0, false, false, false, VIEW)
  q:uploaded(j, q.gen, 0.3, true, 1, 320 * 472 * 4)
  q:frame(1, 0, false, true, false, VIEW); q:frame(1.1, 0, false, true, false, VIEW)
  eq(j.round, 2); eq(j.state, "fetching")
  local first = j.attempt
  -- The sharp request stalls and is asked again: the first attempt's late answer must not be drawn.
  q:frame(1.1 + 200, 0, false, true, false, VIEW)
  q:frame(1.1 + 202, 0, false, true, false, VIEW)
  ok(j.attempt > first or j.state == "backoff" or j.state == "queued", "the stalled attempt was given up")
  eq(q:fetched(j, q.gen, 1.1 + 203, 200, 10, first), false, "the old attempt's answer is stale")
  eq(j.display_tier, 0, "the preview is still what is drawn")
  -- A whole new generation (the hall was left and re-entered) drops it too.
  eq(q:fetched(j, q.gen - 1, 1.1 + 204, 200, 10, j.attempt), false)
end)

test("queue: a sharper round for a piece left behind is paused when the one in front needs it", function()
  local q = Art.queue(setmetatable({ max_inflight = 8 }, { __index = CFG }))
  local j = pieces(q, { { 0, "a" }, { 8, "b" } })
  for _, x in ipairs(j) do x.preview_url, x.preview, x.tier = "p.jpg", true, 0 end
  local function show(job, cx, t)
    q:frame(t, cx, false, false, false, VIEW)
    q:fetched(job, q.gen, t + 0.01, 200, 10, job.attempt); q:frame(t + 0.02, cx, false, false, false, VIEW)
    q:decoded(job, q.gen, t + 0.02, true, 1); q:frame(t + 0.03, cx, false, false, false, VIEW)
    q:uploaded(job, q.gen, t + 0.03, true, 1)
  end
  show(j[1], 0, 0); q:frame(1, 0, false, true, false, VIEW); q:frame(1.1, 0, false, true, false, VIEW)
  eq(j[1].round, 2); eq(j[1].state, "fetching", "a sharpens in front of the visitor")
  show(j[2], 8, 2)
  local out = q:frame(3, 8, false, true, false, VIEW)
  eq(j[2].round, 2, "b, now in front, sharpens")
  eq(j[1].state, "uploaded", "a is paused"); eq(j[1].round, 1); eq(j[1].display_tier, 0, "a keeps its preview")
  eq(#out.abort, 1); ok(out.abort[1].job == j[1], "a's request is cancelled")
  eq(q:fetched(j[1], q.gen, 3.1, 200, 10, j[1].attempt), false, "a late answer for a is dropped")
end)

test("queue: on a fast link the painting just ahead sharpens before the visitor reaches it", function()
  local function run(ahead)
    local q = Art.queue(setmetatable({ max_inflight = 8 }, { __index = CFG }))
    local j = pieces(q, { { 6, "ahead" } })[1]
    j.preview_url, j.preview, j.tier = "p.jpg", true, 0
    local view = { half = 2, dir = 1, ahead = ahead }
    q:frame(0, 0, false, false, false, view)
    q:fetched(j, q.gen, 0.01, 200, 10, j.attempt); q:frame(0.02, 0, false, false, false, view)
    q:decoded(j, q.gen, 0.02, true, 1); q:frame(0.03, 0, false, false, false, view)
    q:uploaded(j, q.gen, 0.03, true, 1)
    q:frame(1, 0, false, true, false, view); q:frame(1.1, 0, false, true, false, view)
    return j
  end
  local slow = run(false)
  eq(slow.rank, 4, "the painting ahead is off screen")
  eq(slow.round, 1, "a slow link waits until it is on screen")
  eq(run(true).round, 2, "a fast link sharpens it ahead of time")
end)

test("queue: scenery on screen waits while a painting on screen has no picture", function()
  local cfg = setmetatable({ max_inflight = 4 }, { __index = CFG })
  local q = Art.queue(cfg)
  local j = pieces(q, { { 1, "on" }, { -1, "cafe", "scenery" } })
  local f = q:frame(0, 0, false, false, false, VIEW)
  eq(#f.fetch, 1, "the painting's preview has the connection to itself"); eq(f.fetch[1], j[1])
  eq(j[2].rank, 2); eq(j[2].state, "queued")
  q:fetched(j[1], q.gen, 0.1, 200, 10); q:frame(0.2, 0, false, false, false, VIEW)
  q:decoded(j[1], q.gen, 0.2, true, 1); q:frame(0.3, 0, false, false, false, VIEW)
  q:uploaded(j[1], q.gen, 0.3, true, 1)
  f = q:frame(0.4, 0, false, false, false, VIEW)
  eq(#f.fetch, 1); eq(f.fetch[1], j[2], "then the scenery")
end)

test("queue: the tapped piece jumps every queue", function()
  local q = Art.queue(CFG) -- two in flight
  local j = pieces(q, { { 1, "a" }, { 1.5, "b" }, { 8, "tapped" } })
  q:tap(j[3])
  local f = q:frame(0, 0, false, false, false, VIEW)
  eq(f.fetch[1], j[3]); eq(j[3].rank, 0); eq(f.fetch[2], j[1])
  eq(q:waiting(), 3)
end)

test("queue: a failed retry of a piece off screen waits until it is wanted again", function()
  local q = Art.queue(CFG)
  local j = pieces(q, { { 1, "on" } })[1]
  q:frame(0, 0, false, false, false, VIEW)
  q:fetched(j, q.gen, 0.1, 0, 0, 1)
  eq(j.state, "backoff")
  -- The visitor walked away: it is behind other pieces now, not asked for.
  local far = { half = 2, dir = 1 }
  local more = pieces(q, { { 30, "next" }, { 33, "after" } })
  local other = more[1]
  eq(#q:frame(5, 30, false, false, false, far).fetch, 2); eq(other.state, "fetching"); eq(more[2].state, "fetching")
  eq(j.state, "backoff")
  q:fetched(other, q.gen, 5.1, 200, 10)
  eq(j.state, "backoff")
  -- Back in front of it, it is asked again.
  eq(q:frame(6, 1, false, false, false, VIEW).fetch[1], j)
end)

test("queue: the small artwork JPEG comes first on every device, then the sharp tier", function()
  local q = Art.queue(HOLD)
  local j = q:add({ name = "p", x = 1, need_px = 500, aspect = 0.7, preview_url = "a@320.jpg", preview_w = 320, preview_h = 457 }, 0, 1)
  eq(j.tier, 0); eq(j.target_tier, 1); eq(j.preview, true); eq(j.est_bytes, 320 * 457 * 4)
  walk_round(q, j, 0)
  q:uploaded(j, q.gen, 0.4, true, 2, 320 * 457 * 3)
  eq(j.display_tier, 0); ok(j.displayed)
  -- Recognizable now, but an on-screen piece still sharpening keeps optional downloads waiting.
  eq(q:waiting(), 0); eq(q:waiting(true), 1)
  q:frame(0.5, 0, false, true)
  eq(j.state, "queued"); eq(j.tier, 1); eq(j.round, 2)
  -- The sharp tier fails for good: the artwork stays on the wall, nothing more is asked.
  q:frame(0.6, 0, false, false)
  q:fetched(j, q.gen, 0.7, 404, 0, j.attempt)
  eq(j.state, "uploaded"); eq(j.display_tier, 0); eq(j.target_tier, 0)
  ok(q:settled())
end)

test("queue: a sharp tier that keeps dropping out is retried and the artwork stays meanwhile", function()
  local q = Art.queue(HOLD)
  local j = q:add({ name = "p", x = 1, need_px = 500, aspect = 0.7, preview_url = "a@320.jpg" }, 0, 3)
  walk_round(q, j, 0)
  q:uploaded(j, q.gen, 0.4, true, 2, 1000)
  q:frame(0.5, 0, false, true)
  q:frame(0.6, 0, false, false)
  q:fetched(j, q.gen, 0.7, 0, 0, j.attempt)
  eq(j.state, "backoff"); eq(j.display_tier, 0); ok(j.displayed)
  eq(q:frame(2, 0, false, false).fetch[1], j); eq(j.tier, 1)
end)

test("queue: a preview that cannot be had falls through to the piece's own tier", function()
  local q = Art.queue(HOLD)
  local j = q:add({ name = "p", x = 1, need_px = 900, aspect = 0.7, preview_url = "a@320.jpg" }, 0, 1)
  q:frame(0, 0, false)
  q:fetched(j, q.gen, 0.1, 404, 0, 1)
  eq(j.state, "queued"); eq(j.tier, 2); eq(j.preview, false)
  eq(q:frame(0.2, 0, false).fetch[1], j)
end)

test("an artwork preview sits where the image worker composes it in the frame", function()
  -- A portrait slot 2 x 2.826 at (10, 3): the window grown by 1.2 and centred on it.
  local rect, crop = Art.preview_rect(10, 3, 2, 2.826, 320, 457)
  local win = Art.FRAME_WINDOW.portrait
  near(rect.w, 2 * win.w * 1.2, 1e-9); near(rect.h, 2.826 * win.h * 1.2, 1e-9)
  near(rect.x, 10 - 1 + 2 * (win.x + win.w / 2), 1e-9)
  near(rect.y, 3 + 2.826 / 2 - 2.826 * (win.y + win.h / 2), 1e-9)
  -- Cover fit: the crop has the box's aspect and is centred.
  near(crop.w / crop.h, rect.w / rect.h, 1e-9)
  ok(crop.w <= 320 + 1e-9 and crop.h <= 457 + 1e-9)
  near(crop.x * 2 + crop.w, 320, 1e-9); near(crop.y * 2 + crop.h, 457, 1e-9)
  -- A landscape slot uses the landscape window.
  local lr = Art.preview_rect(0, 0, 2.826, 2, 457, 320)
  near(lr.w, 2.826 * Art.FRAME_WINDOW.landscape.w * 1.2, 1e-9)
  -- The cropped atlas shows only that part of the texture.
  local a = Art.atlas("p", "/t", 320, 457, { x = 10, y = 20, w = 300, h = 400 })
  eq(a.animations[1].width, 300); eq(a.geometries[1].uvs[1], 10); eq(a.geometries[1].uvs[4], 420)
  eq(a.geometries[1].vertices[5], 300)
end)

test("queue: while the viewer is open only the tapped piece's wall picture may start", function()
  local q = Art.queue(CFG)
  local j = pieces(q, { { 1, "on" }, { 8, "tapped" } })
  q:tap(j[2])
  local f = q:frame(0, 0, false, true, false, { half = 2, dir = 1, hold = true })
  eq(#f.fetch, 1); eq(f.fetch[1], j[2])
  -- A piece off screen already downloading when the viewer opens gives the connection back at once.
  local q2 = Art.queue(CFG)
  local k = pieces(q2, { { 1, "on" }, { 6, "ahead" } })
  eq(#q2:frame(0, 0, false, false, false, { half = 2, dir = 1 }).fetch, 2)
  local g = q2:frame(1, 0, false, false, false, { half = 2, dir = 1, hold = true })
  eq(#g.abort, 1); eq(g.abort[1].job, k[2]); eq(k[2].state, "queued")
  eq(q2:fetched(k[2], q2.gen, 1.1, 200, 10, 1), false, "its old answer is dropped")
  eq(q2:frame(2, 0, false, false, false, { half = 2, dir = 1 }).fetch[1], k[2])
  eq(k[2].attempt, 2)
end)

test("queue: a piece off screen still loading does not hold back the sharp tier of the one on screen", function()
  local q = Art.queue(HOLD)
  local on = q:add({ name = "on", x = 0, w = 1, need_px = 900, aspect = 0.7, preview_url = "a.jpg" }, 0, 3)
  local ahead = q:add({ name = "ahead", x = 6, w = 1, need_px = 900, aspect = 0.7 }, 0, 3)
  local v = { half = 2, dir = 1 }
  q:frame(0, 0, false, false, false, v)
  q:fetched(on, q.gen, 0.1, 200, 10, 1); q:frame(0.2, 0, false, false, false, v)
  q:decoded(on, q.gen, 0.2, true, 1); q:frame(0.3, 0, false, false, false, v)
  q:uploaded(on, q.gen, 0.3, true, 1)
  eq(ahead.state, "fetching")
  q:frame(1, 0, false, true, false, v)
  eq(on.round, 2); eq(on.state, "queued")
end)
