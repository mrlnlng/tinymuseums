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

-- The wide computer composition's picture (tools/export-firstvisit.mjs runs at 1600x900, the stage is
-- 1557x876). globals.css's container query (max-aspect-ratio 1/1) otherwise chooses the tall mock.
M.WIDE = { w = 1557, h = 876 }

-- The short phone picture (scene-short.png, 750x1334: the mock at 375x667) is this much taller than
-- wide. Below SHORT_UP_TO, the shape halfway (geometric mean) between it and the tall 390x844 one, a
-- portrait screen takes the short picture, and above it the tall one.
M.SHORT_ASPECT = 1334 / 750
M.SHORT_UP_TO = math.sqrt(M.SHORT_ASPECT * M.H / M.W)
-- How much of the short picture a squat portrait screen must keep (its welcome sign down to the floor:
-- 924 of its 1334 px), and the most of its bottom that may be cropped (40 px: the floor and the otter stay).
M.SHORT_KEEP = 924 / 1334
M.SHORT_CROP_BOTTOM = 40 / 1334

-- The phone mock at u = 3.9 with the tall layout's --slack (149.8 px, --lift 59.92) baked into the
-- 390x844 capture. These are the same rects in mock units, for a short phone (--slack = 0).
local U0, LIFT0 = 3.9, 0.4 * (844 - 178 * 3.9)
M.PHONE = {
  start = { x = 111.2 / U0, y = (415.6 - LIFT0) / U0, w = 167.7 / U0, h = 44.8 / U0 },
  create = { x = 111.2 / U0, y = (471.3 - LIFT0) / U0, w = 167.7 / U0, h = 44.8 / U0 },
  login = { x = 177.5 / U0, y = (529 - LIFT0) / U0, w = 35 / U0, h = 16.7 / U0 },
}

-- The live boxes in CSS px, y down, for a screen w x h: the web's layouts.
-- Short phone (--slack = 0, e.g. 375x667): the mock's own u layout, filling the width (S5).
-- Tall: the phone mock, 100 units wide and at least 178 tall, --u = min(1cqw, 0.5618cqh), the spare
-- height (--slack) 40 % above the body and 60 % below it; the exported 390x844 scene is that mock at
-- u = 3.9.
-- Only those two pictures are baked, so a phone between them (Safari with its bars, about 390x700)
-- takes whichever is closer in shape and covers the screen with it, centred, cropping a little off
-- two edges (at most about 9 %) instead of leaving bars of the page colour beside the art.
-- Wide: --u = min(1cqw, 1.7778cqh), the body 17.4u above centre, the buttons 17.2u x 4.64u.
function M.boxes(w, h)
  if w > h then
    local u = math.min(w / 100, h / 56.25)
    local cx = w / 2 - 1.75 * u
    local top = h / 2 - 17.4 * u
    local start = { x = cx - 8.6 * u, y = top + 17.673 * u, w = 17.2 * u, h = 4.64 * u }
    local create = { x = start.x, y = start.y + 5.77 * u, w = start.w, h = start.h }
    local login = { x = cx - 1.662 * u, y = create.y + 5.49 * u, w = 3.324 * u, h = 1.69 * u }
    local walker = { x = 0, y = h - 1.96 * u - 17.95 * u, w = 16 * u, h = 17.95 * u }
    local button_px, login_px = 1.38 * u, 1.3 * u
    -- A sideways phone's composition is only 390 px tall, which leaves the web's buttons 32 px and
    -- "Log in" 12 px: grow the pill art about its centre and re-stack, and give Log in a 44 px tap box.
    if h < 520 then
      local f = 1.38
      local scx, scy = start.x + start.w / 2, start.y + start.h / 2
      start.w, start.h = start.w * f, start.h * f
      start.x, start.y = scx - start.w / 2, scy - start.h / 2
      local ccx = create.x + create.w / 2
      create.w, create.h = create.w * f, create.h * f
      local ccy = scy + start.h / 2 + 7 + create.h / 2
      create.x, create.y = ccx - create.w / 2, ccy - create.h / 2
      login.w, login.h = math.max(44, login.w * f), 44
      login.x = ccx - login.w / 2
      login.y = create.y + create.h + 6
      button_px, login_px = 13.2, 13.5
    end
    return { wide = true, u = u, start = start, create = create, login = login, walker = walker,
      button_px = button_px, login_px = login_px }
  end
  local u = math.min(w / 100, h * 0.005618)
  local slack = math.max(0, h - 178 * u)
  if slack < 1 or h / w < M.SHORT_UP_TO then
    -- Short phone: the web's mock fills the width; the scene is exported at 375x667 (u = 3.747).
    -- A little taller than that, the same picture covers the screen: as tall as the screen and a
    -- little wider, centred, so the mock's u follows the height.
    -- Squatter than the picture (a tablet held upright, a computer window about 4:5), the picture is
    -- as wide as the screen and taller, so a little of its top and bottom are cropped: the chandelier's
    -- top first, then up to SHORT_CROP_BOTTOM of the floor. Squatter than SHORT_KEEP allows, it stays
    -- as tall as the screen with the page colour beside it, never stretched.
    local ox, oy, sw = 0, 0, w
    if slack >= 1 then
      u = h / M.SHORT_ASPECT / 100; sw = 100 * u; ox = (w - sw) / 2
    else
      sw = math.min(w, h / (M.SHORT_ASPECT * M.SHORT_KEEP))
      u = sw / 100
      ox = (w - sw) / 2
      local crop = math.max(0, M.SHORT_ASPECT * sw - h)
      oy = -(crop - math.min(crop, M.SHORT_CROP_BOTTOM * M.SHORT_ASPECT * sw))
    end
    local sh = M.SHORT_ASPECT * sw
    local function b(r) return { x = ox + r.x * u, y = oy + r.y * u, w = r.w * u, h = r.h * u } end
    local walker = { x = math.max(0, ox) - 3 * u, y = oy + sh - 41.82 * u, w = 44.41 * u, h = 49.82 * u }
    return { wide = false, short = true, u = u, start = b(M.PHONE.start), create = b(M.PHONE.create),
      login = b(M.PHONE.login), walker = walker, scene = { x = ox, y = oy, w = sw, h = sh },
      button_px = 3.42 * u, login_px = 3.3 * u }
  end
  -- The tall picture covers the screen, centred; the live boxes move and scale with it. The otter
  -- keeps its place at the screen's left edge and stands on the picture's floor.
  local k, ox, oy = M.cover(w, h)
  local function t(b) return { x = ox + b.x * k, y = oy + b.y * k, w = b.w * k, h = b.h * k } end
  local walker = t(M.WALKER)
  walker.x = M.WALKER.x * k
  return { wide = false, short = false, u = k, k = k, ox = ox, oy = oy, start = t(M.START),
    create = t(M.CREATE), login = t(M.LOGIN), walker = walker,
    scene = { x = ox, y = oy, w = M.W * k, h = M.H * k }, button_px = 13.338 * k, login_px = 12.87 * k }
