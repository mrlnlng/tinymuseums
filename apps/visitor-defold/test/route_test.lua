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

test("the Studio address (SA-02)", function()
  eq(Route.parse("/museum/studio", "").room, "studio")
  eq(Route.parse("/museum/studio/", "?tm=1").room, "studio")
  eq(Route.path_for({ room = "studio" }), "/museum/studio")
  -- It is not a door room: ?from= is dropped, like a member room.
  eq(Route.parse("/museum/studio", "?from=atelier").from, nil)
  eq(Route.path_for({ room = "studio", from = "atelier" }), "/museum/studio")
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
  -- M11: the landing page is "/" on the web, not an address this player writes.
  eq(Route.path_for({ room = "landing" }), nil)
end)

-- M9: ?from=<door> as apps/web links.ts hrefFor writes it, and the doors packages/core links by default.
test("a room address keeps its ?from= door; the hall's names where it arrives", function()
  local p = Route.parse("/museum/atelier", "?from=gallery&tm=1")
  eq(p.room, "atelier"); eq(p.from, "gallery")
  eq(Route.path_for(p), "/museum/atelier?from=gallery")
  p = Route.parse("/museum", "?tm=1&from=atelier")
  eq(p.room, "hall"); eq(p.from, "atelier")
  eq(Route.path_for(p), "/museum?from=atelier")
  eq(Route.from_room("hall", "atelier"), "atelier", "the hall steps out of its atelier door")
  eq(Route.from_room("hall", "nowhere"), nil)
  eq(Route.from_room("atelier", "gallery"), nil, "only the hall places an arrival by Session.from")
  p = Route.parse("/museum/pond", "?from=pond-hall-1")
  eq(Route.path_for(p), "/museum/pond?from=pond-hall-1", "an address's door is kept as it was")
  -- Not a door id: dropped (and so canonicalised away), never rewritten.
  eq(Route.parse("/museum", "?from=Atelier").from, nil)
  eq(Route.parse("/museum", "?from=" .. string.rep("a", 25)).from, nil)
  eq(Route.parse("/museum/atelier", "?from=").from, nil)
  -- A member room has no door on the web; ?room= wins on /museum.
  eq(Route.parse("/museum/r/r-cozy", "?from=hall").from, nil)
  eq(Route.parse("/museum", "?room=r-cozy&from=atelier").room, "personal")
  eq(Route.path_for({ room = "atelier" }), "/museum/atelier")
  eq(Route.path_for({ room = "personal", slug = "r-cozy", from = "x" }), "/museum/r/r-cozy")
  -- links.ts: hall -> atelier arrives at the gallery door; the atelier's door -> the hall's atelier
  -- door; the pond's gate -> the hall's entrance (no door); the hall into the pond opens at its opening.
  eq(Route.arrival("atelier", "hall", nil), "gallery")
  eq(Route.arrival("hall", "atelier", "atelier"), "atelier")
  eq(Route.arrival("hall", "pond", "pond"), nil)
  eq(Route.arrival("pond", "hall", nil), nil)
  eq(Route.arrival("hall", "atelier", nil), nil, "not through the atelier's door (a Back, a hook)")
  eq(Route.arrival("personal", "hall", nil), nil)
end)

