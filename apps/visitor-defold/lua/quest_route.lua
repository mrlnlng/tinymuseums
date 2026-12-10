-- Where a letter's quest happens, for the staff's "Help with a task" / "Let's go!" routes
-- (docs/staff-storyline.md). A quest kind maps to one of Session.enter's rooms; a kind with no room
-- has no clean way to send the visitor there, so the caller says the quest's label instead.
-- No Defold calls.
local Letters = require "lua.letters"

local M = {}

-- Quest kinds that a room answers. The personal-room quests are already where the visitor stands.
M.ROOM = {
  ["room-clean"] = "personal",
  ["place-decoration"] = "personal",
  ["calendar-claim"] = "personal",
  ["view-artwork"] = "hall",
  ["finish-minigame"] = "hall",
  ["color-recall"] = "hall",
  ["seasonal-item"] = "hall",
  ["seasonal-items"] = "hall",
  ["change-outfit"] = "atelier",
  ["fish-caught"] = "pond",
}
-- account-created has no room: the account card is the way on, so M.room returns nil and the talk box
-- says the letter's label instead.

function M.room(kind)
  return M.ROOM[kind]
end

-- The words the talk box uses when it cannot route: the shared quest label, then the letter's title.
function M.label(letter)
  if type(letter) ~= "table" then return nil end
  local condition = letter.condition or {}
  return Letters.QUEST_LABEL[condition.kind] or letter.title
end

-- The room to send the visitor to, or nil when there is no clean way.
function M.route(letter)
  if type(letter) ~= "table" then return nil end
  local condition = letter.condition or {}
  return M.room(condition.kind), M.label(letter)
end

return M
