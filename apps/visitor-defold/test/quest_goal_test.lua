-- lua/quest_goal.lua: the goal pill's line, read from the letters progress.
local L = require "lua.letters"
local G = require "lua.quest_goal"

local function started()
  return L.record_event(L.start_progress(false), "welcome")
end

test("quest goal: nothing to show before the progress is known or a letter has come", function()
  eq(G.goal(nil), nil)
  eq(G.goal(L.start_progress(false)), nil)
end)

test("quest goal: the first step names the quest and counts it, and a waiting letter is unread", function()
  local p = started()
  local g = G.goal(p)
  eq(g.text, "Visit the paintings 0/3")
  eq(g.id, 0)
  eq(g.unread, true)
  p = L.open_letter_progress(p, 0)
  eq(G.goal(p).unread, false)
  p = L.record_event(p, "view-artwork", "a")
  g = G.goal(p)
  eq(g.text, "Visit the paintings 1/3")
  eq(g.id, 0, "a count going up keeps the same step")
end)

test("quest goal: the next step arrives with a new id once the last is done", function()
  local p = started()
  for _, piece in ipairs({ "a", "b", "c" }) do p = L.record_event(p, "view-artwork", piece) end
  local g = G.goal(p)
  eq(g.id, 1)
  eq(g.text, "Play a mini-game")
end)

test("quest goal: the page is told with escaped JSON, or null", function()
  eq(G.page_js(nil):find("window.__tmQuestGoal=null;", 1, true), 1)
  local js = G.page_js({ text = 'a "b"', id = 3, unread = true })
  ok(js:find('{"text":"a \\"b\\"","id":3,"unread":true}', 1, true))
end)