test("slug_of rejects anything outside [a-z0-9-] (R6-13)", function()
  eq(Route.slug_of("r-cozy"), "r-cozy")
  eq(Route.slug_of("R-Cozy"), nil)
  eq(Route.slug_of("../evil"), nil)
  eq(Route.slug_of(""), nil)
  eq(Route.slug_of(nil), nil)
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
test("a canonical first place writes nothing, later places push, popstate only replaces", function()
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
  -- The first place on load is already the address the page opened at: nothing to write (the page's
  -- own query and hash stay, as on the web).
  Route.entered("hall", nil)
  eq(#writes, 0)
  -- A player change is one new entry, naming the door it arrives by (M9).
  Route.entered("atelier", nil, nil, "gallery")
  eq(#writes, 1)
  eq(writes[1], "/museum/atelier?from=gallery push")
  -- The browser already moved for a popstate; its place is not pushed again.
  current = "/museum"
  pop = '{"path":"/museum","search":""}'
  eq(Route.poll(0.11).room, "hall")
  eq(#writes, 1)
  -- A popstate that arrives with the old ?room= name is canonicalised on the same entry.
  current = "/museum"
  pop = '{"path":"/museum","search":"?room=r-cozy"}'
  local place = Route.poll(0.11)
  eq(place.room, "personal")
  eq(place.slug, "r-cozy")
  eq(#writes, 2)
  eq(writes[2], "/museum/r/r-cozy replace")
  -- M11: the landing page writes nothing, and the hall after it is already the address.
  Route.entered("personal", "r-cozy", "pop")
  Route.entered("landing", nil)
  eq(#writes, 2)
  current = "/museum/r/r-cozy"
  Route.entered("hall", nil)
  eq(#writes, 3)
  eq(writes[3], "/museum push")

  html5, json = had_html5, had_json
  html5 = nil
  Route.initial() -- leave the module disabled for any later test
  html5 = had_html5
end)

-- Back/Forward (H2-20): a pop-sourced load never pushes, and a load that finishes after a Back has
-- moved elsewhere (a door the visitor had already left behind) writes nothing either.
test("pop-sourced loads replace only; a stale load under a pop never pushes", function()
  local had_html5, had_json = html5, json
  local current, search, pop, writes, waiting = "/museum", "", "", {}, false
  local initial = '{"path":"/museum","search":"?tm=1","enabled":true}'
  json = {
    decode = function(raw)
      if raw == initial then return { path = "/museum", search = "?tm=1", enabled = true } end
      if raw == '{"path":"/museum/atelier","search":""}' then return { path = "/museum/atelier", search = "" } end
      if raw == '{"path":"/museum/pond","search":""}' then return { path = "/museum/pond", search = "" } end
      if raw == '{"path":"/museum","search":""}' then return { path = "/museum", search = "" } end
      return nil
    end,
    encode = function(value) return '"' .. tostring(value) .. '"' end,
  }
  html5 = {
    run = function(js)
      if js:find("__tmRoute&&window.__tmRoute.initial", 1, true) then return initial end
      if js:find("__tmRoute.take", 1, true) then local t = pop; pop = ""; return t end
      if js:find("__tmRoute.pop?", 1, true) then return waiting and "1" or "" end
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
  current = "/museum/"
  Route.entered("hall", nil) -- a first place that is not canonical replaces the entry it opened on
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

  -- R6-2: a Back the 10 Hz poll has not taken yet when a door's room finishes loading. The browser
  -- already moved; pushing now would land on top of that entry and wipe Forward. Nothing is written,
  -- and the poll then hands the Back's place over.
  waiting = true
  current = "/museum"
  Route.entered("pond", nil)
  eq(#writes, 2)
  waiting = false
  pop = '{"path":"/museum","search":""}'
  eq(Route.poll(0.11).room, "hall")
  Route.entered("hall", nil, "pop")
  eq(#writes, 2)

  html5, json = had_html5, had_json
  html5 = nil
  Route.initial() -- leave the module disabled for any later test
  html5 = had_html5
end)

-- R6-11: a Back/Forward that arrives before the first place has loaded owns the address; the first
-- place does not replace over it (polled or not yet).
test("the first place never writes over a Back/Forward", function()
  local had_html5, had_json = html5, json
  local writes, waiting = {}, true
  local initial = '{"path":"/museum/atelier","search":"","enabled":true}'
  json = {
    decode = function(raw)
      if raw == initial then return { path = "/museum/atelier", search = "", enabled = true } end
      return nil
    end,
    encode = function(value) return '"' .. tostring(value) .. '"' end,
  }
  html5 = {
    run = function(js)
      if js:find("__tmRoute&&window.__tmRoute.initial", 1, true) then return initial end
      if js:find("__tmRoute.pop?", 1, true) then return waiting and "1" or "" end
      if js:find("location.pathname", 1, true) then return "/museum/" end
      if js:find("__tmRoute.write", 1, true) then writes[#writes + 1] = js; return "" end
      return ""
    end,
  }
  eq(Route.initial().room, "atelier")
  Route.entered("atelier", nil)
  eq(#writes, 0)
  html5, json = had_html5, had_json
  html5 = nil
  Route.initial()
  html5 = had_html5
end)

-- R2-16: a direct member-room address is not an entrance outside a test-hook build. A release build
-- lands in the hall and replaces the room URL; a Back to a room entry does the same.
test("a direct room address is the hall unless a test-hook build allows rooms", function()
  local had_html5, had_json = html5, json
  local current = "/museum/r/r-cozy"
  local initial = '{"path":"/museum/r/r-cozy","search":"?tm=1","enabled":true}'
  local pop = '{"path":"/museum/r/r-cozy","search":""}'
  local taken = ""
  json = {
    decode = function(raw)
      if raw == initial then return { path = "/museum/r/r-cozy", search = "?tm=1", enabled = true } end
      if raw == taken and taken ~= "" then return { path = "/museum/r/r-cozy", search = "" } end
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
        local path = js:match('write%("([^"]+)"')
        if path then current = path end
        return ""
      end
      return ""
    end,
  }
  -- The hook build still opens the room from the address (the room labs and replay harness).
  eq(Route.initial(true).room, "personal")
  eq(Route.initial(true).slug, "r-cozy")
  -- A release build is the hall and writes the hall URL over the room entry.
  eq(Route.initial(false).room, "hall")
  Route.entered("hall", nil)
  eq(current, "/museum")
  -- A Back to a room entry is the hall too, on the replaced entry.
  current = "/museum/r/r-cozy"
  local place = Route.poll(0.11, false)
  eq(place.room, "hall")
  eq(current, "/museum")
  html5, json = had_html5, had_json
  html5 = nil
  Route.initial()
  html5 = had_html5
end)

-- Owner QA: a release build opened at the site root starts on the landing page. /museum keeps its
-- routes, and a lab page (Session.hooks, ?tm=1, /__defold/) starts where it did.
test("a release build starts at the site root on the landing page", function()
  local had_html5, had_json = html5, json
  local current, loc, writes = "/", { path = "/", search = "", enabled = false }, {}
  json = {
    decode = function(raw) if raw == "INIT" then return loc end return nil end,
    encode = function(value) return '"' .. tostring(value) .. '"' end,
  }
  html5 = {
    run = function(js)
      if js:find("__tmRoute&&window.__tmRoute.initial", 1, true) then return "INIT" end
      if js:find("__tmRoute.take", 1, true) then return "" end
      if js:find("location.pathname", 1, true) then return current end
      if js:find("__tmRoute.write", 1, true) then
        local path, mode = js:match('write%("([^"]+)",%s*"([^"]+)"%)')
        writes[#writes + 1] = (path or "?") .. " " .. (mode or "?")
        if path then current = path end
        return ""
      end
      return ""
    end,
  }
  -- A plain bundle at "/" (the preview): landing, and no address is written under it.
  eq(Route.initial(false, true).room, "landing")
  eq(Route.enabled(), false)
  -- The labs' pages and switches keep the old start.
  eq(Route.initial(true, false).room, "hall")
  loc = { path = "/", search = "?tm=1", enabled = false }
  eq(Route.initial(false, true).room, "hall")
  loc = { path = "/__defold/", search = "", enabled = false }
  eq(Route.initial(false, true).room, "hall")
  -- /museum is unchanged.
  loc = { path = "/museum", search = "", enabled = true }
  eq(Route.initial(false, true).room, "hall")
  eq(Route.enabled(), true)
  -- A routed root is the landing too; the hall is a push over it and Back can return.
  current, loc, writes = "/", { path = "/", search = "", enabled = true }, {}
  eq(Route.initial(false, true).room, "landing")
  eq(Route.enabled(), true)
  Route.entered("landing", nil)
  eq(current, "/")
  eq(#writes, 0)
  Route.entered("hall", nil)
  eq(current, "/museum")
  eq(writes[1], "/museum push")
  -- A reload on the landing page lands on the landing page again.
  loc = { path = "/", search = "", enabled = true }
  eq(Route.initial(false, true).room, "landing")
  -- A native release app has no address; it opens at the same front door.
  html5 = nil
  eq(Route.initial(false, true).room, "landing")
  eq(Route.initial(true, false).room, "hall")
  html5, json = had_html5, had_json
  html5 = nil
  Route.initial()
  html5 = had_html5
end)

test("?play= names a game over the hall, and nothing else", function()
  eq(Route.game_of("/museum", "?play=bakery"), "bakery")
  eq(Route.game_of("/museum/", "?from=atelier&play=bakery"), "bakery")
  eq(Route.game_of("/", "?tm=1&play=bakery"), "bakery") -- the lab page
  eq(Route.game_of("/__defold/index.html", "?play=bakery"), "bakery")
  for _, search in ipairs({ "", "?play=", "?play", "?play=Bakery", "?play=fishing", "?play=bakery%22", "?replay=bakery" }) do
    eq(Route.game_of("/museum", search), nil)
  end
  eq(Route.game_of("/museum", "?play=odyssey"), "odyssey")
  eq(Route.game_of("/museum/pond", "?play=fishing"), "fishing")
  eq(Route.game_of("/", "?tm=1&play=fishing"), nil)
  eq(Route.game_of("/museum/pond", "?play=bakery"), nil)
  eq(Route.game_of("/museum/pond", "?play=odyssey"), nil)
  eq(Route.game_of("/museum/r/r-cozy", "?play=bakery"), nil)
  eq(Route.game_of("/", "?play=bakery"), nil) -- the landing page
end)

test("a stale hall door keeps its URL but has no return target", function()
  local place = Route.parse("/museum", "?from=removed-door")
  eq(Route.path_for(place), "/museum?from=removed-door")
  eq(Route.from_room(place.room, place.from), nil)
end)

test("route: ?hallRoom= names a room of the hall, on /museum alone, and is never written back", function()
  local place = Route.parse("/museum", "?hallRoom=balcony")
  eq(place.room, "hall"); eq(place.hall_room, "balcony"); eq(Route.path_for(place), "/museum")
  eq(Route.parse("/museum", "?from=atelier&hallRoom=annex-0").hall_room, "annex-0")
  eq(Route.parse("/museum/", "?hallRoom=doors-1&tm=1").hall_room, "doors-1")
  for _, bad in ipairs { "", "Great", "../x", "a%20b", ("a"):rep(25) } do eq(Route.parse("/museum", "?hallRoom=" .. bad).hall_room, nil, bad) end
  eq(Route.parse("/museum", "").hall_room, nil)
  eq(Route.parse("/museum/pond", "?hallRoom=gift").hall_room, nil)
  -- ?room= is a member's room, as before.
  local member = Route.parse("/museum", "?room=mia&hallRoom=gift")
  eq(member.room, "personal"); eq(member.slug, "mia"); eq(member.hall_room, nil)
end)
