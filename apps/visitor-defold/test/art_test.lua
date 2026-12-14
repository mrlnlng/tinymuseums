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

test("queue: failures are terminal and never retried", function()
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

test("queue: an unfinished job fails at the timeout and a late response is dropped", function()
  local q = Art.queue(CFG)
  local j = jobs(q, { 1 })[1]
  q:frame(0, 0, false)
  local f = q:frame(5.1, 0, false)
  eq(f.timed_out[1], j); eq(j.why, "timeout")
  eq(q:fetched(j, q.gen, 6, 200, 10), false)
  ok(q:settled())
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
