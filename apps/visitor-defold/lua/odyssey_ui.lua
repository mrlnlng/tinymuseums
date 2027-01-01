-- The Odyssey Dash's small screen rules (main/odyssey/odyssey.gui_script), kept apart so they can be tested
-- without Defold. Rects are { x, y, w, h } in CSS px, y down.
local M = {}

-- The HUD is laid out on the 1366x768 landing mock (m CSS px per mock px). On a phone held sideways m is
-- under 0.5 and the timer's digits come out about 10 px tall, so the HUD keeps a floor: up to 0.62 of the
-- mock, as far as the window's width leaves the timer, the points and the rings room not to meet (they need
-- about 900 mock px across at that size).
M.HUD_FLOOR = 0.62
function M.hud_scale(m, w)
  return math.max(m, math.min(M.HUD_FLOOR, w / 900))
end

-- The character's rect while the boat goes from the beach into the sea: where `seat` sits on the hull of the
-- sea pose (`sea_hull`), carried onto the hull where it is drawn now (`hull`) and scaled with it. On a 16:9
-- window the beach boat and the sea boat are the same size; on any other shape (a tablet, a square desktop
-- window) they are not, and without the scale the character hops into the boat at the sea's size, too big and
-- off to the side.
function M.seat_on_hull(seat, sea_hull, hull)
  local k = hull[3] / sea_hull[3]
  return { hull[1] + (seat[1] - sea_hull[1]) * k, hull[2] + (seat[2] - sea_hull[2]) * k, seat[3] * k, seat[4] * k }
end

-- The game-over card waits this long before its button or a key starts a new run, so a tap or an arrow key
-- that was meant to steer the boat away from the last rock does not throw the result away unread.
-- The sea scene's fit: by height on a 16:9 or wider window. On a narrower one (4:3, a tablet, a square desktop
-- window) the height fit left the boat over half the width and little sea to see coming, so the scene is fit by
-- width as on a 16:9 window and sat on the bottom edge; the sky fills the window above it. This is also the
-- landing mock's fit (1366x768 is 16:9), so the boat keeps its beach size into the sea. Returns CSS px per design
-- px and the CSS px from the window's top to the scene's top.
M.SEA_MIN_ASPECT = 16 / 9
function M.sea_fit(w, h, canvas_h)
  local s = math.min(h, w / M.SEA_MIN_ASPECT) / canvas_h
  return s, h - canvas_h * s
end

-- An upright window plays in a handheld (the owner, Jan 1): the sea is its screen and two big buttons under it steer.
-- Rects are CSS px; u scales the shell. nil for a window that is not upright. safe: lua/screen.lua insets.
function M.handheld(w, h, safe)
  if w >= h * 0.8 then return nil end
  local above, below = safe and safe.top or 0, safe and safe.bottom or 0
  local u = math.min(w / 390, (h - above - below) / 664, 1.7)
  local pad, strip, controls = 12 * u, 32 * u, 230 * u
  local sw = w - 2 * pad
  local sh = math.min(h - above - below - pad - strip - controls, sw * 1.12)
  local base = above + pad + sh + strip
  local d, spare = 146 * u, h - below - base - controls
  local y = base + 20 * u + spare * 0.45
  return {
    u = u, screen = { x = pad, y = above + pad, w = sw, h = sh }, base = base,
    up = { x = w / 2 - 13 * u - d, y = y, w = d, h = d }, down = { x = w / 2 + 13 * u, y = y, w = d, h = d },
    pause = { x = w / 2 - 113 * u, y = h - below - 47 * u - spare * 0.15, w = 96 * u, h = 24 * u },
    leave = { x = w / 2 + 17 * u, y = h - below - 47 * u - spare * 0.15, w = 96 * u, h = 24 * u },
  }
end

-- The sea on the handheld's screen: about nine tenths of a sideways phone's size. `left` design px are cut off behind
-- the boat, so more of the sea ahead shows.
M.UPRIGHT = { view = 2218, left = 215 }
function M.upright_fit(w, h, canvas_h)
  local s = w / M.UPRIGHT.view
  return s, h - canvas_h * s, -M.UPRIGHT.left * s
