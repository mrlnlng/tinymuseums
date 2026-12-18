-- Asks between two visitors (presence ask / answer, kind "visit" for now): the one we sent and are
-- waiting on, and the ones others sent us, each shown as a notice in turn. Also where the player card
-- and the notice card sit. Times are seconds on the caller's clock. No Defold calls.
local M = {}

M.NOTICE_SECONDS = 20 -- an unanswered notice closes itself, and counts as Not now
M.WAIT_SECONDS = 25   -- the room forgets an ask after 22 s; past this our card stops waiting
M.CARD_W, M.CARD_H = 335, 197     -- the player card (mock 4) in CSS px at full size
M.NOTICE_W, M.NOTICE_H = 454, 186 -- the notice card (mock 6)
M.POINTER_H = 12
M.MARGIN = 8

function M.new() return { wait = nil, notices = {} } end

-- Our own ask (kind "visit" or "rps"). One at a time: false while another is still waiting.
function M.ask(a, pid, now, kind)
  if a.wait and now - a.wait.at < M.WAIT_SECONDS then return false end
  a.wait = { pid = pid, at = now, kind = kind or "visit" }
  return true
end

function M.waiting_on(a, pid, now)
  return a.wait ~= nil and a.wait.pid == pid and now - a.wait.at < M.WAIT_SECONDS
end

-- What we are waiting on them for ("visit" | "rps"), or nil.
function M.waiting_for(a, pid, now)
  return M.waiting_on(a, pid, now) and a.wait.kind or nil
end

-- Their answer, or they left: our card can ask again.
function M.settle(a, pid)
  if a.wait and a.wait.pid == pid then a.wait = nil; return true end
  return false
end

-- Someone asks us. One notice per asker: a repeat while theirs is up is ignored.
function M.incoming(a, pid, kind, now)
  for _, n in ipairs(a.notices) do if n.pid == pid then return false end end
  a.notices[#a.notices + 1] = { pid = pid, kind = kind, at = now }
  return true
end

-- The notice on show (the oldest), or nil.
function M.current(a) return a.notices[1] end

-- Answered, or its asker left: the notice goes. Returns it.
function M.drop(a, pid)
  for i, n in ipairs(a.notices) do
    if n.pid == pid then table.remove(a.notices, i); return n end
  end
end

-- Notices left unanswered too long, removed and returned (each to be answered Not now).
function M.expired(a, now)
  local out, keep = {}, {}
  for _, n in ipairs(a.notices) do
    if now - n.at >= M.NOTICE_SECONDS then out[#out + 1] = n else keep[#keep + 1] = n end
  end
  a.notices = keep
  return out
end

-- A visitor left the room: forget both directions.
function M.left(a, pid)
  local waited = M.settle(a, pid)
  return M.drop(a, pid), waited
end

local function clamp(v, lo, hi) return math.max(lo, math.min(hi, v)) end

-- How big the cards draw on a W x H CSS window: full size on a computer, smaller on a phone, so the
-- player card and its player both fit on a sideways phone.
function M.scale(W, H)
  return clamp(math.min((W - 2 * M.MARGIN) / M.CARD_W, H / 470, W / 420), 0.6, 1)
end

-- The player card's top-left (CSS px) over a visitor whose name tag top is at (x, tag_top), its pointer's
-- x inside the card, and whether it fits above them; or, with no visitor, centred near the top.
-- avoid: the open chat panel's { left, bottom } (CSS px), which draws over the scene: a card that
-- would reach under it moves left of it.
function M.card_place(W, H, k, x, tag_top, top_min, avoid)
  local w, h = M.CARD_W * k, M.CARD_H * k
  top_min = top_min or M.MARGIN
  if not x then return { x = (W - w) / 2, y = top_min, w = w, h = h } end
  local cx = clamp(x - w / 2, M.MARGIN, W - M.MARGIN - w)
  local y = math.max(top_min, tag_top - (M.POINTER_H + 4) * k - h)
  if avoid and y < avoid.bottom and cx + w > avoid.left then cx = math.max(M.MARGIN, avoid.left - M.MARGIN - w) end
  local pointer = clamp(x - cx, 28 * k, w - 28 * k)
  return { x = cx, y = y, w = w, h = h, pointer = pointer }
end

-- The notice card: top centre, under the top-right pill on a narrow window.
function M.notice_place(W, H, k, top)
  local w = math.min(M.NOTICE_W * k, W - 2 * M.MARGIN)
  return { x = (W - w) / 2, y = top, w = w, h = M.NOTICE_H * k }
end

return M
