local Build = require "main.room.build_site"
local Room = require "lua.room"

local function plan(zone, y, x)
  return Build.plan({ x = x or 8, y = y, w = 1.1, h = 0.82, placement = { zone = zone } }, 20, 4)
end

local function part(parts, image)
  for _, value in ipairs(parts) do
    if value.image == image then return value end
  end
end

test("furniture build: Juno walks in and the floor screen folds away at the reveal", function()
  local p = plan("floor", 0.12)
  local walk = Build.frame(p, p.walk / 2)
  eq(walk.phase, "arrive")
  eq(walk.worker.sheet, "walk")
  ok(walk.worker.x ~= p.site)
  local work = Build.frame(p, p.work_start + 1)
  eq(work.phase, "work")
  eq(work.worker.sheet, "idle")
  eq(work.revealed, false)
  near(work.progress, 0.25)
  ok(part(Build.parts(p, work), "build-screen-post"))
  local open = part(Build.parts(p, work), "build-screen-middle")
  local folding = part(Build.parts(p, Build.frame(p, p.reveal + p.clear / 2)), "build-screen-middle")
  ok(folding.w < open.w, "the cloth folds towards its stand")
  local reveal = Build.frame(p, p.reveal)
  eq(reveal.revealed, true)
  eq(reveal.done, false)
  ok(#Build.parts(p, reveal) > 0, "the screen still covers the item at the start of the fold")
  eq(#Build.parts(p, Build.frame(p, p.total)), 0)
  eq(Build.frame(p, p.total).done, true)
end)

test("furniture build: items stay translucent until work starts and become solid as it progresses", function()
  for _, still in ipairs({ false, true }) do
    for _, zone in ipairs({ "floor", "wall", "ceiling", "top" }) do
      local p = plan(zone, 2.1)
      near(Build.opacity(0), 0.25)
      near(Build.frame(p, p.walk / 2, still).opacity, 0.25)
      near(Build.frame(p, p.work_start, still).opacity, 0.25)
      local quarter = Build.frame(p, p.work_start + p.seconds / 4, still)
      local half = Build.frame(p, p.work_start + p.seconds / 2, still)
      local last = Build.frame(p, p.work_start + p.seconds * 0.9, still)
      ok(quarter.opacity > 0.25 and quarter.opacity < half.opacity and half.opacity < last.opacity and last.opacity < 1)
      near(Build.frame(p, p.reveal, still).opacity, 1)
      near(Build.frame(p, p.total, still).opacity, 1)
    end
  end
end)

test("furniture build: the same lift reaches wall, ceiling and high tabletop placements", function()
  local low = plan("top", 0.09)
  eq(low.lift, false)
  local wall = plan("wall", 1.6, 0.16)
  local shelf = plan("top", 2.25)
  local ceiling = plan("ceiling", 4.12, 19.8)
  ok(wall.site > wall.item_x and ceiling.site < ceiling.item_x, "the lift stays inside the room")
  for _, p in ipairs({ wall, shelf, ceiling }) do
    local floor = Build.frame(p, 0)
    local work = Build.frame(p, p.work_start + 0.4)
    eq(work.cart, true)
    ok(work.worker.floor_y > floor.worker.floor_y)
    ok(work.worker.floor_y + 0.68 <= Room.CEILING + 1e-9)
    ok(part(Build.parts(p, work), "build-lift-basket"))
    local wheel = part(Build.parts(p, Build.frame(p, p.walk / 2)), "build-lift-wheel")
    ok(wheel.angle ~= 0, "the wheel turns when the cart travels")
    local board = Build.frame(p, p.walk + 0.10)
    near(board.elevation, 0, nil, "the cart waits for Juno to board")
    ok(board.worker.floor_y > p.ground and board.worker.floor_y < work.worker.floor_y)
    local clear = Build.frame(p, p.reveal + p.clear)
    eq(clear.revealed, true)
    eq(clear.elevation, 0)
  end
  ok(ceiling.height > shelf.height and shelf.height > wall.height)
end)

test("furniture build: queue progress includes completed work and the active item's share", function()
  local batch = { seconds = 8, worked = 0 }
  local first = { seconds = 2, frame = { progress = 0.5 } }
  near(Build.batch_progress(batch, first), 0.125)
  batch.worked, first.revealed = 2, true
  near(Build.batch_progress(batch, first), 0.25)
  near(Build.batch_progress(batch), 0.25)
  local last = { seconds = 6, frame = { progress = 0.5 } }
  near(Build.batch_progress(batch, last), 0.625)
  batch.worked, last.revealed = 8, true
  near(Build.batch_progress(batch, last), 1)
end)

test("furniture build: reduced motion keeps the timer while Juno and the lift stay still", function()
  local p = plan("ceiling", 4.05)
  local start = Build.frame(p, 0, true)
  local work = Build.frame(p, p.work_start + 1, true)
  eq(start.worker.sheet, "idle")
  eq(start.worker.cel, 0)
  eq(start.worker.x, work.worker.x)
  eq(start.worker.floor_y, work.worker.floor_y)
  eq(work.revealed, false)
  eq(work.remaining, 3)
  local reveal = Build.frame(p, p.reveal, true)
  eq(reveal.revealed, true)
  eq(#Build.parts(p, reveal), 0)
end)
