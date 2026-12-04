-- The painting library's pure model and layout (lua/studio_paintings.lua), plus its registration in
-- the Studio shell's section dispatch and nav.
package.path = "./?.lua;" .. package.path
local P = require "lua.studio_paintings"
local Studio = require "lua.studio"

local function measure(_font, s, px) return #tostring(s or "") * px * 0.55, px * 1.5 end

local FIRST = {
  id = "piece-a",
  title = "Alpha",
  description = "A long enough story about the work, told in the artist's own words.",
  shopUrl = "https://shop.example/alpha",
  wallpaperUrl = "https://wall.example/alpha",
  imageUrl = "/sa06-art-a.png",
  aspect = 0.75,
  status = "ready",
  error = nil,
  tag = "hall",
  tagKind = "live",
  hungAt = "The hall · number 1 of 2",
  placementTarget = "hall|here",
}
local SECOND = {
  id = "piece-b",
  title = "Beta",
  description = "Short.",
  shopUrl = nil,
  wallpaperUrl = nil,
  imageUrl = "/sa06-art-b.png",
  aspect = 1.6,
  status = "processing",
  error = nil,
  tag = "processing",
  tagKind = "new",
  hungAt = nil,
  placementTarget = "none",
}

local DETAIL = {
  painting = FIRST,
  placement = {
    current = "hall|here",
    where = "The hall · number 1 of 2",
    options = {
      { target = "none", label = "Not hung anywhere", current = false },
      { target = "hall|here", label = "The hall · here now", current = true },
      { target = "hall|end", label = "The hall · at the end of the row", current = false },
    },
  },
}

local function view(over)
  local v = {
    view = "paintings",
    section = "paintings",
    paintings = { FIRST, SECOND },
    selected = "piece-a",
    detail = DETAIL,
    form = P.form_from(FIRST),
    notice = nil,
    notice_bad = false,
    busy = false,
    confirm_delete = false,
  }
  for k, value in pairs(over or {}) do v[k] = value end
  return v
end

local function find_hit(L, id, data)
  for _, h in ipairs(L.content.hits) do
    if h.id == id and (data == nil or h.data == data) then return h end
  end
  return nil
end

