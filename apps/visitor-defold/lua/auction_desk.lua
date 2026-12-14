-- Hammond's auction desk: the words and the small decisions, pure so test/auction_desk_test.lua runs under
-- LuaJIT. main/gui/auction.gui_script draws it and talks to GET/POST /api/auction, DELETE /api/auction/lots/<id>.
local M = {}

M.RESERVES = {
  { id = "none", label = "None", note = "Sells to the best bidder, whatever the price." },
  { id = "fair", label = "Fair", note = "A little under what Percy expects." },
  { id = "firm", label = "Firm", note = "About what Percy expects." },
  { id = "proud", label = "Proud", note = "Above it. It may not sell." },
}

M.ERRORS = {
  too_many_open = "You already have two paintings on show.",
  weekly_limit = "That's all the paintings you can offer this week.",
  resting = "That painting is resting. Try again another day.",
  hung = "Take it off your wall first, then bring it back.",
  not_listable = "Hammond can't offer that one.",
  not_signed = "Only signed paintings can be offered.",
  not_found = "That painting isn't here any more.",
  not_open = "That one is no longer on show.",
}

function M.error_text(code)
  return M.ERRORS[code] or "That didn't go through. Try again in a moment."
end

-- "about 80-100 stamps": a range, never a price.
function M.range(a)
  if type(a) ~= "table" or not tonumber(a.low) or not tonumber(a.high) then return "" end
  return ("about %d-%d stamps"):format(a.low, a.high)
end

local STATUS = { open = "On show", unsold = "No buyer this time", withdrawn = "Withdrawn" }

-- One line for a sale row, no buyer names and no clock.
function M.lot_line(lot)
  if lot.status == "sold" then
    return ("Sold for %d stamps"):format(tonumber(lot.price) or 0)
      .. ((tonumber(lot.payout) or 0) > 0 and (" · %d to you"):format(lot.payout) or "")
  end
  return STATUS[lot.status] or tostring(lot.status)
end

local FACTOR = { none = 0, fair = 0.85, firm = 1.0, proud = 1.15 } -- packages/core paint/resolve.ts RESERVE_FACTOR
local MOOD = { "Humble", "Sweet", "Nice", "Lovely", "Splendid" }

local function mid(a) return (a.low + a.high) / 2 end

-- shortcut: the server sends no quality, so stars come from the range's middle (30 stamps a star); send quality to be exact.
function M.stars(a)
  if type(a) ~= "table" or not tonumber(a.low) or not tonumber(a.high) then return 0, "" end
  local n = math.max(1, math.min(5, math.ceil(mid(a) / 30)))
  return n, MOOD[n]
end

-- The one line under the reserve pills. shortcut: the bar is the preset times the range's middle, the server uses its own A0.
function M.reserve_line(id, a)
  local r = M.RESERVES[1]
  for _, x in ipairs(M.RESERVES) do if x.id == id then r = x end end
  if r.id == "none" then return "None: it sells to the best offer, whatever the price." end
  if type(a) ~= "table" or not tonumber(a.low) or not tonumber(a.high) then return r.label .. ": " .. r.note end
  return ("%s: it sells only if offers reach about %d. If not, it comes home with no fee."):format(r.label, math.floor(FACTOR[r.id] * mid(a) + 0.5))
end

-- The preset name a stored reserve (stamps) is nearest to, given the lot's range.
function M.reserve_name(lot)
  local a, best, gap = lot.appraisal, "none", math.huge
  if type(a) ~= "table" or not tonumber(a.low) or not tonumber(a.high) then return "Fair" end
  for _, r in ipairs(M.RESERVES) do
    local d = math.abs((tonumber(lot.reserve) or 0) - FACTOR[r.id] * mid(a))
    if d < gap then best, gap = r.label, d end
  end
  return best
end

-- The decoded GET /api/auction, kept only if well-formed.
function M.state(decoded)
  if type(decoded) ~= "table" then return nil end
  local out = { lots = {}, paintings = {}, allowance = tonumber(decoded.allowanceLeft) or 0 }
  for _, l in ipairs(type(decoded.lots) == "table" and decoded.lots or {}) do
    if type(l) == "table" and type(l.id) == "string" then out.lots[#out.lots + 1] = l end
  end
  for _, p in ipairs(type(decoded.paintings) == "table" and decoded.paintings or {}) do
    if type(p) == "table" and type(p.id) == "string" then out.paintings[#out.paintings + 1] = p end
  end
  return out
end

function M.open_count(state)
  local n = 0
  for _, l in ipairs(state and state.lots or {}) do if l.status == "open" then n = n + 1 end end
  return n
end

return M
