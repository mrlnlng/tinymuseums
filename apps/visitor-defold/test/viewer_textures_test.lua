local Tex = require "lua.viewer_textures"

local function has(list, name)
  for _, n in ipairs(list) do if n == name then return true end end
  return false
end

test("viewer textures: a reopened piece reuses its texture", function()
  local c = Tex.new(3, 1024 * 1024)
  ok(Tex.put(c, "a", "t1", "art", 100, 100, true))
  eq(#Tex.unpin(c, "t1"), 0)
  local e = Tex.best(c, "a")
  eq(e.name, "t1"); eq(e.w, 100); eq(e.kind, "art")
  eq(Tex.best(c, "b"), nil); eq(Tex.best(c, nil), nil)
  ok(Tex.owns(c, "t1")); ok(not Tex.owns(c, "t9"))
  -- The same picture again is not taken: the caller keeps (and deletes) its own copy.
  ok(not Tex.put(c, "a", "t2", "art", 100, 100, false))
  ok(not Tex.put(c, nil, "t3", "art", 1, 1, false))
end)

test("viewer textures: least recently used goes first past the count", function()
  local c = Tex.new(3, 1024 * 1024)
  Tex.put(c, "a", "ta", "art", 10, 10); Tex.put(c, "b", "tb", "art", 10, 10); Tex.put(c, "c", "tc", "art", 10, 10)
  Tex.best(c, "a") -- a used again: b is now the oldest
  local accepted, evicted = Tex.put(c, "d", "td", "art", 10, 10)
  ok(accepted); eq(#evicted, 1); eq(evicted[1], "tb")
  ok(Tex.owns(c, "ta")); ok(not Tex.owns(c, "tb")); eq(c.count, 3)
end)

test("viewer textures: the byte cap evicts too", function()
  local c = Tex.new(10, 100 * 100 * 4 * 2) -- room for two 100x100 pictures
  Tex.put(c, "a", "ta", "art", 100, 100); Tex.put(c, "b", "tb", "art", 100, 100)
  local _, evicted = Tex.put(c, "c", "tc", "art", 100, 100)
  eq(#evicted, 1); eq(evicted[1], "ta"); eq(c.bytes, 100 * 100 * 4 * 2)
  -- Larger than the whole cap: never held.
  ok(not Tex.put(c, "d", "td", "art", 1000, 1000))
end)

test("viewer textures: a pinned entry is never evicted", function()
  local c = Tex.new(1, 1024 * 1024)
  Tex.put(c, "a", "ta", "art", 10, 10, true)
  local accepted, evicted = Tex.put(c, "b", "tb", "art", 10, 10, true)
  ok(accepted); eq(#evicted, 0); eq(c.count, 2) -- over the count while both are on screen
  evicted = Tex.unpin(c, "ta")
  eq(#evicted, 1); eq(evicted[1], "ta"); ok(Tex.owns(c, "tb"))
  ok(Tex.pin(c, "tb")); ok(not Tex.pin(c, "zz"))
  local _, ev2 = Tex.put(c, "c", "tc", "art", 10, 10)
  eq(#ev2, 1); eq(ev2[1], "tc") -- only the unpinned newcomer can go
  ok(Tex.owns(c, "tb"))
end)

test("viewer textures: the sharper picture of a piece is preferred and replaces the softer one", function()
  local c = Tex.new(3, 64 * 1024 * 1024)
  local better = function(a, b) return b.w * b.h > a.w * a.h * 1.02 end
  Tex.put(c, "a", "small", "art", 320, 457, true, better)
  local _, evicted = Tex.put(c, "a", "big", "art", 1080, 1543, false, better)
  eq(#evicted, 0, "the pinned softer picture stays while it is on screen")
  eq(Tex.best(c, "a", better).name, "big")
  Tex.unpin(c, "small")
  eq(Tex.best(c, "a", better).name, "big")
  -- Once unpinned, the next sharper picture drops the softer ones it beats.
  _, evicted = Tex.put(c, "a", "bigger", "framed", 1400, 2000, false, better)
  ok(has(evicted, "small")); ok(has(evicted, "big"))
  eq(Tex.best(c, "a", better).name, "bigger")
end)

test("viewer textures: clear returns every texture once", function()
  local c = Tex.new(3, 64 * 1024 * 1024)
  Tex.put(c, "a", "ta", "art", 10, 10, true); Tex.put(c, "b", "tb", "art", 10, 10); Tex.put(c, "c", "tc", "framed", 10, 10)
  local names = Tex.clear(c)
  eq(#names, 3); ok(has(names, "ta")); ok(has(names, "tb")); ok(has(names, "tc"))
  eq(#Tex.clear(c), 0); eq(c.count, 0); eq(c.bytes, 0); ok(not Tex.owns(c, "ta"))
end)
