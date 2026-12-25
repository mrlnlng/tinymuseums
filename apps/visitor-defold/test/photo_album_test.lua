local A = require "lua.photo_album"

test("photo album: a full album fits its card and scrolls to the last photo at every size", function()
  for _, wh in ipairs({ { 390, 844 }, { 375, 667 }, { 430, 932 }, { 757, 283 }, { 844, 390 }, { 1024, 768 }, { 1920, 1080 } }) do
    local L = A.layout(wh[1], wh[2], { left = 0, right = 0, top = 0, bottom = 0 }, 24, 1e9)
    ok(L.card.x >= 12 and L.card.x + L.card.w <= wh[1] - 12 and L.card.y >= 12 and L.card.y + L.card.h <= wh[2] - 12)
    ok(L.cols >= 2 and L.cols <= 4)
    local last = L.cells[#L.cells]
    eq(last.index, 24)
    ok(last.rect.y + last.rect.h <= L.body.y + L.body.h + 1e-6, "the last photo is reachable")
    for _, c in ipairs(L.cells) do ok(c.rect.x >= L.body.x and c.rect.x + c.rect.w <= L.body.x + L.body.w + 1e-6) end
  end
  eq(A.layout(390, 844, nil, 3, 50).scroll, 0)
end)

test("photo album: captions, messages and the large photo", function()
  local list = A.photos({
    { id = "a", url = "/api/media/a", at = "2026-12-22T10:00:00Z", place = "hall" },
    { id = 4 },
    { id = "b", url = "x", at = "bad", place = "attic" },
    { id = "c", url = "x", place = "pond", caption = "Café by the pond" },
  })
  eq(#list, 3); eq(A.caption(list[1]), "Main hall · 22 Dec"); eq(A.caption(list[2]), "")
  eq(A.caption(list[3]), "Café by the pond")
  eq(A.fit_caption(list[3].caption, 8, function(s) return #s end), "Café…")
  local heading = A.message("ready"); eq(heading, "No photos yet")
  local r = A.contain({ x = 0, y = 0, w = 316, h = 216 }, 0.5, 8)
  ok(math.abs(r.h - 200) < 1e-9 and math.abs(r.w - 100) < 1e-9 and math.abs(r.x - 108) < 1e-9)
end)
