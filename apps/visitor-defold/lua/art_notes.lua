-- Percy's notes about a member's paintings (GET /api/art): the words and which note to read first. Pure; the
-- letter sheet (main/gui/letter.gui_script) draws it and Percy's dialogue (lua/staff_dialogue.lua) offers it.
local M = {}

M.KICKER = "A NOTE FROM PERCY"
M.TITLE = "About your painting"
M.DELIVERY = "I have a note for you about your painting. It came in on the evening post."

local function stamps(n)
  n = math.floor(tonumber(n) or 0)
  return n .. (n == 1 and " stamp" or " stamps")
end

local function named(title)
  if type(title) == "string" and title ~= "" then return title end
  return "your painting"
end

-- note: { kind, body } from the API. Returns { title, paragraphs = {...} }, the signature is always Percy.
function M.view(note)
  local b = type(note) == "table" and type(note.body) == "table" and note.body or {}
  local kind = type(note) == "table" and note.kind or nil
  local p = {}
  if kind == "sold" then
    p[1] = "Dear friend, some people came to see " .. named(b.paintingTitle)
      .. " at the auction, and it found a new home for " .. stamps(b.price) .. "."
    if (tonumber(b.payout) or 0) > 0 then
      p[2] = "After the auctioneer's share, " .. stamps(b.payout) .. " are in your purse."
    else
      p[2] = "This week's sales allowance was used up, so no stamps came to your purse this time."
    end
  elseif kind == "unsold" then
    p[1] = "Dear friend, some people looked at " .. named(b.paintingTitle) .. " at the auction, but no one took it home this time."
    p[2] = "It is back with you. You can offer it again whenever you like."
  elseif kind == "appraised" then
    p[1] = "Dear friend, " .. named(b.paintingTitle) .. " has been looked over and is ready to show."
  elseif kind == "allowance" then
    p[1] = "Dear friend, this week's auction allowance is used up. It starts fresh in a few days."
  else
    p[1] = "Dear friend, there is news about your painting."
  end
  local v = { title = M.TITLE, paragraphs = p, button = "Thanks, Percy" }
  local named_title = type(b.paintingTitle) == "string" and b.paintingTitle ~= ""
  if kind == "sold" then
    if named_title then v.title = b.paintingTitle .. " found a home" end
    v.button = "Lovely, thank you"
    local price, payout = math.floor(tonumber(b.price) or 0), math.floor(tonumber(b.payout) or 0)
    -- The breakdown card: kind "pill" = the price in a cream pill, "plain" = a quiet line, "total" = the green pill.
    v.card = { { kind = "pill", label = "Found a new home for", value = tostring(price) } }
    if payout > 0 and price > 0 then
      v.card[2] = { kind = "plain", label = ("The auction house's share (%d%%)"):format(math.floor((price - payout) * 100 / price + 0.5)),
        value = "-" .. (price - payout) }
      v.card[3] = { kind = "total", label = "Now in your purse", value = "+" .. payout }
    end
  elseif kind == "unsold" then
    if named_title then v.title = b.paintingTitle .. " is home again" end
    v.card = { { kind = "free", label = "Nothing to pay", value = "No fee" } }
  end
  return v
end

-- The notes as the API sent them (newest first): only well-formed rows, oldest first so they read in order.
function M.queue(decoded)
  local out = {}
  local list = type(decoded) == "table" and type(decoded.notes) == "table" and decoded.notes or {}
  for i = #list, 1, -1 do
    local n = list[i]
    if type(n) == "table" and type(n.id) == "string" and type(n.kind) == "string" then out[#out + 1] = n end
  end
  return out
end

function M.without(notes, id)
  local out = {}
  for _, n in ipairs(notes or {}) do if n.id ~= id then out[#out + 1] = n end end
  return out
end

function M.find(notes, id)
  for _, n in ipairs(notes or {}) do if n.id == id then return n end end
end

return M
