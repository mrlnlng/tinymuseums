local M = require "lua.my_studio"
local SIZES = { { 844, 280 }, { 828, 309 }, { 757, 283 }, { 844, 390 }, { 667, 375 }, { 375, 667 }, { 390, 844 }, { 430, 932 },
  { 1180, 820 }, { 1024, 768 }, { 1366, 768 }, { 1920, 1080 } }

test("my studio: everything fits at every size and the last row can be scrolled to", function()
  for _, size in ipairs(SIZES) do
    local sideways = size[1] > size[2] and size[2] < 420
    for _, safe in ipairs({ {}, sideways and { left = 47, right = 47, bottom = 21 } or { top = 47, bottom = 34 } }) do
      for _, n in ipairs({ 0, 1, 4, 24, 31 }) do
        local at = M.plan(size[1], size[2], safe, { active = n > 0 and 5 or 0, finished = n, status = n == 1, note = n < 3 and 20 or 0 })
        local name = size[1] .. "x" .. size[2] .. " " .. n
        ok(at.close.x + 50 <= size[1] - (safe.right or 0) + 0.01, name)
        ok(at.close.x >= at.ribbon.x + at.ribbon.w, name .. " ribbon meets the X")
        ok(at.new.w >= 300, name .. " " .. at.new.w)
        for _, part in ipairs({ at.active or at.new, at.finished }) do
          ok(part.x >= (safe.left or 0) and part.x + part.w <= size[1] - (safe.right or 0) + 0.01, name)
          for _, c in ipairs(part.cells or {}) do
            ok(c.pw >= 80 and c.px >= part.x and c.px + c.pw <= part.x + part.w, name .. " cell " .. c.pw)
            ok(c.y + c.h <= part.y + part.h, name)
          end
        end
        if at.wide then ok(at.finished.x >= at.new.x + at.new.w, name) else ok(at.finished.y > at.new.y + at.new.h, name) end
        ok(at.finished.y + at.finished.h - at.max_scroll <= at.clip.h - (safe.bottom or 0) + 0.01, name)
        eq(at.active ~= nil, n > 0)
      end
      for _, body in ipairs({ { 390, 204 }, { 480, 206 } }) do
        local p = M.sheet(size[1], size[2], safe, body[1], body[2])
        ok(p.y + p.close.y - p.y >= 0 and p.y + p.h <= size[2], size[1] .. "x" .. size[2] .. " sheet " .. p.y .. " " .. p.h)
        ok(p.w >= 340, "sheet width " .. p.w)
      end
    end
  end
end)

test("my studio: finished paintings are newest first, hung ones among them", function()
  eq(M.finished({}), nil)
  local list = M.finished({ active = {}, portfolio = { { id = "a", signedAt = "2026-12-03" }, { id = "c", signedAt = "2026-12-01" } },
    hung = { { id = "b", signedAt = "2026-12-02" } } })
  eq(list[1].id .. list[2].id .. list[3].id, "abc")
  eq(list[2].hung, true); eq(list[1].hung, false)
end)

test("my studio: only paintings finished after the first look are new", function()
  local first, changed = M.seen({ { id = "a" } }, nil)
  eq(first.a, true); eq(changed, true)
  local later, again = M.seen({ { id = "b" }, { id = "a" } }, first)
  eq(later.a, true); eq(later.b, nil); eq(again, false)
  local _, sold = M.seen({}, first)
  eq(sold, true)
  eq(next((M.seen({}, nil))), nil)
end)

test("my studio: blanks, what can be bought, and names that fit", function()
  local n, first = M.blanks({ postcard2 = 2, gallery2 = 1 }, { "gallery2", "postcard2" })
  eq(n, 3); eq(first, "gallery2")
  eq(M.blanks(nil, { "gallery2" }), 0)
  eq(M.affordable(19, 20), 0); eq(M.affordable(45, 20), 2); eq(M.affordable(5000, 20), 9); eq(M.affordable(nil, 20), 0)
  local function measure(t, size) return #t:gsub("[\128-\191]", "") * size / 2 end
  eq(M.fit("Sailing", 14, 98, measure), "Sailing")
  local cut, size = M.fit("The very long étude name", 14, 98, measure)
  ok(measure(cut, size) <= 98 and cut:find("…$")); eq(size, 12)
end)

test("my studio: a painting looked at from the room fits every screen with its name and close X", function()
  for _, size in ipairs({ { 844, 280 }, { 667, 375 }, { 375, 667 }, { 430, 932 }, { 1024, 768 }, { 1920, 1080 } }) do
    local at = M.look(size[1], size[2], { left = size[2] < 400 and 47 or 0, right = 0, top = 0, bottom = 21 })
    local name = size[1] .. "x" .. size[2]
    ok(at.x >= 14 and at.x + at.w <= size[1] and at.y + at.h <= size[2] - 14, name .. " panel")
    ok(at.close.y >= 0 and at.close.x + at.close.w <= size[1], name .. " close")
    ok(at.art.y + at.art.h < at.title.y and at.title.y + at.title.size < at.y + at.h, name .. " title")
    ok(at.art.w >= 150, name .. " painting " .. at.art.w)
  end
end)

test("my studio: focusing a row off the screen scrolls to it", function()
  eq(M.reveal(0, 200, 500, 20, 50), 0); eq(M.reveal(60, 200, 500, 20, 50), 8); eq(M.reveal(0, 200, 500, 300, 50), 162); eq(M.reveal(100, 200, 500, 150, 50), 100)
  eq(M.reveal(0, 200, 100, 300, 50), 100)
end)
