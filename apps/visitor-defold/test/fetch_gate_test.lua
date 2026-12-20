local Gate = require "lua.fetch_gate"

test("gate: optional downloads wait while the wall waits for a painting", function()
  Gate.reset()
  ok(Gate.background_ok(0), "nothing said yet: free")
  Gate.expect("hall", true, 0)
  ok(Gate.busy()); ok(not Gate.background_ok(1), "the hall's first page is in flight")
  Gate.expect("hall", false, 2)
  Gate.wait("hall", 2, 2)
  ok(not Gate.background_ok(3), "two paintings on screen have no picture")
  Gate.wait("hall", 0, 4)
  ok(not Gate.busy())
  ok(not Gate.background_ok(4.2), "a short settle after the last picture")
  ok(Gate.background_ok(4 + Gate.SETTLE))
  -- A new painting comes into view: optional work waits again.
  Gate.wait("hall", 1, 10)
  ok(not Gate.background_ok(10.5))
  Gate.forget("hall", 11)
  ok(Gate.background_ok(11 + Gate.SETTLE), "leaving the hall frees everything")
end)

test("gate: a wall that can never load does not hold everything forever", function()
  Gate.reset()
  Gate.wait("hall", 3, 0)
  ok(not Gate.background_ok(Gate.MAX_HOLD - 1))
  ok(Gate.background_ok(Gate.MAX_HOLD + 0.1))
  Gate.reset()
end)

test("gate: two sources add up", function()
  Gate.reset()
  Gate.wait("hall", 1, 0)
  Gate.wait("viewer", 1, 0)
  Gate.wait("hall", 0, 1)
  ok(Gate.busy(), "the viewer still waits")
  Gate.wait("viewer", 0, 2)
  ok(not Gate.busy())
  Gate.reset()
end)

test("gate: a slow wall that is still loading keeps the connection past the stuck limit", function()
  Gate.reset()
  Gate.wait("hall", 2, 0)
  Gate.progress(Gate.MAX_HOLD - 5) -- bytes still arriving
  ok(not Gate.background_ok(Gate.MAX_HOLD + 1), "progress resets the stuck clock")
  ok(Gate.background_ok(2 * Gate.MAX_HOLD - 5 + 0.1), "no progress for MAX_HOLD: the wall is stuck")
  Gate.reset()
end)

test("gate: a speculative pack waits for a measured link fast enough to bring it soon", function()
  Gate.reset()
  ok(Gate.speculate_ok(15e6, 10), "nothing timed yet (a hall with no streamed paintings): the idle rule decides")
  Gate.sample(1000, 0.01) -- too small to say anything about bandwidth
  eq(Gate.rate(), nil)
  Gate.sample(1e6, 5.4) -- a framed PNG at 1.5 Mbit/s
  ok(math.abs(Gate.rate() - 1e6 / 5.4) < 1)
  ok(not Gate.speculate_ok(15e6, 10), "the 15 MB pond pack would take ~80 s at 1.5 Mbit/s")
  ok(Gate.speculate_ok(2e6, 10), "the 2 MB rooms pack would take ~11 s")
  Gate.sample(1e6, 0.5) -- the link got faster
  ok(Gate.speculate_ok(15e6, 10), "resumes once the link can carry it")
  Gate.wait("hall", 1, 11)
  ok(not Gate.speculate_ok(2e6, 11.5), "and still waits for a painting the visitor wants")
  for _ = 1, Gate.SAMPLES do Gate.sample(1e6, 5.4) end
  ok(not Gate.speculate_ok(15e6, 100), "old samples age out")
  Gate.reset()
end)

test("gate: the typical rate is the middle sample, so one lucky transfer does not make a slow link fast", function()
  Gate.reset()
  eq(Gate.typical_rate(), nil)
  for _ = 1, 3 do Gate.sample(1e6, 5.4) end -- 1.5 Mbit/s
  Gate.sample(1e6, 0.01)                    -- a cache hit
  ok(Gate.rate() > 5e7, "the best sample is the cache hit")
  ok(math.abs(Gate.typical_rate() - 1e6 / 5.4) < 1, "the middle one is the link")
  Gate.reset()
end)
