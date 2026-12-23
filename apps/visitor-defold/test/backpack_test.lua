-- lua/backpack.lua: the toolbar's Backpack Inventory. The item lists read the same wallet snapshot as
-- Decorate and the atelier; the layout is checked at the mock's desktop shape and the short/sideways
-- windows where the four-column grid has to scroll.
local B = require "lua.backpack"

-- About Sniglet's advance at 1 px, with real wrapping height.
local function measure(font, s, px, wrap)
  local w = #s * px * (font == "ui" and 0.62 or 0.5)
  if not wrap then return w, px * 1.3 end
  local lines = math.max(1, math.ceil(w / wrap))
  return math.min(w, wrap), lines * px * 1.3
end

local function wallet(items, is_member)
  return { is_member = is_member ~= false, balance = is_member == false and nil or 100, items = items or {} }
end

local ITEMS = {
  "prop:cubby", "prop:mug", "prop:plant", "prop:window", "prop:fish-minnow",
  "finish:wallpaper-cream", "costume:tutu", "costume:cardigan-red", "costume:cardigan-forest-green",
  "bow:kiki", "character:otter", "character:bruce", "keepsake:camera", "keepsake:mp3-player",
}

test("backpack: guests and opening members get the sign-in/loading line", function()
  local guest = B.model(wallet(ITEMS, false), "objects", "bunny")
  eq(guest.status, "guest")
  eq(#guest.objects, 0); eq(#guest.outfits, 0); eq(#guest.characters, 2) -- the free bunny and Jiji
  local worn = B.model(wallet(ITEMS, false), "outfits", { kind = "bunny", costume = "tutu", bow = "kiki" })
  eq(#worn.outfits, 2)
  eq(worn.outfits[1].ref, "tutu")
  local opening = B.model({ is_member = true, balance = nil, items = ITEMS }, "objects", "bunny")
  eq(opening.status, "loading")
  eq(B.status(nil), "loading")
  eq(B.status(wallet(ITEMS)), "ready")
end)

local CATCHES = {
  bucket = { ["star-snapper"] = 2, puffer = 1, ["old-tire"] = 1 },
  fish = {
    { item = "star-snapper", variant = "golden", count = 2 },
    { item = "puffer", variant = "shiny", count = 1 },
  },
}

test("backpack: objects show current catches and owned gadgets", function()
  local m = B.model(wallet(ITEMS), "objects", "bunny", CATCHES)
  local ids = {}
  for _, item in ipairs(m.objects) do ids[item.id] = item end
  eq(m.counts.objects, 5)
  eq(ids["keepsake:camera"].gadget, "camera")
  eq(ids.album.gadget, "album"); eq(ids.album.anim, "icon-album")
  eq(ids["keepsake:camera"].count, 1, "the camera catch and keepsake share one slot")
  eq(ids["keepsake:mp3-player"].gadget, "mp3-player")
  eq(ids["catch:star-snapper:golden"].label, "Clown Fish")
  eq(ids["catch:star-snapper:golden"].count, 2)
  eq(ids["catch:old-tire"].count, 1)
  ok(not ids["prop:cubby"] and not ids["finish:wallpaper-cream"])
  for _, item in ipairs(m.objects) do eq(item.texture, "fish"); ok(item.aspect > 0) end
end)

test("backpack: outfits are the closet's owned lists, not every catalog costume", function()
  local m = B.model(wallet(ITEMS), "outfits", "bunny")
  local ids = {}
  for _, item in ipairs(m.outfits) do ids[item.id] = true end
  eq(m.counts.outfits, 3)
  ok(ids["costume:tutu"] and ids["costume:cardigan-red"] and ids["bow:kiki"])
  ok(not ids["costume:cardigan-forest-green"], "the closet has no such wheel entry")
  for _, item in ipairs(m.outfits) do
    eq(item.texture, "atelier")
    ok(item.anim:match("^hanger%-") or item.anim:match("^head%-"), item.anim)
    ok(item.aspect > 0)
  end
end)

test("backpack: characters are the free pair plus owned character items", function()
  local m = B.model(wallet(ITEMS), "characters", "cat")
  eq(m.counts.characters, 4)
  eq(m.characters[1].character, "bunny")
  eq(m.characters[2].character, "cat")
  eq(m.current, "cat")
  local kinds = {}
  for _, item in ipairs(m.characters) do kinds[item.character] = true end
  ok(kinds.otter and kinds.bruce)
  local bare = B.model(wallet({}), "characters", "bunny")
  eq(bare.counts.characters, 2)
  eq(bare.characters[1].anim, "prop-portrait-bunny")
end)

test("backpack: the desktop card sits top-right at the mock's size, with twelve slots", function()
  local m = B.model(wallet(ITEMS), "objects", "bunny", CATCHES)
  local L = B.layout(m, 1366, 768, measure, {})
  eq(L.card.w, 374)
  ok(L.card.h >= 456 and L.card.h <= 732, "card keeps the mock's proportions")
  ok(L.card.x > 1366 / 2 and L.card.y <= 20, "top-right")
  ok(L.hits and #L.hits >= 10)
  local close, tabs, items = nil, 0, 0
  for _, h in ipairs(L.hits) do
    if h.id == "close" then close = h end
    if h.id == "tab" then tabs = tabs + 1 end
    if h.id == "item" then items = items + 1 end
  end
  ok(close, "the close X")
  eq(tabs, 3)
  eq(items, 5)
  eq(L.content <= L.clip.h, true, "four things fit the page")
  eq(B.max_scroll(L), 0)
end)

test("backpack: a short window scrolls the grid and keeps the header fixed", function()
  local pond, P = { fish = {} }, require("lua.pondpanels")
  for _, family in ipairs(P.FAMILIES) do
    for _, grade in ipairs(P.GRADES) do
      pond.fish[#pond.fish + 1] = { item = family.species, variant = grade.variant, count = 1 }
    end
  end
  local m = B.model(wallet({}), "objects", "bunny", pond)
  eq(#m.objects, 20)
  local L = B.layout(m, 1266, 420, measure, {})
  ok(L.content > L.clip.h, "more slots than the page can show")
  ok(B.max_scroll(L) > 100)
  -- The third row is below the clip until scrolled, then its first slot answers the tap.
  local row3
  for _, h in ipairs(L.hits) do
    if h.id == "item" and h.r.y > L.clip.y + L.clip.h then row3 = h; break end
  end
  ok(row3, "a scrolled item")
  eq(B.hit_at(L, row3.r.x + 5, row3.r.y + 5, 0), nil, "below the page before scrolling")
  local hit = B.hit_at(L, row3.r.x + 5, row3.r.y + 5 - B.max_scroll(L), B.max_scroll(L))
  ok(hit and hit.id == "item" and hit.data.id == row3.data.id, "scrolled hit")
  eq(B.clamp_scroll(999999, L), B.max_scroll(L))
  eq(B.clamp_scroll(-10, L), 0)
end)

test("backpack: a guest sees the journal's sign-in line and plain empty slots", function()
  local m = B.model(wallet(ITEMS, false), "objects", "bunny")
  local L = B.layout(m, 390, 844, measure, { top = 20, right = 0, bottom = 0, left = 0 })
  ok(L.meta and L.meta.signin and L.meta.signin_link, "the sign-in line")
  ok(L.card.y >= 20, "clear of the notch")
  ok(L.card.x + L.card.w <= 390 - 12 + 0.01, "clear of the right edge")
  local signin, items = false, 0
  for _, h in ipairs(L.hits) do
    if h.id == "signin" then signin = true end
    if h.id == "item" then items = items + 1 end
  end
  eq(signin, true)
  eq(items, 0)
end)

test("backpack: every thumbnail names a real atlas animation and keeps its aspect", function()
  local m = B.model(wallet(ITEMS), "objects", "bunny", CATCHES)
  for _, tab in ipairs({ "objects", "outfits", "characters" }) do
    local mm = B.model(wallet(ITEMS), tab, "bunny")
    for _, item in ipairs(mm[tab]) do
      ok(type(item.texture) == "string" and type(item.anim) == "string")
      ok(type(item.aspect) == "number" and item.aspect > 0)
    end
  end
end)

test("backpack: purchased easels appear together in Objects", function()
  local objects = B.objects(wallet({ "easel:3", "easel:4" }))
  eq(#objects, 1)
  eq(objects[1].id, "easels")
  eq(objects[1].anim, "easel")
  eq(objects[1].count, 2)
end)
