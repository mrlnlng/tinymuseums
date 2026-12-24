-- The visit report (shared/lib/visit.ts): how long the visit has been on screen, how many presses and
-- keys, the paintings and landmarks reached, and which features were used, sent to POST /api/visit
-- 3 s in, then every minute while on screen, and when the page is hidden. One report per run; modules
-- are shared across collections, so any room may track(). The sending is the host's (main/gui/economy).
-- No Defold calls.
local M = {}

M.FIRST_REPORT = 3
M.HEARTBEAT = 60
-- packages/core/src/visit-features.ts
M.FEATURES = {}
for _, f in ipairs({ "start_visit", "painting", "walkthrough_step", "shop_link", "help", "coin", "statue", "helm", "matcha",
  "cafe_cat", "cafe_poster", "beanbag", "guest_board", "guest_note_read", "guest_note_posted", "sketch_open", "sketch_start",
  "sketch_surprise", "sketch_finish", "sketch_share", "gift_shop", "music_toggle", "volume", "leave", "bug_report", "stairs",
  "atelier", "costume_on", "costume_off", "character", "coins_earned", "daily_cap_reached", "coins_invite_shown", "item_kept",
  "map", "map_trip", "backpack", "album", "photo", "npc_talk", "letter", "chat_message",
  "rps_invite", "own_room", "other_room", "market", "market_buy", "pond", "cast", "odyssey_start",
  "odyssey_finish", "art_store", "easel", "wall_painting", "auction_desk", "atelier_bag" }) do
  M.FEATURES[f] = true
end
M.LANDMARKS = { "entrance", "cafe", "guest_board", "gift_shop" }

local state

-- random: () -> [0, 1). A version 4 UUID, as crypto.randomUUID makes.
function M.uuid(random)
  local hex = "0123456789abcdef"
  local out = {}
  for i = 1, 36 do
    local c
    if i == 9 or i == 14 or i == 19 or i == 24 then c = "-"
    elseif i == 15 then c = "4"
    elseif i == 20 then local v = 8 + math.floor(random() * 4); c = hex:sub(v + 1, v + 1)
    else local v = math.floor(random() * 16); c = hex:sub(v + 1, v + 1) end
    out[i] = c
  end
  return table.concat(out)
end

function M.start(id, page, device, now)
  if state then return state end
  state = { id = id, page = page, device = device, visible_ms = 0, visible_since = now, interactions = 0, paintings = 0,
    furthest = "entrance", features = {}, dirty = true, started = now, first_sent = false, beat_at = now }
  return state
end

function M.state() return state end
function M.stop() state = nil end

function M.track(feature)
  if not state or not M.FEATURES[feature] then return end
  state.features[feature] = (state.features[feature] or 0) + 1
  state.dirty = true
end

function M.interaction(n)
  if not state then return end
  state.interactions = state.interactions + (n or 1)
  state.dirty = true
end

function M.reach_painting(count)
  if not state or count <= state.paintings then return end
  state.paintings = count
  state.dirty = true
end

local function rank(l)
  for i, name in ipairs(M.LANDMARKS) do if name == l then return i end end
  return 0
end

function M.reach_landmark(landmark)
  if not state or rank(landmark) <= rank(state.furthest) then return end
  state.furthest = landmark
  state.dirty = true
end

function M.visible(on, now)
  if not state then return end
  if on then
    state.visible_since = state.visible_since or now
  elseif state.visible_since then
    state.visible_ms = state.visible_ms + (now - state.visible_since) * 1000
    state.visible_since = nil
    state.dirty = true
  end
end

-- The report as a table (the host encodes it).
function M.body(now)
  local s = state
  local features = {}
  for k, v in pairs(s.features) do features[k] = v end
  local ms = s.visible_ms + (s.visible_since and (now - s.visible_since) * 1000 or 0)
  return { id = s.id, page = s.page, device = s.device, durationMs = math.floor(ms + 0.5), interactions = s.interactions,
    paintings = s.paintings, furthest = s.furthest, features = features }
end

-- Whether to send now: the first report 3 s in, then a heartbeat each minute while on screen.
function M.due(now)
  local s = state
  if not s then return false end
  if not s.first_sent then return now - s.started >= M.FIRST_REPORT and s.dirty end
  if s.visible_since and now - s.beat_at >= M.HEARTBEAT then s.beat_at = now; s.dirty = true; return true end
  return false
end

-- After a send was handed over (sendBeacon said yes, or the request went out).
function M.sent()
  if not state then return end
  state.first_sent = true
  state.dirty = false
end

return M