local function texts(L)
  local out = {}
  for _, op in ipairs(L.nav.ops) do if op.k == "text" then out[#out + 1] = op.s end end
  for _, op in ipairs(L.content.ops) do if op.k == "text" then out[#out + 1] = op.s end end
  return table.concat(out, "\n")
end

test("links and the four readiness checks follow the web editor", function()
  ok(P.is_link("https://shop.example/alpha"))
  ok(P.is_link("http://example.com/x"))
  eq(P.is_link("example.com"), false)
  eq(P.is_link("javascript:alert(1)"), false)
  eq(P.is_link(nil), false)

  local checks = P.checks(FIRST, P.form_from(FIRST))
  eq(#checks, 4)
  eq(checks[1].ok, true)
  eq(checks[2].ok, true)
  eq(checks[3].ok, true)
  eq(checks[4].ok, true)

  local short = P.form_from({ title = "", description = "too short", shopUrl = "" })
  local bad = P.checks({ status = "failed" }, short)
  eq(bad[1].ok, false)
  eq(bad[1].label, "Image was rejected")
  eq(bad[2].ok, false)
  eq(bad[3].ok, false)
  eq(bad[4].ok, false)
end)

test("counts, replacement, removal and the next selection", function()
  local c = P.counts({ FIRST, SECOND })
  eq(c.total, 2)
  eq(c.ready, 1)
  eq(c.storage, 0)

  local next_works = P.remove_painting({ FIRST, SECOND }, "piece-a")
  eq(#next_works, 1)
  eq(next_works[1].id, "piece-b")
  eq(P.next_selection({ FIRST, SECOND }, "piece-a"), "piece-b")
  eq(P.next_selection({ FIRST }, "piece-a"), nil)

  local renamed = P.form_from(FIRST)
  renamed.title = "Alpha II"
  local updated = { id = FIRST.id, title = "Alpha II", status = "ready", tag = "hall", tagKind = "live", imageUrl = FIRST.imageUrl }
  eq(P.replace_painting({ FIRST, SECOND }, updated)[1].title, "Alpha II")
  eq(P.placement_text(DETAIL), "The hall · number 1 of 2.")
  eq(P.placement_text(nil), "Not hanging anywhere yet.")
  eq(P.option_count(DETAIL), 3)
end)

test("desktop: list, editor, live plaque preview, placement and the QR/upload slots", function()
  local L = Studio.layout(view(), 1366, 768, measure)
  eq(L.wide, true)
  eq(L.content.clip.x, 240)
  local body = texts(L)
  ok(body:find("Paintings", 1, true), "heading")
  ok(body:find("Your paintings", 1, true), "list heading")
  ok(body:find("Upload new", 1, true), "the upload row")
  ok(body:find("a painting from your computer", 1, true), "the upload row points at the file picker")
  ok(body:find("Alpha", 1, true), "the first painting")
  ok(body:find("What visitors see", 1, true), "preview label")
  ok(body:find("A long enough story", 1, true), "the plaque description")
  ok(body:find("Shop print", 1, true), "the shop chip")
  ok(body:find("Get wallpaper", 1, true), "the wallpaper chip")
  ok(body:find("Ready to hang?", 1, true), "the checks")
  ok(body:find("Where it hangs", 1, true), "the placement card")
  ok(body:find("The hall · number 1 of 2.", 1, true), "the placement text")
  ok(body:find("QR codes", 1, true), "the QR tab slot")
  ok(body:find("Delete painting", 1, true), "delete")

  ok(L.content.fields.title and L.content.fields.description, "title and description fields")
  ok(L.content.fields.shopUrl and L.content.fields.wallpaperUrl, "link fields")
  eq(L.content.fields.description.tag, "textarea")
  ok(#L.content.images >= 2, "list thumbnail and preview art")

  ok(find_hit(L, "select", "piece-a"), "select the first painting")
  ok(find_hit(L, "select", "piece-b"), "select the second painting")
  ok(find_hit(L, "save"), "save")
  ok(find_hit(L, "delete"), "delete")
  ok(find_hit(L, "section", "hang"), "link to Hang paintings")
  ok(find_hit(L, "qr"), "the QR codes tab opens the codes view")
  local upload = find_hit(L, "upload")
  ok(upload, "the upload hit exists")
  eq(upload.enabled, true)
  ok(L.content.content > L.content.clip.h, "the wide editor scrolls")
end)

test("phone: the list stacks above the editor and every field has a box", function()
  local L = Studio.layout(view(), 390, 844, measure)
  eq(L.wide, false)
  eq(L.content.clip.y, 102)
  eq(L.content.clip.h, 742)
  ok(L.content.content > L.content.clip.h, "the phone section scrolls")
  ok(find_hit(L, "select", "piece-b"), "a list row")
  ok(find_hit(L, "save"), "save")
  ok(find_hit(L, "delete"), "delete")
  local body = texts(L)
  ok(body:find("What visitors see", 1, true), "preview is stacked too")
  ok(body:find("Upload new", 1, true), "upload row")
  for _, id in ipairs({ "title", "description", "shopUrl", "wallpaperUrl" }) do
    local f = L.content.fields[id]
    ok(f, id .. " field")
    ok(f.x >= 0 and f.x + f.w <= 390, id .. " field fits the width")
  end
end)

test("the live form drives the plaque preview and the checks", function()
  local v = view()
  v.form.title = "A brand new title"
  v.form.description = "Short."
  v.form.shopUrl = ""
  local body = texts(Studio.layout(v, 1366, 768, measure))
  ok(body:find("A brand new title", 1, true), "the title is live")
  ok(body:find("Description is at least 20 characters", 1, true), "the failed description check")
  ok(body:find("Has a shop link", 1, true), "the failed shop check")
end)

test("delete and the QR slot are two taps / a notice, and a processing painting cannot hang", function()
  local v = view({ confirm_delete = true })
  local body = texts(Studio.layout(v, 1366, 768, measure))
  ok(body:find("Tap again to delete", 1, true), "the confirm button")
  ok(body:find("Keep it", 1, true), "the cancel button")

  local processing = { id = SECOND.id, title = SECOND.title, description = SECOND.description, status = "processing", tag = "processing", tagKind = "new", aspect = 1.6, imageUrl = SECOND.imageUrl, placementTarget = "none" }
  local d = { painting = processing, placement = { current = "none", where = nil, options = { { target = "none", label = "Not hung anywhere", current = true } } } }
  local L = Studio.layout(view({ selected = "piece-b", detail = d, form = P.form_from(processing) }), 1366, 768, measure)
  eq(find_hit(L, "section", "hang"), nil, "no Hang link until it is ready")
  ok(texts(L):find("It can hang once the museum has made its copies.", 1, true), "the waiting copy")
end)

test("the Studio shell dispatches the paintings view and keeps the nav current", function()
  local L = Studio.layout(view(), 390, 844, measure)
  local nav = {}
  for _, op in ipairs(L.nav.ops) do if op.k == "text" then nav[op.s] = true end end
  ok(nav["Paintings"], "the Paintings nav row")
  local hit = Studio.hit_at(L, L.content.hits[1].r.x + 2, L.content.hits[1].r.y + 2 - 0, 0, 0)
  ok(hit, "content hits are reachable")
  -- The nav's Paintings pill opens the section.
  local found
  for _, h in ipairs(L.nav.hits) do
    if h.id == "section" and h.data == "paintings" then found = h end
  end
  ok(found, "the nav's Paintings pill")
  local nav_scroll = math.max(0, found.r.x - 20)
  local draw_x = found.r.x - nav_scroll
  local nav_hit = Studio.hit_at(L, draw_x + 2, found.r.y + 2, 0, nav_scroll)
  ok(nav_hit and nav_hit.data == "paintings", "the Paintings pill is tappable")
end)

test("SA-16: the painting library and editor have a complete, stable Tab order", function()
  local Focus = require "lua.studio_focus"
  for _, size in ipairs({ { 1366, 768 }, { 390, 844 } }) do
    for _, v in ipairs({ view(), view({ confirm_delete = true }) }) do
      eq(table.concat(Focus.audit(Studio.layout(v, size[1], size[2], measure), "paintings"), "; "), "", "paintings " .. size[1])
    end
  end
end)
