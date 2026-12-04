-- The Hang board's pure model and layout (lua/studio_hang.lua): the board read, room selection,
-- the slot/frame drop targets (the web HangBoard.tsx `dropped` rules), the one request per
-- action, and the boxes at 1366x768 and 390x844.
package.path = "./?.lua;" .. package.path
local H = require "lua.studio_hang"
local Studio = require "lua.studio"

local function measure(_font, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local function body(room)
  local b = {
    states = {
      {
        id = "hall", label = "The hall", kind = "row",
        row = { "w1", "w2" }, liveRow = { "w1" }, spots = {}, unpublished = true,
      },
      {
        id = "atelier", label = "The fashion area", kind = "spots",
        row = {}, liveRow = {}, unpublished = false,
        spots = {
          { id = "bruce.left", label = "Bruce's Chronicles · left frame", pieceId = nil, livePieceId = nil },
          { id = "bruce.right", label = "Bruce's Chronicles · right frame", pieceId = "w3", livePieceId = "w3" },
        },
      },
    },
    state = {
      id = "hall", label = "The hall", kind = "row",
      row = { "w1", "w2" }, liveRow = { "w1" }, spots = {}, unpublished = true,
    },
    works = {
      w1 = { id = "w1", title = "One", imageUrl = "/sa-hang-1.png", aspect = 0.75, elsewhere = nil },
      w2 = { id = "w2", title = "Two", imageUrl = "/sa-hang-2.png", aspect = 1.2, elsewhere = nil },
      w3 = { id = "w3", title = "Three", imageUrl = "/sa-hang-3.png", aspect = 0.8, elsewhere = nil },
      w4 = { id = "w4", title = "Four", imageUrl = "/sa-hang-4.png", aspect = 0.6, elsewhere = "The hall" },
    },
    tray = {
      { id = "w4", title = "Four", imageUrl = "/sa-hang-4.png", aspect = 0.6, elsewhere = "The hall" },
    },
  }
  if room == "atelier" then
    b.state = b.states[2]
    b.state.spots[1].pieceId = nil
  end
  return b
end

local function find_hit(L, id, key, value)
  local hits = L.hits or (type(L.content) == "table" and L.content.hits) or {}
  for _, h in ipairs(hits) do
    if h.id == id and (key == nil or h[key] == value) then return h end
  end
  return nil
end

local function texts(L)
  local list = {}
  local ops = L.ops or (type(L.content) == "table" and L.content.ops) or {}
  for _, op in ipairs(ops) do if op.k == "text" then list[#list + 1] = op.s end end
  return table.concat(list, "\n")
end

test("hang: the board read normalises rooms, spots and works, and keeps the requested room", function()
  local board = H.from(body())
  ok(board ~= nil)
  eq(#board.states, 2)
  eq(board.state.id, "hall")
  eq(board.states[1], board.state)
  eq(board.states[2].spots[1].pieceId, nil)
  eq(board.states[2].spots[2].pieceId, "w3")
  eq(board.works.w1.title, "One")
  eq(#board.tray, 1)
  eq(H.from({ state = nil }), nil)
  -- JSON null / absent fields fall back to the honest default.
  local bare = H.from({ state = { id = "hall", label = "The hall", kind = "row" }, states = { { id = "hall", label = "The hall" } }, works = {}, tray = {} })
  eq(bare.state.label, "The hall")
  eq(#bare.state.row, 0)
end)

test("hang: live tags, the plaque name and the storage hint follow the web", function()
  local board = H.from(body())
  eq(H.tag(board, "w1"), "live")
  eq(H.tag(board, "w2"), "not live yet")
  eq(H.tag(board, "w3"), nil, "w3 lives in the other room")
  eq(H.tag(H.from(body("atelier")), "w3"), "live")
  eq(H.plaque("Bruce's Chronicles · left frame"), "Bruce's Chronicles")
  eq(H.plaque("No separator"), "No separator")
  eq(H.storage_hint(board), "Drag one onto the wall, or click it and hang it.")
  board = H.from({ states = { { id = "atelier", label = "The fashion area", kind = "spots", spots = { { id = "bruce.left", label = "Left" } } } }, state = { id = "atelier" }, works = {}, tray = {} })
  eq(H.storage_hint(board), "Drag one onto a frame, or click it and choose a frame.")
  board.state.spots[1].pieceId = "w3"
  eq(H.storage_hint(board), "Drag one onto a frame to swap it in.")
end)

test("hang: selection says where a work is, or which frame is empty", function()
  local board = H.from(body())
  local one = H.selection(board, "w1")
  eq(one.in_row, 1); eq(one.from_tray, false); eq(one.work.title, "One")
  local tray = H.selection(board, "w4")
  eq(tray.from_tray, true); eq(tray.work.elsewhere, "The hall")
  local frame = H.selection(H.from(body("atelier")), "spot:bruce.left")
  eq(frame.empty_spot.id, "bruce.left"); eq(frame.work, nil)
  eq(H.selection(board, nil).work, nil)
end)

test("hang: a row drop becomes the after-previous target the web sends", function()
  local board = H.from(body())
  -- Dropping w2 on slot w1 puts it first; on the end zone it goes last.
  eq(H.target(board, "w2", "slot:w1"), "hall|start")
  eq(H.target(board, "w1", "slot:w2"), "hall|start")
  eq(H.target(board, "w1", "end"), "hall|end")
  -- Dropping a storage painting before w2 goes after w1.
  eq(H.target(board, "w4", "slot:w2"), "hall|w1")
  -- Dropping a painting on itself is not a move.
  eq(H.target(board, "w2", "slot:w2"), nil)
  eq(H.target(board, "w2", "nonsense"), nil)
  -- Fixed frames use the spot id.
  local atelier = H.from({
    states = { { id = "atelier", label = "The fashion area", kind = "spots", spots = {}, row = {}, liveRow = {}, unpublished = false } },
    state = { id = "atelier" }, works = {}, tray = {},
  })
  eq(H.target(atelier, "w1", "spot:bruce.left"), "atelier|bruce.left")
end)

test("hang: every action is one request, and a cross-room move is a single place POST", function()
  local board = H.from(body())
  local place = H.request(board, { id = "hang_place", piece = "w4", target = "atelier|bruce.left" })
  eq(place.kind, "place")
  eq(place.method, "POST")
  eq(place.path, "api/studio/locations/place")
  eq(place.body.id, "w4")
  eq(place.body.target, "atelier|bruce.left")
  local nudge = H.request(board, { id = "hang_nudge", piece = "w2", by = "up" })
  eq(nudge.body.location, "hall"); eq(nudge.body.id, "w2"); eq(nudge.body.by, "up")
  local publish = H.request(board, { id = "hang_publish" })
  eq(publish.path, "api/studio/locations/publish"); eq(publish.body.location, "hall")
  local discard = H.request(board, { id = "hang_discard" })
  eq(discard.path, "api/studio/locations/discard"); eq(discard.body.location, "hall")
  eq(H.request(board, { id = "hang_place", piece = "w4" }), nil)
  eq(H.request(board, { id = "hang_upload" }), nil)
end)

test("hang: the answer keeps the server's reason and loads the board again on success", function()
  local state = { busy = true, selected = "w4" }
  H.receive(state, "place", 200, { ok = true, label = "The fashion area" })
  eq(state.busy, false); eq(state.reload, true); eq(state.selected, nil)
  ok(state.notice:find("The fashion area", 1, true) ~= nil)
  state = { busy = true, selected = "w4" }
  H.receive(state, "place", 400, { error = "That frame already holds a painting" })
  eq(state.notice_bad, true)
  eq(state.notice, "That frame already holds a painting")
  state = { busy = true }
  H.receive(state, "publish", 0, nil)
  eq(state.notice, H.PUBLISH_FAILED)
  state = { busy = true }
  H.receive(state, "publish", 200, { ok = true, label = "The fashion area" })
  eq(state.notice, "The fashion area is live")
  eq(state.notice_bad, false)
end)

test("hang: desktop keeps the wall beside the sidebar, with the room tabs and the tray", function()
  local board = H.from(body())
  local L = H.layout({ hang = { board = board, selected = "w2" } }, 1366, 768, measure, { x = 240, y = 0, w = 1126, h = 768 })
  eq(find_hit(L, "hang_room", "data", "hall").r.w > 0, true)
  eq(find_hit(L, "hang_room", "data", "atelier").r.w > 0, true)
  local publish = find_hit(L, "hang_publish")
  ok(publish ~= nil); eq(publish.enabled, true)
  eq(find_hit(L, "hang_discard").enabled, true)
  -- Every work with an image asks for a thumbnail, and the tray's "Upload new" is a hit.
  local seen = {}
  for _, im in ipairs(L.images) do seen[im.id] = true end
  ok(seen.w1 and seen.w2 and seen.w4)
  ok(find_hit(L, "hang_upload") ~= nil)
  ok(find_hit(L, "hang_select", "data", "w1") ~= nil)
  ok(find_hit(L, "hang_place") ~= nil, "the selected row painting has its nudge/Take down tools")
  local text = texts(L)
  ok(text:find("Hang paintings", 1, true) ~= nil)
  ok(text:find("In storage", 1, true) ~= nil)
  -- The sidebar starts to the right of the wall at this width.
  local tab = find_hit(L, "hang_room", "data", "hall")
  ok(tab.r.x >= 280)
end)

test("hang: the phone stacks the wall and the sidebar, and the actions and tools fit", function()
  local board = H.from(body())
  local L = H.layout({ hang = { board = board, selected = "w4" } }, 390, 844, measure, { x = 0, y = 102, w = 390, h = 742 })
  for _, h in ipairs(L.hits or (type(L.content) == "table" and L.content.hits) or {}) do
    ok(h.r.x >= -0.5, "hit starts inside the screen: " .. tostring(h.id))
    ok(h.r.x + h.r.w <= 390.5, "hit ends inside the screen: " .. tostring(h.id) .. " " .. tostring(h.r.x + h.r.w))
  end
  -- The actions stack when the two labels do not fit on one line.
  local publish = find_hit(L, "hang_publish")
  local discard = find_hit(L, "hang_discard")
  ok(publish.r.y > discard.r.y)
  ok(find_hit(L, "hang_upload") ~= nil)
  ok(L.content > 844, "the board scrolls vertically")
  local text = texts(L)
  ok(text:find("Drag paintings onto the wall", 1, true) ~= nil)
end)

test("hang: a room with nothing unpublished disables Publish and Discard", function()
  local board = H.from({
    states = { { id = "atelier", label = "The fashion area", kind = "spots", spots = {}, row = {}, liveRow = {}, unpublished = false } },
    state = { id = "atelier" }, works = {}, tray = {},
  })
  local L = H.layout({ hang = { board = board } }, 1366, 768, measure, { x = 240, y = 0, w = 1126, h = 768 })
  eq(find_hit(L, "hang_publish").enabled, false)
  eq(find_hit(L, "hang_discard").enabled, false)
end)

test("hang: the Studio shell registers the Hang section's view", function()
  local L = Studio.layout({ view = "hang", section = "hang", hang = { board = H.from(body()) } }, 1366, 768, measure)
  ok(L.content.hits ~= nil)
  ok(#L.content.hits > 0)
end)

test("SA-16: the Hang board has a complete, stable Tab order", function()
  local Focus = require "lua.studio_focus"
  for _, size in ipairs({ { 1366, 768 }, { 390, 844 } }) do
    for _, sel in ipairs({ false, true }) do
      local board = H.from(body())
      local hs = { board = board }
      local t = board.tray[1]
      if sel then hs.selected = type(t) == "table" and t.id or t end
      local L = Studio.layout({ view = "hang", section = "hang", hang = hs }, size[1], size[2], measure)
      eq(table.concat(Focus.audit(L, "hang"), "; "), "", "hang " .. size[1])
      for _, e in ipairs(Focus.order(L, "hang")) do ok(e.hit.id ~= "hang_noop", "a bare drop slot is not a stop") end
    end
  end
end)
