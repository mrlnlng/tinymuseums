-- What a tap on a hall item does (rooms/hall/room.ts tap() and the cafe room's tap()): the sound, the
-- stamps it earns (features/economy store.ts earn), what it opens and the feature it counts in the visit
-- report (shared/lib/visit.ts track). No Defold calls.
local M = {}

-- Returns { sound?, earn = { source, feature?, piece_id? }?, open? = "viewer" | "guestboard" | "coin" | "url" | "leave",
-- url?, track? }.
function M.react(item)
  if not item then return {} end
  if item.coin then return { sound = "coin", earn = { source = "coin" }, open = "coin", track = "coin" } end
  if item.piece_id then return { sound = "painting-open", earn = { source = "art", piece_id = item.piece_id }, open = "viewer", track = "painting" } end
  if item.standalone_art then return { sound = "painting-open", open = "viewer" } end
  if item.voice then return { sound = item.voice, earn = { source = "secret", feature = "statue" }, track = "statue" } end
  if item.name == "cafe-cat" then return { sound = "cafe-hello", earn = { source = "secret", feature = "cafe_cat" }, track = "cafe_cat" } end
  if item.name == "matcha" then return { sound = "click", earn = { source = "secret", feature = "matcha" }, track = "matcha" } end
  if item.name == "help-cat-1" then return { sound = "open", earn = { source = "secret", feature = "help" }, track = "help" } end
  if item.name == "guest-board" then return { sound = "open", open = "guestboard", track = "guest_board" } end
  if item.url then return { open = "url", url = item.url, track = item.track } end -- the gift shop's link, the cafe poster (a new tab on the web)
  -- The entrance's own door (no room behind it) leaves the museum (room.ts onLeave).
  if item.name == "door" and not item.to then return { sound = "click", open = "leave", track = "leave" } end
  return {}
end

return M
