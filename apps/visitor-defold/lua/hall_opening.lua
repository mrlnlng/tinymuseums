-- room.ts isReady/hallIsReady (apps/web/src/features/rooms/hall/opening.ts): when the hall's opening
-- curtain may lift. Times in seconds; no Defold calls.
local M = {}

M.COLD_DOOR_HOLD = 2.8 -- COLD_DOOR_HOLD_MS
M.MAX_WAIT = 5.0      -- OPENING_MAX_WAIT_MS

-- art: "pending" | "none" | "loading" | "ready".
function M.ready(o)
  if o.via_door and not o.warm and o.waited < M.COLD_DOOR_HOLD then return false end
  if o.waited > M.MAX_WAIT then return true end
  return o.fonts_ready and (o.art == "none" or o.art == "ready")
end

-- scene.ts viewArt: "pending" before the hall has its pieces; "ready" once any piece in view is drawn;
-- "loading" while one is still coming; "none" when the view holds no piece (or all failed).
-- items: { x, w, state = "ready" | "loading" | "failed" }.
function M.view_art(items, camera_x, view_width)
  if not items then return "pending" end
  local coming = false
  for _, it in ipairs(items) do
    if math.abs(it.x - camera_x) <= view_width / 2 + it.w / 2 then
      if it.state == "ready" then return "ready" end
      if it.state ~= "failed" then coming = true end
    end
  end
  return coming and "loading" or "none"
end

-- CSS cubic-bezier(x1, y1, x2, y2) at progress t (0..1), as browsers time a transition.
function M.bezier(x1, y1, x2, y2, t)
  if t <= 0 then return 0 elseif t >= 1 then return 1 end
  local function at(a, b, u) return 3 * a * u * (1 - u) ^ 2 + 3 * b * u * u * (1 - u) + u ^ 3 end
  local lo, hi, u = 0, 1, t
  for _ = 1, 30 do
    u = (lo + hi) / 2
    if at(x1, x2, u) < t then lo = u else hi = u end
  end
  return at(y1, y2, u)
end

-- Museum.tsx's curtain exit: --curtain-open over 1.15 s, cubic-bezier(0.65, 0, 0.35, 1).
M.OPEN_SECONDS = 1.15
function M.open_at(seconds) return M.bezier(0.65, 0, 0.35, 1, seconds / M.OPEN_SECONDS) end

-- .hall-skeleton-note: full until skeleton-wait starts at 0.45 s, then 0.35 -> 0.75 -> 0.35 every
-- 2.4 s (ease-in-out each half); all of it fades four times as fast as the curtain opens.
function M.note_alpha(shown_for, open)
  local fade = math.max(0, 1 - open * 4)
  if shown_for < 0.45 then return fade end
  local phase = ((shown_for - 0.45) % 2.4) / 1.2
  local e = M.bezier(0.42, 0, 0.58, 1, phase <= 1 and phase or 2 - phase)
  return fade * (0.35 + 0.4 * e)
end

return M
