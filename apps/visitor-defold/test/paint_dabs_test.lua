-- lua/paint_dabs.lua: the scrolling palette on the painting screen.
local Dabs = require "lua.paint_dabs"

test("every color and the + can be reached at 0 to 120 colors", function()
  for _, count in ipairs({ 0, 5, 12, 40, 120 }) do
    for _, size in ipairs({ { 350, 132 }, { 230, 50 }, { 330, 88 } }) do
      local w, h, seen = size[1], size[2], {}
      local top = Dabs.layout(w, h, count, 0)
      for scroll = 0, top.max_scroll do
        local spots = {}
        for _, c in ipairs(Dabs.layout(w, h, count, scroll).cells) do
          seen[c.index] = true
          ok(c.w >= 40 and c.h >= 44)
          ok(c.x >= 0 and c.x + c.w <= w and c.y >= 0 and c.y + c.h <= h, "inside")
          ok(not spots[c.x .. "," .. c.y], "no overlap"); spots[c.x .. "," .. c.y] = true
        end
      end
      for index = 1, count + 1 do ok(seen[index], count .. " colors: " .. index) end
      eq(#seen, count + 1)
      eq(Dabs.layout(w, h, count, 999).scroll, top.max_scroll); eq(Dabs.layout(w, h, count, -4).scroll, 0)
    end
  end
end)

test("reveal scrolls only as far as it must", function()
  local w, h = 350, 88 -- 8 across, 2 rows
  eq(Dabs.reveal(3, w, h, 40, 0), 0)
  eq(Dabs.layout(w, h, 40, 0).cols, 8)
  eq(Dabs.reveal(17, w, h, 40, 0), 1)
  eq(Dabs.reveal(1, w, h, 40, 3), 0)
  for index = 1, 41 do
    local found = false
    for _, c in ipairs(Dabs.layout(w, h, 40, Dabs.reveal(index, w, h, 40, 2)).cells) do found = found or c.index == index end
    ok(found, "dab " .. index)
  end
end)
