-- Ported from apps/web/src/features/hall/scene/quality.test.ts.
local Quality = require "lua.quality"

local function governor(device_ratio)
  local set = {}
  local g = Quality.governor(function(r) set[#set + 1] = r end, device_ratio or 3)
  local function run(ms, frames, settled)
    for _ = 1, frames do g.sample(ms, settled ~= false) end
  end
  return g, set, run
end

local function same(a, b)
  eq(#a, #b, "length")
  for i = 1, #a do eq(a[i], b[i], "item " .. i) end
end

test("a device holding its budget, or a steady 30fps cap, keeps full resolution", function()
  for _, ms in ipairs({ 16.7, 33.3 }) do
    local g, set, run = governor()
    run(ms, 600)
    eq(g.ratio(), 3)
    same(set, { 3 })
  end
end)

test("every frame far too slow steps down promptly, all the way to 1", function()
  local g, set, run = governor()
  run(150, 15)
  ok(g.ratio() < 3, "one short run of slow frames is enough")
  ok(g.ratio() <= 1.5, "the first step aims for the frame budget, not one notch")
  run(150, 60)
  eq(g.ratio(), 1)
  local seen = {}
  for _, r in ipairs(set) do ok(not seen[r], "the canvas is resized only when the ratio changes"); seen[r] = true end
end)

test("moderately slow frames under the old 100ms cut-off still step down", function()
  local g, _, run = governor()
  run(70, 30)
  ok(g.ratio() < 3)
end)

test("one long pause, a hidden tab, or unsettled frames never count", function()
  local g, _, run = governor()
  run(16.7, 100)
  g.sample(500, true)
  run(16.7, 100)
  eq(g.ratio(), 3)

  -- Slow frames broken up by resumes from a hidden tab never form a run.
  local hidden, _, hrun = governor()
  for _ = 1, 20 do
    hrun(150, 8)
    hidden.sample(5000, true)
  end
  eq(hidden.ratio(), 3)

  local early, _, erun = governor()
  erun(150, 200, false)
  eq(early.ratio(), 3)
end)

test("a reset (resize, resume) forgets the frames so far", function()
  local g, _, run = governor()
  run(150, 10)
  g.reset()
  run(150, 10)
  eq(g.ratio(), 3)
end)

test("already at 1 stays at 1", function()
  local g, set, run = governor(1)
  run(150, 200)
  eq(g.ratio(), 1)
  same(set, { 1 })
end)

test("fractional and zoomed device ratios start at the device ratio and only step down", function()
  same(Quality.steps(2.625), { 2.625, 2.5, 2, 1.5, 1.25, 1 })
  same(Quality.steps(1.25), { 1.25, 1 })
  same(Quality.steps(4), { 3, 2.5, 2, 1.5, 1.25, 1 })
  same(Quality.steps(0.8), { 0.8 })
  local g, _, run = governor(0.8)
  run(150, 100)
  eq(g.ratio(), 0.8)
end)
