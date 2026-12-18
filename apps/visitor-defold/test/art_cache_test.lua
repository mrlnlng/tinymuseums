local Cache = require "lua.art_cache"

test("art cache: the wall's picture is kept for the viewer, bounded, and never downgraded", function()
  Cache.clear()
  ok(Cache.put("a", { body = string.rep("x", 100), kind = "art", width = 320, height = 457 }))
  eq(Cache.get("a").kind, "art")
  -- The framed 640 replaces the artwork preview.
  ok(Cache.put("a", { body = string.rep("y", 300), kind = "framed", width = 453, height = 640 }))
  eq(Cache.get("a").kind, "framed"); eq(Cache.bytes(), 300)
  -- A late, smaller picture does not replace it.
  ok(not Cache.put("a", { body = "z", kind = "art", width = 320, height = 457 }))
  eq(Cache.get("a").kind, "framed")
  -- Oldest goes first past the cap.
  local old = Cache.MAX_BYTES
  Cache.MAX_BYTES = 500
  ok(Cache.put("b", { body = string.rep("b", 300), kind = "art", width = 1, height = 1 }))
  eq(Cache.get("a"), nil); eq(Cache.get("b").kind, "art"); eq(Cache.bytes(), 300)
  ok(not Cache.put("c", { body = string.rep("c", 600) }), "too big to keep")
  ok(not Cache.put(nil, { body = "x" })); eq(Cache.get(nil), nil)
  Cache.MAX_BYTES = old
  Cache.clear()
end)
