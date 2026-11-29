-- What a tap on a hall item does (rooms/hall/room.ts tap() and the cafe room's tap()): the sound, the
-- stamps it earns (features/economy store.ts earn) and what it opens. No Defold calls.
local M = {}

-- Sounds of items that earn nothing (the door's click).
local SOUND = { door = "click" }

-- Returns { sound?, earn = { source, feature?, piece_id? }?, open? = "viewer" | "guestboard" | "coin" | "url", url? }.
function M.react(item)
  if not item then return {} end
  if item.coin then return { sound = "coin", earn = { source = "coin" }, open = "coin" } end
  if item.piece_id then return { sound = "painting-open", earn = { source = "art", piece_id = item.piece_id }, open = "viewer" } end
  if item.voice then return { sound = item.voice, earn = { source = "secret", feature = "statue" } } end
  if item.name == "cafe-cat" then return { sound = "cafe-hello", earn = { source = "secret", feature = "cafe_cat" } } end
  if item.name == "matcha" then return { sound = "click", earn = { source = "secret", feature = "matcha" } } end
  if item.name == "help-cat-1" then return { sound = "open", earn = { source = "secret", feature = "help" } } end
  if item.name == "guest-board" then return { sound = "open", open = "guestboard" } end
  if item.url then return { open = "url", url = item.url } end -- the gift shop's link (a new tab on the web)
  return { sound = SOUND[item.name] }
end

return M
