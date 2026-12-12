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
M.CARD_LOCK_S = 0.9
function M.card_ready(shown_at, now)
  return shown_at == nil or now - shown_at >= M.CARD_LOCK_S
end

-- What the first run of a visit says about steering, for a finger or for keys.
function M.steer_hint(touch)
  return touch and "Swipe up or down to steer!" or "Steer with the up and down keys!"
end

return M
