-- lua/admin_tools.lua against apps/web/src/shared/components/AdminTools.tsx: the rows, labels,
-- disabled states, two-tap confirmations, notes and the reply shapes its three calls answer with.
package.path = "./?.lua;" .. package.path

local Admin = require "lua.admin_tools"

local function row(rows, id)
  for _, r in ipairs(rows) do if r.id == id then return r end end
end

local function labels(rows)
  local out = {}
  for i, r in ipairs(rows) do out[i] = r.id .. "=" .. r.label end
  return table.concat(out, "|")
end

test("admin tools: a member's idle rows and note are the web's", function()
  local rows, note = Admin.rows(Admin.new(), true)
  eq(labels(rows), "studio=Open the studio|unlock=Unlock everything + 1,000 stamps|closet=Start over in the closet|leave=Turn off admin mode")
  for _, r in ipairs(rows) do
    ok(not r.disabled, r.id .. " starts enabled")
    ok(not r.confirming, r.id .. " does not start confirming")
  end
  eq(note, "Every room item, wallpaper, costume and character, free. Spend the stamps knocking your room through.")
end)

test("admin tools: a guest sees Unlock and Start over disabled, Turn off enabled", function()
  local rows, note = Admin.rows(Admin.new(), false)
  ok(not row(rows, "studio").disabled)
  eq(row(rows, "unlock").disabled, true)
  eq(row(rows, "closet").disabled, true)
  ok(not row(rows, "leave").disabled) -- a guest turns admin mode off locally, without a second tap
  eq(note, "Sign in first; everything is added to your account.")
end)

