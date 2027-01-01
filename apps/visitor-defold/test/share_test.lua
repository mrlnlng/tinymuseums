local Share = require "lua.share"
local Route = require "lua.route"

test("share: the system share sheet, then the clipboard, keeping the text's new lines", function()
  local js = Share.js("a\nb's \"c\"")
  ok(js:find("navigator.share({text:t})", 1, true)); ok(js:find("navigator.clipboard.writeText(t)", 1, true))
  ok(js:find("AbortError", 1, true)); ok(js:find([[("a\nb's \"c\"")]], 1, true), js)
end)

test("share: each shared link opens its own game", function()
  for name, path in pairs(Share.PATHS) do
    local at, search = path:match("^([^?]+)(%?.*)$")
    eq(Route.game_of(at, search), name)
  end
end)

test("share: the score and the link are in the words", function()
  eq(Share.odyssey_text("1,940", "https://x/a"), "I scored 1,940 points in The Odyssey Dash at Inspiratiq’s Tiny Museum! Can you beat me?\nhttps://x/a")
  eq(Share.catch_text("Moon Koi", 42.25, "https://x/b"):match("pond: (.-)!"), "Moon Koi, 42.2 cm")
end)
