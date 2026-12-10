-- lua/talk_card.lua: the paged speech card shared by Peanut's help desk and the pond's NPC cards.
local T = require "lua.talk_card"

test("talk card: the typewriter reveals UTF-8 a character at a time and pauses on punctuation", function()
  local text = "Hello, pond! You’re here."
  eq(T.visible(text, 1000), text)
  eq(T.visible(text, 0), "")
  eq(T.visible(text, 5), "Hello")
  eq(T.pause("."), T.SENTENCE_PAUSE)
  eq(T.pause(","), T.CLAUSE_PAUSE)
  eq(T.pause("a"), 0)
  local counts, done = T.reveal({ text }, 0)
  eq(done, false); eq(counts[1], 0)
  counts, done = T.reveal({ text }, 1 / T.SPEED + 1e-6)
  eq(done, false); eq(counts[1], 1)
  counts, done = T.reveal({ text }, T.duration({ text }))
  eq(done, true); eq(T.visible(text, counts[1]), text)
end)

test("talk card: the last page can set its own action instead of the help desk's report link", function()
  local measure = function() return 3 end
  local page = { paragraphs = { "Hi." }, last = true }
  local L = T.card_layout(390, 844, page, measure)
  eq(L.next.label, T.DONE_LABEL)
  eq(L.report, nil)
  eq(L.label.text, T.PEANUT)
  local mine = T.card_layout(1366, 768, page, measure, {
    label_text = "MARLOW · POND KEEPER", done_label = "DONE",
  })
  eq(mine.label.text, "MARLOW · POND KEEPER")
  eq(mine.next.label, "DONE")
  eq(mine.mode, "landscape")
end)