test("admin tools: the off state has only the turn-back-on row", function()
  local a = Admin.new()
  a.off = true
  local rows, note = Admin.rows(a, true)
  eq(#rows, 1)
  eq(rows[1].id, "on")
  eq(rows[1].label, "Turn admin mode back on")
  ok(not rows[1].disabled)
  eq(note, "You are playing as anyone else would.")
end)

test("admin tools: working and confirmation labels and disables", function()
  local a = Admin.new()
  a.state = "working"
  local rows, note = Admin.rows(a, true)
  eq(row(rows, "unlock").label, "Unlocking…")
  eq(row(rows, "unlock").disabled, true)
  eq(note, "Every room item, wallpaper, costume and character, free. Spend the stamps knocking your room through.")

  a = Admin.new(); a.closet = "confirm"
  rows = Admin.rows(a, true)
  eq(row(rows, "closet").label, "Tap again: your room resets")
  eq(row(rows, "closet").confirming, true)
  ok(not row(rows, "closet").disabled)

  a.closet = "working"
  rows = Admin.rows(a, true)
  eq(row(rows, "closet").label, "Starting over…")
  eq(row(rows, "closet").disabled, true)

  a.closet = "error"
  rows = Admin.rows(a, true)
  eq(row(rows, "closet").label, "That did not work; try again")
  ok(not row(rows, "closet").disabled)

  a = Admin.new(); a.leaving = "confirm"
  rows, note = Admin.rows(a, true)
  eq(row(rows, "leave").label, "Tap again: unlocks and room reset")
  eq(row(rows, "leave").confirming, true)
  ok(not row(rows, "leave").disabled)
  eq(note, "Takes back everything unlocked and the admin stamps, and starts your room over in the closet.")

  a.leaving = "working"
  rows = Admin.rows(a, true)
  eq(row(rows, "leave").label, "Turning off…")
  eq(row(rows, "leave").disabled, true)

  a.leaving = "error"
  rows = Admin.rows(a, true)
  eq(row(rows, "leave").label, "That did not work; try again")
  ok(not row(rows, "leave").disabled)
end)

test("admin tools: the note follows the web's precedence", function()
  local a = Admin.new(); a.state = "done"
  eq(select(2, Admin.rows(a, true)), "Everything is yours. Find it in Decorate and the wardrobe.")
  a.state = "error"
  eq(select(2, Admin.rows(a, true)), "That did not work just now.")
  -- A guest's sign-in note wins over an unlock result, and the turn-off confirm wins over both.
  a.state = "done"
  eq(select(2, Admin.rows(a, false)), "Sign in first; everything is added to your account.")
  a.leaving = "confirm"
  eq(select(2, Admin.rows(a, false)), "Takes back everything unlocked and the admin stamps, and starts your room over in the closet.")
end)

test("admin tools: reopening the panel drops a half-finished confirm and results", function()
  local a = Admin.new()
  local view = a.view
  a.state, a.closet, a.leaving = "done", "confirm", "confirm"
  Admin.reopen(a)
  eq(a.view, view + 1)
  eq(a.state, "idle")
  eq(a.closet, "idle")
  eq(a.leaving, "idle")
  -- The fresh mount asks for two taps again.
  local rows = Admin.rows(a, true)
  eq(row(rows, "closet").label, "Start over in the closet")
  ok(not row(rows, "closet").confirming)
  eq(row(rows, "leave").label, "Turn off admin mode")
  ok(not row(rows, "leave").confirming)
end)

test("admin tools: unlock/undo answers must be the web's isBuyReply shape", function()
  local reply = { balance = 1000, items = { "frame:oak", "wall:rose" }, bait = { worm = 2 } }
  eq(Admin.wallet_reply(reply), true)
  eq(Admin.wallet_reply({ balance = 0, items = {}, bait = {} }), true)
  eq(Admin.wallet_reply(nil), false)
  eq(Admin.wallet_reply({ items = {}, bait = {} }), false)
  eq(Admin.wallet_reply({ balance = 0, bait = {} }), false)
  eq(Admin.wallet_reply({ balance = 0, items = {} }), false)
  eq(Admin.wallet_reply({ balance = 0, items = { "ok", 7 }, bait = {} }), false)
  eq(Admin.wallet_reply({ balance = 0, items = {}, bait = { worm = "2" } }), false)
  eq(Admin.wallet_reply({ balance = "0", items = {}, bait = {} }), false)
end)

test("admin tools: the closet answer needs a string slug", function()
  eq(Admin.closet_reply({ slug = "r-Cozy" }), "r-Cozy")
  eq(Admin.closet_reply({ slug = 7 }), nil)
  eq(Admin.closet_reply({}), nil)
  eq(Admin.closet_reply(nil), nil)
end)

test("admin tools: the three calls are the web's routes", function()
  eq(Admin.REQ.unlock.method, "POST")
  eq(Admin.REQ.unlock.path, "api/wallet/admin")
  eq(Admin.REQ.closet.method, "POST")
  eq(Admin.REQ.closet.path, "api/rooms/closet")
  eq(Admin.REQ.undo.method, "DELETE")
  eq(Admin.REQ.undo.path, "api/wallet/admin")
  eq(Admin.OFF_KEY, "tm_admin_off")
  eq(Admin.STAMPS, 1000)
  eq(Admin.LABEL_UNLOCK, "Unlock everything + 1,000 stamps")
end)

test("admin tools: an installed app opens the web Studio with one slash", function()
  eq(Admin.studio_url("https://museum.example"), "https://museum.example/studio")
  eq(Admin.studio_url("https://museum.example/"), "https://museum.example/studio")
  eq(Admin.studio_url("https://museum.example///"), "https://museum.example/studio")
  eq(Admin.studio_url("http://localhost:3000"), "http://localhost:3000/studio")
  eq(Admin.studio_url(nil), nil)
  eq(Admin.studio_url(""), nil)
end)

local function read(path)
  local f = assert(io.open(path, "rb"), path)
  local s = f:read("*a")
  f:close()
  return s
end

test("admin tools: the HUD wires the reopen, reply checks and routes", function()
  local src = read("main/gui/hud.gui_script")
  ok(src:find("Admin.reopen(self.admin)", 1, true), "panel open does not reset the mount")
  ok(src:find("Admin.wallet_reply(r)", 1, true), "unlock/undo do not check the wallet reply")
  ok(src:find("Admin.closet_reply(r)", 1, true), "the closet does not check the slug")
  ok(src:find("Admin.REQ.unlock", 1, true) and src:find("Admin.REQ.undo", 1, true), "admin routes are not the module's")
  ok(src:find('path = "api/wallet/admin"', 1, true) == nil, "the HUD still hard-codes an admin path")
end)

test("admin tools: Open the studio reaches the owner gate", function()
  local src = read("main/gui/hud.gui_script")
  -- The game Studio's own session check opens its sign-in at /museum/studio.
  ok(src:find('if html5 then Session.enter("studio")', 1, true), "the game Studio is not entered at /museum/studio")
  -- An installed app opens the web /studio, whose page redirects to the owner sign-in.
  ok(src:find("Admin.studio_url(Site.base(\"tiny.api_base\"))", 1, true), "the web Studio URL is not built from the site base")
  ok(src:find('base .. "studio"', 1, true) == nil, "the HUD still joins the Studio URL without a slash")
end)

test("admin tools: the test switch is opt-in and the gamma build turns it on", function()
  -- AdminTools appears only in a build whose project has tiny.test_switches = 1.
  ok(read("game.project"):find("test_switches = 0", 1, true), "a plain release build would show Admin mode")
  ok(read("settings/test-switches.settings"):find("test_switches = 1", 1, true), "the test-switch overlay does not turn it on")
  -- build.sh adds that overlay only when TEST_SWITCHES is set ...
  ok(read("scripts/build.sh"):find("TEST_SWITCHES:+--settings settings/test-switches.settings", 1, true),
    "build.sh does not add the test-switch overlay")
  -- ... and Amplify sets it on the gamma branch only, like the web's NEXT_PUBLIC_TEST_SWITCHES.
  local amplify = read("../../amplify.yml")
  ok(amplify:find('TEST_SWITCHES=$([ "$AWS_BRANCH" = gamma ] && echo 1) bash scripts/build.sh html5', 1, true),
    "the deployed game build is not tied to the gamma branch")
  ok(read("../web/next.config.ts"):find("process.env.AWS_BRANCH === 'gamma' ? 'on' : ''", 1, true),
    "the server's ADMIN_MODE build flag is not tied to the gamma branch")
end)
