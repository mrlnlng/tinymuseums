-- lua/signs.lua: the lobby's sign text where the web's overlay puts it, and a plaque over each labelled door.
local Signs = require "lua.signs"
local Layers = require "lua.layers"
local function near(a, b) ok(math.abs(a - b) < 1e-3, ("%s ~= %s"):format(a, b)) end

test("signs: the labels sit in the hall's overlay, under the visitor it must not hide", function()
  ok(Signs.LABEL_Z < Layers.PLAYER - 0.02, "the visitor and its floor shadow draw over the sign text and arrow")
  ok(Signs.LABEL_Z > Layers.NPC.badge, "the overlay text still draws over the NPC layer")
  ok(Signs.LABEL_Z > Signs.SIGN.z, "and over its plaques")
end)

test("signs: Visitor Center on the lobby plaque and To Exhibition on the post, sized as placeLabel sizes them", function()
  local s = Signs.lobby()
  eq(#s.plaques, 3)
  local sign, words, arrow = s.labels[1], s.labels[2], s.marks[1]
  eq(sign.text, "VISITOR CENTER"); ok(sign.tracking)
  near(sign.x, 0.165); near(sign.y, 3.007); near(sign.em, 1.977 * 0.76 * 0.12)
  -- lobby.ts marks.direction: the post's panel, 190 of its 240 px wide, 88 px down from its top.
  near(words.x, 6.1); near(words.em, 0.95 * 0.136)
  local mark_y = 0.904 - 88 * (1.17 / 233)
  ok(words.y > mark_y and arrow.y < mark_y, "the words above the mark, the arrow below")
  eq(arrow.image, "arrow"); eq(#s.labels, 2)
  -- The plaque's slices meet edge to edge, centred on the sign.
  local l, m, r = s.plaques[1], s.plaques[2], s.plaques[3]
  near(l.x + l.w / 2, m.x - m.w / 2); near(m.x + m.w / 2, r.x - r.w / 2)
  near((l.x - l.w / 2 + r.x + r.w / 2) / 2, 0.165)
end)

test("signs: only doors with a label get a plaque and their name over it", function()
  local d = Signs.doors({ { x = -3.6, scale = 1, label = "Atelier" }, { x = 17.3, scale = 0.3, label = "" }, { x = 30, label = nil } })
  eq(#d.labels, 1); eq(#d.plaques, 3)
  eq(d.labels[1].text, "ATELIER")
  near(d.labels[1].y, 3.007) -- a full-height door's sign hangs where the entrance's does
  local small = Signs.doors({ { x = 5, scale = 0.5, label = "Pond" } })
  near(small.labels[1].y, 3.007 - 1.4)
end)

test("signs: a member's long room name wraps onto two readable lines; a fixed door's sign is unchanged", function()
  local function lines(name) local l, k = Signs.fit(name); return table.concat(l, "|"), k end
  eq(lines("Mimi Moss"), "Mimi Moss"); eq(select(2, lines("Mimi Moss")), 1)
  eq(lines("Juniper and Otto's Den"), "Juniper and|Otto's Den")
  eq(lines("Bartholomew Featherstonehaugh the Third of Kent"), "Bartholomew|Featherstonehau...")
  eq(lines("Featherstonehaughington"), "Featherstonehau...")
  eq(lines("Élodie Éléonore Ève"), "Élodie|Éléonore Ève")
  for _, name in ipairs({ "Bartholomew Featherstonehaugh the Third of Kent", "a b c d e f g h i j k l m n o p q r s", "Featherstonehaughington" }) do
    local _, k = lines(name); ok(k >= Signs.FIT_MIN, name)
  end
  local long = Signs.doors({ { x = -5, scale = 1, label = "Juniper and Otto's Den", fit = true } })
  eq(#long.labels, 2); ok(long.labels[1].y > long.labels[2].y, "the first line is on top")
  eq(long.plaques[1].image, "glow"); ok(long.plaques[1].z < long.plaques[2].z, "the glow is behind the plaque")
  near(long.plaques[2].y - long.plaques[2].h / 2, 3.007 - Signs.SIGN.height / 2) -- the same foot as a one-line plaque
  eq(Signs.doors({ { x = 1, scale = 1, label = "Costume Atelier" } }).plaques[1].image, "plaque-l")
end)