end

-- The wide scene's cover box in CSS px (the stage and the capture are both 16:9 at 1920x1080).
function M.wide_scene(w, h)
  local s = math.max(w / M.WIDE.w, h / M.WIDE.h)
  return { x = (w - M.WIDE.w * s) / 2, y = (h - M.WIDE.h * s) / 2, w = M.WIDE.w * s, h = M.WIDE.h * s }
end

function M.inside(b, x, y) return x >= b.x and x <= b.x + b.w and y >= b.y and y <= b.y + b.h end

-- Where a press counts for a box: the box itself, grown about its centre to at least 44 x 44 CSS px, a
-- finger's size. "Log in" is drawn about 35 x 17 px on a phone; the words stay that size.
M.MIN_TAP = 44
function M.tap_box(b)
  local w, h = math.max(b.w, M.MIN_TAP), math.max(b.h, M.MIN_TAP)
  return { x = b.x + b.w / 2 - w / 2, y = b.y + b.h / 2 - h / 2, w = w, h = h }
end

-- cat.ts CAT: rest, then walk off to the right at 0.58 of its width a second, then peek now and then.
M.CAT = { rest = 1.3, pace = 0.58, first_peek = { 5, 9 }, between = { 6, 15 }, peek = 1.5, depth = 0.52 }

-- box/screen_w and screen_h default to the 390x844 phone mock; a wide computer passes its own walker
-- box and stage size, where the otter is 16u wide instead of 44.4u.
function M.walk_seconds(box, screen_w)
  box, screen_w = box or M.WALKER, screen_w or M.W
  return (screen_w - box.x) / (box.w * M.CAT.pace)
end

-- The walker's left edge `t` seconds into its walk, and its frame of the 8-frame sheet (steps(8), 0.8 s).
function M.walk_at(t, box, screen_w)
  box, screen_w = box or M.WALKER, screen_w or M.W
  local travel = screen_w - box.x
  return box.x + travel * math.min(1, t / M.walk_seconds(box, screen_w)), math.floor((t % 0.8) / 0.1) + 1
end

-- One peek: from the bottom or a side, with `rand` a function giving 0..1 as Math.random does.
-- x, y are the walker box's top-left (translate) and turn its rotation in degrees (CSS, clockwise).
function M.peek_plan(rand, box, sw, sh)
  box = box or M.WALKER
  local w, h = box.w, box.h
  sw, sh = sw or M.W, sh or M.H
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

-- Start Visit: the web's .landing-body fades out over 0.45 s while the museum's route loads, and the
-- hall's curtain replaces it there (measured at about 400 ms; H2-33). The landing dims to black over
-- the same time, then rooms.script swaps under the already-shown curtain.
M.LEAVE_SECONDS = 0.45

return M
