-- SA-12's guest-board moderation model (lua/studio_guestboard.lua): the 50-per-page cursor list,
-- hide, the empty/loading/error states, and its registration in the Studio shell.
package.path = "./?.lua;" .. package.path
local Studio = require "lua.studio"
local Guestboard = require "lua.studio_guestboard"

local function measure(_font, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local function note(i, over)
  local n = {
    id = "n" .. i,
    name = "Ana",
    message = "Loved the pond room!",
    color = i % 2 == 0 and "green" or "pink",
    createdAt = "2026-11-01T10:00:00.000Z",
  }
  for k, v in pairs(over or {}) do n[k] = v end
  return n
end

local OVERVIEW = {
  artist = { id = "artist-1", name = "The Owner", slug = "owner", email = "owner@example.com", status = "live" },
  waiting = { total = 0, locations = {}, doors = false },
  counts = {},
  rooms = {},
  needsLook = { emptyFrames = {}, paintings = {} },
}

local function view(over)
  local v = { view = "guestboard", section = "guestboard", guestboard = Guestboard.new(), overview = OVERVIEW }
  for k, value in pairs(over or {}) do v[k] = value end
  return v
end

local function find_hit(L, id, data)
  for _, h in ipairs(L.content.hits) do
    if h.id == id and (data == nil or h.data == data) then return h end
  end
  for _, h in ipairs(L.nav.hits) do
    if h.id == id and (data == nil or h.data == data) then return h end
  end
  return nil
end

local function texts(L)
  local list = {}
  for _, op in ipairs(L.nav.ops) do if op.k == "text" then list[#list + 1] = op.s end end
  for _, op in ipairs(L.content.ops) do if op.k == "text" then list[#list + 1] = op.s end end
  return table.concat(list, "\n")
end

test("the board is read 50 at a time, newest first", function()
  eq(Guestboard.PAGE_SIZE, 50)
  eq(Guestboard.path(nil), "api/studio/guestboard")
  eq(Guestboard.path(""), "api/studio/guestboard")
  eq(Guestboard.path("cursor-2"), "api/studio/guestboard?cursor=cursor-2")

  local g = Guestboard.new()
  local notes = {}
  for i = 1, 50 do notes[i] = note(i) end
  ok(Guestboard.received(g, 200, { notes = notes, nextCursor = "cursor-2" }), "a page")
  eq(#g.notes, 50)
  eq(g.nextCursor, "cursor-2")
  eq(g.loading, false)
  eq(g.error, nil)
end)

test("a failed read keeps the list and names the problem", function()
  local g = Guestboard.new()
  eq(Guestboard.received(g, 500, nil), false)
  eq(g.error, Guestboard.LOAD_FAILED)
  eq(g.loading, false)
  local L = Studio.layout(view({ guestboard = g }), 1366, 768, measure)
  ok(texts(L):find(Guestboard.LOAD_FAILED, 1, true), "the error copy")
  ok(find_hit(L, "retry"), "Try again")
end)

test("the two empty states match the web page", function()
  local newest = Guestboard.new()
  newest.loading, newest.notes = false, {}
  local body = texts(Studio.layout(view({ guestboard = newest }), 1366, 768, measure))
  ok(body:find("No notes on the board.", 1, true), "first page empty")
  eq(Guestboard.EMPTY_OLDER, "No older notes.")

  local older = Guestboard.new()
  older.loading, older.notes, older.cursor = false, {}, "cursor-1"
  body = texts(Studio.layout(view({ guestboard = older }), 1366, 768, measure))
  ok(body:find("No older notes.", 1, true), "older page empty")
  ok(find_hit(Studio.layout(view({ guestboard = older }), 1366, 768, measure), "newest"), "a way back to the newest notes")
end)

test("desktop: the section's heading, the note cards and the paging buttons", function()
  local g = Guestboard.new()
  g.loading = false
  g.notes = {
    note(1),
    note(2, { name = "Kit", message = "The cafe cat is my favourite. I come back every day just to say hello to it and the frogs." }),
  }
  g.nextCursor = "cursor-2"
  local L = Studio.layout(view({ guestboard = g }), 1366, 768, measure)
  eq(L.wide, true)
  eq(L.content.clip.x, 240)
  local body = texts(L)
  ok(body:find("Guest board", 1, true), "the heading")
  ok(body:find("Notes visitors have pinned to the board, newest first.", 1, true), "the lead")
  ok(body:find("Ana", 1, true), "the first name")
  ok(body:find("Nov 1, 2026, 10:00 AM", 1, true), "the web's date label")
  ok(body:find("Loved the pond room!", 1, true), "the first message")
  ok(body:find("Kit", 1, true), "the second name")
  ok(body:find("Coming soon") == nil, "the real section, not the coming-soon panel")
  ok(find_hit(L, "hide", "n1"), "Delete on the first note")
  ok(find_hit(L, "hide", "n2"), "Delete on the second note")
  ok(find_hit(L, "older"), "Older notes")
  eq(find_hit(L, "newest"), nil, "no Newest notes on the first page")
  local scrolled = 0
  for _, op in ipairs(L.content.ops) do
    ok(op.layer == "scroll" or op.layer == "root", "content ops belong to the canvas")
    if op.layer == "scroll" then scrolled = scrolled + 1 end
  end
  ok(scrolled > 10, "the board is painted in the content scroller")
end)

test("hiding removes the note and says so; a failed hide keeps it", function()
  local g = Guestboard.new()
  g.loading = false
  g.notes = { note(1), note(2) }
  Guestboard.hidden(g, "n1", true)
  eq(#g.notes, 1)
  eq(g.notes[1].id, "n2")
  eq(g.notice, Guestboard.HIDDEN)
  eq(g.notice_bad, false)
  ok(texts(Studio.layout(view({ guestboard = g }), 1366, 768, measure)):find("Note deleted.", 1, true), "the notice")

  local fail = Guestboard.new()
  fail.loading = false
  fail.notes = { note(1), note(2) }
  Guestboard.hidden(fail, "n1", false)
  eq(#fail.notes, 2)
  eq(fail.notice, Guestboard.HIDE_FAILED)
  eq(fail.notice_bad, true)
  ok(texts(Studio.layout(view({ guestboard = fail }), 1366, 768, measure)):find(Guestboard.HIDE_FAILED, 1, true), "the error")
end)

test("a note being deleted shows Deleting… and cannot be pressed again", function()
  local g = Guestboard.new()
  g.loading = false
  g.notes = { note(1) }
  g.busy = "n1"
  local L = Studio.layout(view({ guestboard = g }), 1366, 768, measure)
  ok(texts(L):find("Deleting…", 1, true), "the busy label")
  eq(find_hit(L, "hide", "n1").enabled, false)
end)

test("an older page offers Newest notes and the cursor in its title stays readable", function()
  local g = Guestboard.new()
  g.loading = false
  g.notes = { note(7) }
  g.cursor, g.nextCursor = "cursor-1", "cursor-2"
  local L = Studio.layout(view({ guestboard = g }), 1366, 768, measure)
  ok(find_hit(L, "newest"), "Newest notes")
  ok(find_hit(L, "older"), "still more pages")
  eq(Guestboard.date_label("2026-11-01T10:00:00.000Z"), "Nov 1, 2026, 10:00 AM")
  eq(Guestboard.date_label("2026-11-01T13:05:00.000Z"), "Nov 1, 2026, 1:05 PM")
  eq(Guestboard.date_label("nonsense"), "")
  eq(Guestboard.date_label(nil), "")
end)

test("phone: the section scrolls under the top nav and keeps its actions", function()
  local g = Guestboard.new()
  g.loading = false
  local notes = {}
  for i = 1, 12 do notes[i] = note(i, { message = "A note with a message long enough to wrap on a narrow screen, twice maybe." }) end
  g.notes = notes
  g.nextCursor = "cursor-2"
  local L = Studio.layout(view({ guestboard = g }), 390, 844, measure)
  eq(L.wide, false)
  eq(L.content.clip.y, 102)
  ok(Studio.max_scroll(L, 390, 844) > 0, "a long board scrolls on a phone")
  ok(find_hit(L, "hide", "n1"), "Delete is reachable")
  ok(find_hit(L, "section", "guestboard"), "the Guest board pill")
end)

test("the shell dispatches section guestboard to this layout", function()
  local g = Guestboard.new()
  g.loading, g.notes = false, { note(1) }
  local L = Studio.layout(view({ guestboard = g }), 1366, 768, measure)
  ok(texts(L):find("Guest board", 1, true), "the section heading")
  eq(find_hit(L, "section", "guestboard").data, "guestboard")
end)

test("SA-16: the guest board has a complete, stable Tab order", function()
  local Focus = require "lua.studio_focus"
  local g = Guestboard.new()
  local notes = {}
  for i = 1, 5 do notes[i] = note(i) end
  Guestboard.received(g, 200, { notes = notes, nextCursor = "cursor-2" })
  for _, size in ipairs({ { 1366, 768 }, { 390, 844 } }) do
    eq(table.concat(Focus.audit(Studio.layout(view({ guestboard = g }), size[1], size[2], measure), "guestboard"), "; "), "", "guestboard " .. size[1])
  end
end)
