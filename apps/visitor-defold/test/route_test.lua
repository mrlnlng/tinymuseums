-- The html5 address rules (lua/route.lua), under plain LuaJIT with no engine: the paths, the old
-- ?room= name, the first-place replace vs later push, and a popstate that must not push again.
-- The real browser half is scripts/lab-route.mjs.
package.path = "./?.lua;" .. package.path
local Route = require "lua.route"

test("hall addresses", function()
  eq(Route.parse("/museum", "").room, "hall")
  eq(Route.parse("/museum/", "").room, "hall")
  eq(Route.parse("/museum?tm=1", "").room, "hall")
  eq(Route.path_for({ room = "hall" }), "/museum")
end)

test("atelier and pond addresses", function()
  eq(Route.parse("/museum/atelier", "").room, "atelier")
  eq(Route.parse("/museum/pond", "").room, "pond")
  eq(Route.parse("/museum/atelier/", "?tm=1").room, "atelier")
  eq(Route.path_for({ room = "atelier" }), "/museum/atelier")
  eq(Route.path_for({ room = "pond" }), "/museum/pond")
end)

test("a member room address carries its slug", function()
  local place = Route.parse("/museum/r/r-cozy", "")
  eq(place.room, "personal")
  eq(place.slug, "r-cozy")
  eq(Route.path_for(place), "/museum/r/r-cozy")
  -- The loaded slug wins over a stale request value (the room controller's loaded place is the truth).
  eq(Route.path_for({ room = "personal", slug = "r-old" }, "r-new"), "/museum/r/r-new")
end)

test("the old ?room= address names the same room, and is canonicalised", function()
  local place = Route.parse("/museum", "?tm=1&room=r-cozy")
  eq(place.room, "personal")
  eq(place.slug, "r-cozy")
  eq(Route.parse("/museum", "?room=r-cozy&paintings=3").slug, "r-cozy")
  -- A slug with characters outside [a-z0-9-] is not a slug: it names the hall, never a rewritten room.
  eq(Route.parse("/museum", "?room=../evil").room, "hall")
  eq(Route.parse("/museum/r/R-Cozy", "").room, "hall")
  eq(Route.parse("/museum/r/../evil", "").room, "hall")
  eq(Route.path_for({ room = "personal", slug = "R-Cozy" }), "/museum")
  eq(Route.path_for({ room = "personal", slug = "../evil" }), "/museum")
end)

test("an unknown or partial address is the hall", function()
  eq(Route.parse("/museum/r/", "").room, "hall")
  eq(Route.parse("/museum/nowhere", "").room, "hall")
  eq(Route.parse("/elsewhere", "").room, "hall")
  eq(Route.path_for({ room = "landing" }), "/")
end)

test("native builds never call html5.*", function()
  local had = html5
  html5 = nil
  eq(Route.initial().room, "hall")
  eq(Route.enabled(), false)
  Route.entered("atelier", nil)
  eq(Route.poll(1), nil)
  html5 = had
end)

-- A minimal browser: the template's initial object, location.pathname, take() and write(). The real
-- JS is checked in the lab; here only the Lua decisions are.
test("first place replaces, later places push, popstate only replaces", function()
  local had_html5, had_json = html5, json
  local current, pop, taken, writes = "/museum", "", "", {}
  local initial = '{"path":"/museum","search":"?tm=1","enabled":true}'
  json = {
    decode = function(raw)
      if raw == initial then return { path = "/museum", search = "?tm=1", enabled = true } end
      if raw == taken and taken ~= "" then
        if taken:find("room=") then return { path = "/museum", search = "?room=r-cozy" } end
        return { path = "/museum", search = "" }
      end
      return nil
    end,
    encode = function(value) return '"' .. tostring(value) .. '"' end,
  }
  html5 = {
    run = function(js)
      if js:find("__tmRoute&&window.__tmRoute.initial", 1, true) then return initial end
      if js:find("__tmRoute.take", 1, true) then taken = pop; pop = ""; return taken end
      if js:find("location.pathname", 1, true) then return current end
      if js:find("__tmRoute.write", 1, true) then
        local path, mode = js:match('write%("([^"]+)",%s*"([^"]+)"%)')
        writes[#writes + 1] = (path or "?") .. " " .. (mode or "?")
        if mode ~= "replace" or path ~= current then current = path or current end
        return ""
      end
      return ""
    end,
  }

  eq(Route.initial().room, "hall")
  eq(Route.enabled(), true)
  -- The first place on load replaces the entry it was opened on.
  Route.entered("hall", nil)
  eq(#writes, 1)
  eq(writes[1], "/museum replace")
  -- A player change is one new entry.
  Route.entered("atelier", nil)
  eq(#writes, 2)
  eq(writes[2], "/museum/atelier push")
  -- The browser already moved for a popstate; its place is not pushed again.
  current = "/museum"
  pop = '{"path":"/museum","search":""}'
  eq(Route.poll(0.11).room, "hall")
  eq(#writes, 2)
  -- A popstate that arrives with the old ?room= name is canonicalised on the same entry.
  current = "/museum"
  pop = '{"path":"/museum","search":"?room=r-cozy"}'
  local place = Route.poll(0.11)
  eq(place.room, "personal")
  eq(place.slug, "r-cozy")
  eq(#writes, 3)
  eq(writes[3], "/museum/r/r-cozy replace")

  html5, json = had_html5, had_json
  html5 = nil
  Route.initial() -- leave the module disabled for any later test
  html5 = had_html5
end)

-- Back/Forward (H2-20): a pop-sourced load never pushes, and a load that finishes after a Back has
-- moved elsewhere (a door the visitor had already left behind) writes nothing either.
test("pop-sourced loads replace only; a stale load under a pop never pushes", function()
  local had_html5, had_json = html5, json
  local current, search, pop, writes = "/museum", "", "", {}
  local initial = '{"path":"/museum","search":"?tm=1","enabled":true}'
  json = {
    decode = function(raw)
      if raw == initial then return { path = "/museum", search = "?tm=1", enabled = true } end
      if raw == '{"path":"/museum/atelier","search":""}' then return { path = "/museum/atelier", search = "" } end
      if raw == '{"path":"/museum/pond","search":""}' then return { path = "/museum/pond", search = "" } end
      return nil
    end,
    encode = function(value) return '"' .. tostring(value) .. '"' end,
  }
  html5 = {
    run = function(js)
      if js:find("__tmRoute&&window.__tmRoute.initial", 1, true) then return initial end
      if js:find("__tmRoute.take", 1, true) then local t = pop; pop = ""; return t end
      if js:find("location.search", 1, true) then return search end
      if js:find("location.pathname", 1, true) then return current end
      if js:find("__tmRoute.write", 1, true) then
        local path, mode = js:match('write%("([^"]+)",%s*"([^"]+)"%)')
        writes[#writes + 1] = (path or "?") .. " " .. (mode or "?")
        if mode ~= "replace" or path ~= current then current = path or current end
        return ""
      end
      return ""
    end,
  }

  Route.initial()
  Route.entered("hall", nil) -- the first place replaces the entry it opened on
  eq(#writes, 1)
  eq(writes[1], "/museum replace")

  -- A Back to the atelier: the poll canonicalises (nothing to change here) and the load never pushes.
  current = "/museum/atelier"
  pop = '{"path":"/museum/atelier","search":""}'
  eq(Route.poll(0.11).room, "atelier")
  eq(#writes, 1)
  Route.entered("atelier", nil, "pop")
  eq(#writes, 1)

  -- A Back to the pond while an atelier door push is still loading: the atelier load is stale.
  current = "/museum/pond"
  pop = '{"path":"/museum/pond","search":""}'
  eq(Route.poll(0.11).room, "pond")
  Route.entered("atelier", nil)
  eq(#writes, 1)
  Route.entered("pond", nil, "pop")
  eq(#writes, 1)

  -- Once the pop is spent, a later player place pushes again.
  Route.entered("atelier", nil)
  eq(#writes, 2)
  eq(writes[2], "/museum/atelier push")

  html5, json = had_html5, had_json
  html5 = nil
  Route.initial() -- leave the module disabled for any later test
  html5 = had_html5
end)
