-- The landing page (apps/web/src/app/page.tsx) at 390x844: the live boxes over the exported picture of
-- its stage (tools/export-firstvisit.mjs), from the web's getBoundingClientRect once its entrance has
-- played, and features/landing/cat.ts's otter walk and peeks. CSS px, y down; no Defold calls.
local Opening = require "lua.hall_opening"

local M = {}

M.W, M.H = 390, 844
M.START = { x = 111.2, y = 415.6, w = 167.7, h = 44.8 }
M.CREATE = { x = 111.2, y = 471.3, w = 167.7, h = 44.8 }
M.LOGIN = { x = 177.5, y = 529, w = 35, h = 16.7 }
M.WALKER = { x = -11.7, y = 680.9, w = 173.2, h = 194.3 } -- .landing-walker: 44.4u wide, 8u below the floor

-- The picture covers the screen, centred (object-fit: cover): its scale and where its corner lands.
function M.cover(w, h)
  local s = math.max(w / M.W, h / M.H)
  return s, (w - M.W * s) / 2, (h - M.H * s) / 2
end

function M.inside(b, x, y) return x >= b.x and x <= b.x + b.w and y >= b.y and y <= b.y + b.h end

-- cat.ts CAT: rest, then walk off to the right at 0.58 of its width a second, then peek now and then.
M.CAT = { rest = 1.3, pace = 0.58, first_peek = { 5, 9 }, between = { 6, 15 }, peek = 1.5, depth = 0.52 }

function M.walk_seconds()
  return (M.W - M.WALKER.x) / (M.WALKER.w * M.CAT.pace)
end

-- The walker's left edge `t` seconds into its walk, and its frame of the 8-frame sheet (steps(8), 0.8 s).
function M.walk_at(t)
  local travel = M.W - M.WALKER.x
  return M.WALKER.x + travel * math.min(1, t / M.walk_seconds()), math.floor((t % 0.8) / 0.1) + 1
end

-- One peek: from the bottom or a side, with `rand` a function giving 0..1 as Math.random does.
-- x, y are the walker box's top-left (translate) and turn its rotation in degrees (CSS, clockwise).
function M.peek_plan(rand)
  local w, h, sw, sh = M.WALKER.w, M.WALKER.h, M.W, M.H
  local edge = ({ "bottom", "left", "right" })[math.floor(rand() * 3) + 1]
  local reach = h * M.CAT.depth
  if edge == "bottom" then
    local x = rand() * (sw - w)
    return { edge = edge, turn = 0, hidden = { x = x, y = sh }, shown = { x = x, y = sh - reach } }
  end
  local y = sh * (0.3 + rand() * 0.5) - h / 2
  local out = edge == "left" and -(w + h) / 2 or sw - (w - h) / 2
  local into = edge == "left" and reach or -reach
  return { edge = edge, turn = edge == "left" and 90 or -90, hidden = { x = out, y = y }, shown = { x = out + into, y = y } }
end

-- The peek `t` seconds in: out by 22% (cubic-bezier(0.2, 0.9, 0.3, 1)), held to 78%, back
-- (cubic-bezier(0.6, 0, 0.8, 0.4)).
function M.peek_at(plan, t)
  local p = t / M.CAT.peek
  local k
  if p < 0.22 then k = Opening.bezier(0.2, 0.9, 0.3, 1, p / 0.22)
  elseif p < 0.78 then k = 1
  else k = 1 - Opening.bezier(0.6, 0, 0.8, 0.4, math.min(1, (p - 0.78) / 0.22)) end
  local a, b = plan.hidden, plan.shown
  return a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k
end

-- choosePeeker: the otter (1) or the bunny (2), never the same one twice running.
function M.next_peeker(last, rand)
  local pick = math.floor(rand() * 2) + 1
  if pick == last then pick = pick % 2 + 1 end
  return pick
end

-- The entrance: the room's lights come up (1.4 s ease-out from #17030c), the buttons pop in (0.7 s
-- ease-out from 18% lower, at 1.2 s and 1.35 s) and Log in rises (0.6 s from 25% lower, at 1.5 s).
local function ease_out(t) return Opening.bezier(0, 0, 0.58, 1, t) end
function M.dark_at(t) return 1 - ease_out(math.min(1, t / 1.4)) end
function M.rise_at(t, at, seconds, drop)
  local k = ease_out(math.max(0, math.min(1, (t - at) / seconds)))
  return k, drop * (1 - k)
end

return M
