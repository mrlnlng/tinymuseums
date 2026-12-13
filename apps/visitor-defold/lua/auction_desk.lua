-- Hammond's auction desk: the words and the small decisions, pure so test/auction_desk_test.lua runs under
-- LuaJIT. main/gui/auction.gui_script draws it and talks to GET/POST /api/auction, DELETE /api/auction/lots/<id>.
local M = {}

M.RESERVES = {
  { id = "none", label = "Any", note = "Sells to the best bidder, whatever the price." },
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
