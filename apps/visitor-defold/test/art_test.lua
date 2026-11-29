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