end

-- The handheld shows less sea ahead than a sideways window, so each lane's next obstacle is signed at the screen's edge
-- while it is still past it, from where a sideways window would show it. Returns lane -> object.
function M.warnings(objects, distance, screen_x, edge, far)
  local out = {}
  for _, o in ipairs(objects) do
    local x = screen_x + o.x - distance
    if (o.kind == "big_obstacle" or o.kind == "minor_obstacle") and x > edge and x < far
      and (not out[o.lane] or o.x < out[o.lane].x) then out[o.lane] = o end
  end
  return out
end

M.CARD_LOCK_S = 0.9
function M.card_ready(shown_at, now)
  return shown_at == nil or now - shown_at >= M.CARD_LOCK_S
end

-- The round HUD button beside the timer: a pause button while a run is going, the way out otherwise (the beach,
-- the intro, the game-over card, and the pause card, which has its own buttons too).
function M.hud_button(phase, paused)
  if phase == "playing" and not paused then return "pause" end
  return "leave"
end

-- Two buttons side by side under a card, centred on cx: the main one (left) and "Back to museum" (right).
-- Sizes in mock px times m.
M.PAIR = { w = 270, h = 74, gap = 22 }
function M.button_pair(cx, cy, m)
  local w, h, gap = M.PAIR.w * m, M.PAIR.h * m, M.PAIR.gap * m
  local left = { x = cx - gap / 2 - w, y = cy - h / 2, w = w, h = h }
  local right = { x = cx + gap / 2, y = cy - h / 2, w = w, h = h }
  return left, right
end

-- The game-over card's row: try again, Share (not in the installed app), Back to museum, leaderboard.
M.ROW = { widths = { 250, 150, 270, 230 }, h = 74, gap = 18 }
function M.button_row(cx, cy, m, share)
  local widths = share and M.ROW.widths or { M.ROW.widths[1], M.ROW.widths[3], M.ROW.widths[4] }
  local gap, total = M.ROW.gap * m, -M.ROW.gap * m
  for _, w in ipairs(widths) do total = total + w * m + gap end
  local out, x = {}, cx - total / 2
  for i, w in ipairs(widths) do
    out[i] = { x = x, y = cy - M.ROW.h * m / 2, w = w * m, h = M.ROW.h * m }
    x = x + w * m + gap
  end
  return out
end

-- The stamp meter's words under the points (next: lua/odyssey.lua next_stamp).
function M.meter_label(next)
  return ("Stamps %d · next in %d"):format(next.stamps, next.to_next)
end

-- Pick the most valuable find of this voyage. In the same tier, prefer the one collected more often.
function M.best_find(caught, loot)
  local best, count, total = nil, 0, 0
  for _, item in ipairs(loot) do
    local n = caught[item.id] or 0
    total = total + n
    if n > 0 and (not best or item.points > best.points or (item.points == best.points and n > count)) then
      best, count = item, n
    end
  end
  return best, total
end

-- The card's stamp line after a run. When the points ended close to one more stamp it says how close, which is
-- true and tells the player what one more try is worth; it never claims a stamp the run did not earn.
function M.result_stamp_line(stamps, next, per)
  local near = next and next.to_next <= per / 4
  if stamps <= 0 then
    if near then return ("Just %d points short of your first stamp!"):format(next.to_next) end
    return ("Every %d points is a stamp."):format(per)
  end
  local line = ("+%d stamp%s for your points"):format(stamps, stamps == 1 and "" or "s")
  if near then line = line .. ("  ·  %d more for the next"):format(next.to_next) end
  return line
end

-- The pause card's second line: what leaving now pays, so the way out never feels like losing the run.
function M.pause_line(stamps, per)
  if stamps <= 0 then return ("Every %d points is a stamp."):format(per) end
  return ("Leaving now still pays %d stamp%s."):format(stamps, stamps == 1 and "" or "s")
end

-- What the first run of a visit says about steering, for a finger, for keys or for the handheld.
function M.steer_hint(touch, upright)
  if upright then return "Steer with the two buttons!" end
  return touch and "Swipe up or down to steer!" or "Steer with the up and down keys!"
end

return M
