-- The game Studio's pure model (lua/studio.lua): session states, counts, the shell's sections, the
-- desktop sidebar vs phone top scroller, and the overview's actions and links.
package.path = "./?.lua;" .. package.path
local Studio = require "lua.studio"

local function measure(_font, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local OVERVIEW = {
  artist = { id = "artist-1", name = "The Owner", slug = "owner", email = "owner@example.com", status = "live" },
  hidden = false,
  waiting = {
    total = 2,
    doors = true,
    locations = { { id = "hall", label = "The hall", href = "/studio/hang?room=hall" } },
  },
  counts = { paintings = 3, hanging = 2, storage = 1, emptyFrames = 1, missingDetails = 1, wallViews = 42, openBugs = 3 },
  rooms = {
    { id = "hall", label = "The hall", kind = "row", paintings = 1, frames = 0, emptyFrames = 0, doors = 1, unpublished = true, preview = {} },
    { id = "atelier", label = "The fashion area", kind = "spots", paintings = 1, frames = 2, emptyFrames = 1, doors = 0, unpublished = false, preview = {} },
    { id = "pond", label = "The pond", kind = "doors", paintings = 0, frames = 0, emptyFrames = 0, doors = 1, unpublished = false, preview = {} },
  },
  needsLook = {
    emptyFrames = { { locationId = "atelier", locationLabel = "The fashion area", spotId = "bruce.right", label = "Bruce’s Chronicles · right frame", href = "/studio/hang?room=atelier" } },
    paintings = { { id = "p2", title = "Second", imageUrl = nil, problems = { "no shop link" }, href = "/studio/paintings?id=p2" } },
  },
}

local function view(over)
  local v = { view = "overview", section = "overview", overview = OVERVIEW }
  for k, value in pairs(over or {}) do v[k] = value end
  return v
end

local function find_hit(L, id, data)
  for _, set in ipairs({ L.nav.hits, L.content.hits }) do
    for _, h in ipairs(set) do
      if h.id == id and (data == nil or h.data == data) then return h end
    end
  end
  return nil
end

local function texts(L)
  local list = {}
  for _, op in ipairs(L.nav.ops) do if op.k == "text" then list[#list + 1] = op.s end end
  for _, op in ipairs(L.content.ops) do if op.k == "text" then list[#list + 1] = op.s end end
  return table.concat(list, "\n")
end

test("session status maps 401 to sign-in and 403 to the owner message", function()
  eq(Studio.session_state(200), "overview")
  eq(Studio.session_state(401), "signin")
  eq(Studio.session_state(403), "forbidden")
  eq(Studio.session_state(0), "unavailable")
  eq(Studio.session_state(500), "unavailable")
end)

test("the overview's badges and subtitle follow the web's counts", function()
  local b = Studio.badges(OVERVIEW)
  eq(b.hang, 1)
  eq(b.doors, 1)
  eq(b.bugs, 3)
  eq(Studio.subtitle(OVERVIEW), "2 places with changes waiting. Visitors see the museum as it was until you publish.")
  eq(Studio.subtitle({ waiting = { total = 1 } }), "1 place with changes waiting. Visitors see the museum as it was until you publish.")
  eq(Studio.subtitle({ waiting = { total = 0 } }), "Everything you have changed is live.")
end)

test("the web Studio's nine sections are all in the shell", function()
  eq(#Studio.SECTIONS, 9)
  local ids = {}
  for _, s in ipairs(Studio.SECTIONS) do ids[s.id] = true end
  for _, id in ipairs({ "overview", "hang", "doors", "paintings", "visits", "analytics", "guestboard", "bugs", "performance" }) do
    ok(ids[id], id)
  end
end)

test("desktop: a 240 px sidebar, the overview's counts, and an enabled Publish all", function()
  local L = Studio.layout(view(), 1366, 768, measure)
  eq(L.wide, true)
  eq(L.nav.clip, nil)
  eq(L.content.clip.x, 240)
  eq(L.content.clip.w, 1126)
  local body = texts(L)
  ok(body:find("Your museum", 1, true), "heading")
  ok(body:find("2 places with changes waiting", 1, true), "subtitle")
  ok(body:find("The fashion area", 1, true), "rooms")
  ok(body:find("Waiting to go live", 1, true), "waiting card")
  ok(body:find("Needs a look", 1, true), "needs a look card")
  ok(body:find("Coming soon") == nil, "overview must not show the soon panel")
  local pub = find_hit(L, "publish_all")
  ok(pub, "publish all hit")
  eq(pub.enabled, true)
  for _, h in ipairs(L.content.hits) do if h.id == "section" then ok(h.data, "a section link needs a target") end end
  local scrolled = 0
  for _, op in ipairs(L.content.ops) do
    ok(op.layer == "scroll" or op.layer == "root", "content ops belong to the canvas")
    if op.layer == "scroll" then scrolled = scrolled + 1 end
  end
  ok(scrolled > 10, "the overview is painted in the content scroller")
  ok(L.content.content > 0, "the overview has a height")
end)

test("phone: the nav is a top scroller and the content scrolls under it", function()
  local L = Studio.layout(view(), 390, 844, measure)
  eq(L.wide, false)
  ok(L.nav.clip, "the phone nav has a clip")
  eq(L.nav.clip.y, 44)
  eq(L.content.clip.y, 88)
  eq(L.content.clip.h, 756)
  ok(Studio.max_nav_scroll(L, 390) > 0, "all nine sections cannot fit on 390 px")
  ok(Studio.max_scroll(L, 390, 844) > 0, "the overview scrolls on a phone")
  ok(find_hit(L, "publish_all"), "the publish action is on the phone")
  ok(find_hit(L, "section", "overview"), "the overview pill")
  ok(find_hit(L, "section", "performance"), "the last section pill is still reachable")
  -- The phone nav's Close is not part of the scroller (it must stay put).
  local close = find_hit(L, "close")
  ok(close)
  eq(close.scroll, nil)
end)

test("hit_at accounts for both scroll offsets", function()
  local L = Studio.layout(view(), 390, 844, measure)
  local pub = find_hit(L, "publish_all")
  local scroll = 90
  local x, y = pub.r.x + 4, pub.r.y + 4 - scroll
  local hit = Studio.hit_at(L, x, y, scroll, 0)
  ok(hit and hit.id == "publish_all", "a scrolled content hit")
  eq(Studio.hit_at(L, x, y, 0, 0), nil, "not at the unscrolled point")
  -- A nav pill after scrolling: its drawn x is the layout x minus nav_scroll.
  local nav_hit = find_hit(L, "section", "hang")
  local nav_scroll = nav_hit.r.x - 20
  local drawn_x = nav_hit.r.x - nav_scroll
  hit = Studio.hit_at(L, drawn_x + 4, nav_hit.r.y + 4, 0, nav_scroll)
  ok(hit and hit.id == "section" and hit.data == "hang", "a scrolled nav pill")
end)

test("the other sections show the friendly coming-soon panel", function()
  local L = Studio.layout(view({ view = "soon", section = "doors" }), 390, 844, measure)
  local body = texts(L)
  ok(body:find("Doors", 1, true), "the section heading")
  ok(body:find("Coming soon in the game Studio", 1, true), "the coming-soon copy")
  ok(find_hit(L, "section", "overview"), "Back to overview")
  ok(find_hit(L, "close"), "Back to the hall")
end)

test("sign-in shows email and password fields and no sections", function()
  local L = Studio.layout(view({ view = "signin", error = "That email and password do not match" }), 390, 844, measure)
  ok(L.content.fields, "sign-in fields")
  ok(L.content.fields.email and L.content.fields.password, "both fields")
  ok(find_hit(L, "signin_submit"), "Sign in")
  ok(find_hit(L, "close"), "Back to the hall")
  eq(find_hit(L, "section", "overview"), nil, "no Studio sections while signed out")
  local body = texts(L)
  ok(body:find("Studio sign-in", 1, true), "heading")
  ok(body:find("do not match", 1, true), "the error")
end)

test("403 names the owner account and offers sign-out", function()
  local L = Studio.layout(view({ view = "forbidden" }), 1366, 768, measure)
  local body = texts(L)
  ok(body:find("This account can't use the Studio", 1, true), "the owner message")
  ok(find_hit(L, "sign_out"), "Sign out")
  eq(find_hit(L, "section", "hang"), nil, "no sections")
end)

test("a hidden wall and a failed publish are told on the overview", function()
  local hidden = view()
  hidden.overview = { artist = OVERVIEW.artist, hidden = true, waiting = { total = 0, locations = {}, doors = false },
    counts = { paintings = 0, hanging = 0, storage = 0, emptyFrames = 0, missingDetails = 0, wallViews = 0, openBugs = 0 },
    rooms = {}, needsLook = { emptyFrames = {}, paintings = {} } }
  local body = texts(Studio.layout(hidden, 1366, 768, measure))
  ok(body:find("Your paintings are hidden", 1, true), "hidden card")
  local failed = view({ notice = "Could not publish The Hall", notice_bad = true })
  local L = Studio.layout(failed, 1366, 768, measure)
  ok(texts(L):find("Could not publish The Hall", 1, true), "the error is shown")
  eq(find_hit(L, "publish_all").enabled, true)
end)

test("the room cards fit inside the museum panel, wrapping when they cannot", function()
  local function room_cards(L)
    local cards = {}
    for _, op in ipairs(L.content.ops) do
      if op.k == "box" and op.r.h == 172 and op.r.w > 80 then cards[#cards + 1] = op.r end
    end
    return cards
  end
  -- 1366x768: the three rooms are one row and the third card no longer spills 20 px past the panel.
  local L = Studio.layout(view(), 1366, 768, measure)
  local cards = room_cards(L)
  ok(#cards >= 3, "three room cards")
  local panel_right = 280 + (1366 - 280 - 40)
  for i = 1, 3 do
    ok(cards[i].x >= 280 + 20, "room " .. i .. " starts inside the panel's padding")
    ok(cards[i].x + cards[i].w <= panel_right - 20 + 0.01, "room " .. i .. " ends inside the panel")
  end
  eq(cards[1].y, cards[2].y)
  eq(cards[1].y, cards[3].y)

  -- 800 px is still the desktop sidebar, but only two 200 px cards fit; the third wraps to a new row.
  local N = Studio.layout(view(), 800, 768, measure)
  local wrapped = room_cards(N)
  ok(wrapped[3].y > wrapped[1].y + 100, "the third room wraps below the first two")
  for _, r in ipairs(wrapped) do ok(r.x + r.w <= 280 + (800 - 280 - 40) - 20 + 0.01, "a wrapped room stays inside") end
end)

test("SA-16: the overview, sign-in and message screens have a complete, stable Tab order", function()
  local Focus = require "lua.studio_focus"
  for _, size in ipairs({ { 1366, 768 }, { 390, 844 } }) do
    for _, v in ipairs({ view(), view({ view = "signin" }), view({ view = "forbidden" }), view({ view = "unavailable" }), view({ view = "soon", section = "hang" }) }) do
      local L = Studio.layout(v, size[1], size[2], measure)
      eq(table.concat(Focus.audit(L, v.view), "; "), "", v.view .. " " .. size[1])
    end
  end
  local signin = Focus.order(Studio.layout(view({ view = "signin" }), 1366, 768, measure), "signin")
  local ids = {}
  for _, e in ipairs(signin) do ids[#ids + 1] = e.id end
  ok(table.concat(ids, " "):find("field:email field:password signin_submit", 1, true), "email, password, then Sign in")
end)

test("sideways phone: the 600 px sidebar keeps every section and the footer apart", function()
  -- screen_scale lays an 844x390 phone out as a 1298x600 computer window. The desktop sidebar does not
  -- fit at that height with its old rows: every section and the two footer links must stay inside
  -- 600 px, at least 44 px of tap pitch, and never overlap.
  local L = Studio.layout(view(), 1298, 600, measure)
  eq(L.wide, true)
  local seen, rows = {}, {}
  for _, h in ipairs(L.nav.hits) do
    if h.id == "section" then
      seen[h.data] = true
      rows[#rows + 1] = h
    elseif h.id == "open_museum" or h.id == "sign_out" then
      rows[#rows + 1] = h
    end
  end
  for _, id in ipairs({ "overview", "hang", "doors", "paintings", "visits", "analytics", "guestboard", "bugs", "performance" }) do
    ok(seen[id], "section " .. id .. " is in the short sidebar")
  end
  table.sort(rows, function(a, b) return a.r.y < b.r.y end)
  for i, h in ipairs(rows) do
    ok(h.r.y >= 0 and h.r.y + h.r.h <= 600, "row inside 600 px")
    if i > 1 then
      local prev = rows[i - 1]
      ok(h.r.y >= prev.r.y + prev.r.h, "rows do not overlap")
    end
    if h.id == "section" then ok(h.r.h >= 44, "a 44 px section row") end
  end
  -- The brand keeps its own space above the first row.
  ok(rows[1].r.y >= 96, "the brand row is clear of the first section")
end)

test("desktop: the tall sidebar still pins its footer to the bottom", function()
  local L = Studio.layout(view(), 1366, 768, measure)
  local open, signout
  for _, h in ipairs(L.nav.hits) do
    if h.id == "open_museum" then open = h elseif h.id == "sign_out" then signout = h end
  end
  ok(open and signout)
  eq(open.r.y, 668)
  eq(signout.r.y, 714)
end)

test("studio: a sideways phone uses the narrow layout at the page's real CSS size", function()
  -- 828x309 is the owner's phone: the Studio lays out at 828x309 (Screen.ui_live), not 1608x600.
  local L = Studio.layout(view(), 828, 309, measure)
  eq(L.wide, false)
  eq(L.nav.clip.y, 44)
  eq(L.nav.clip.h, 44)
  eq(L.content.clip.y, 88)
  eq(L.content.clip.h, 221)
  local close = find_hit(L, "close")
  ok(close)
  eq(close.r.h, 44)
  local pill = find_hit(L, "section", "overview")
  ok(pill)
  eq(pill.r.h, 44)
  ok(Studio.max_nav_scroll(L, 828) > 0, "the nine sections scroll")
end)
