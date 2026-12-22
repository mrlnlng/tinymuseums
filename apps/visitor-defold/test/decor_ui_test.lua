-- lua/decor_ui.lua against the boxes the web measured at 390x844 (scripts/room-web-ref.mjs boxes.json):
-- r-closet's owner, the drawer on All with the messes hint, letter 1 open.
local UI = require "lua.decor_ui"

local SAFE = { top = 0, right = 0, bottom = 0, left = 0 }
local function box(name, r, x, y, w, h, tol)
  tol = tol or 0.6
  for k, v in pairs({ x = x, y = y, w = w, h = h }) do
    if v then ok(math.abs(r[k] - v) < tol, ("%s.%s %s ~= %s"):format(name, k, r[k], v)) end
  end
end

test("decor_ui: the Decorate button and the mailbox sit where the web puts them", function()
  local L = UI.idle(390, 844, SAFE, 85.4)
  box("enter", L.enter, 178.8, 778.9, 125.4, 38.1)
  box("mailbox", L.mailbox, 12, 12, 62.7, 55) -- measured mid-bob at 10.8
  box("envelope", L.envelope, 25.3, 21, 36, 28)
  box("badge", L.badge, 58.7, 8, 20, 20)
end)

test("decor_ui: a phone's mailbox gets a 44 px touch area and a readable caption", function()
  local L = UI.idle(1183, 441, SAFE, 0, { phone = true })
  box("mailbox art", L.mailbox, 12, 12, 62.7, 55)
  ok(L.mailbox_hit.w >= L.mailbox.w and L.mailbox_hit.h >= L.mailbox.h, "the touch area covers the art")
  -- One layout px is 0.7 page px in the side drawer: 65 x 0.7 is 45.5 CSS px tall.
  ok(L.mailbox_hit.h * 0.7 >= 44, "the tongue's target is at least 44 CSS px")
  eq(L.label_font, 13)
  local C = UI.idle(390, 844, SAFE, 85.4)
  eq(C.mailbox_hit, C.mailbox, "a computer keeps the web's own box")
  eq(C.label_font, UI.FONT.mailbox_label)
end)

test("decor_ui: the drawer, its head, chips, hint and cards match the web drawer", function()
  local L = UI.drawer(390, 844, { caption_lines = 2, done_text_w = 49.4, hint = true })
  box("drawer", L.drawer, 0, 574.7, 390, 269.3)
  box("head", L.head, 8, 585.7, 374, 72.2)
  box("stars", L.stars, 8, 592.2, 95.6, 20)
  box("caption", L.caption, 8, 621.7, 228.6, 25.2)
  box("bar", L.bar, 8, 649.9, 228.6, 8)
  box("dot", L.dot, 246.6, 617.8, 8, 8)
  box("undo", L.undo, 260.6, 604.8, 34, 34)
  box("done", L.done, 300.6, 606.4, 81.4, 30.8) -- measured mid-pulse (scale 1.025) at 299.6, 606, 83.4, 31.6
  box("chips", L.chips, 8, 662.9, 374, 30)
  box("hint", L.hint, 14, 699.9, 362, 22)
  box("cards", L.cards, 8, 726.9, 374, 109.1)
  box("card 1", UI.card(L.cards, 1), 8, 735.9, 80, 94.1)
  box("card 2", UI.card(L.cards, 2), 96, 735.9, 80, 94.1)
  box("art", UI.card(L.cards, 1).art, 20, 745.9, 56, 48)
  near(L.meter_name.x, 111.6, 0.6)
end)

test("decor_ui: chips run on from All with their bubbles", function()
  local L = UI.drawer(390, 844, { caption_lines = 2, done_text_w = 49.4, hint = true })
  -- Label widths at 12.5 px as the web measured them (chip width less 28), In room's count bubble 35.
  local chips = UI.chips(L.chips, { 19, 58, 28, 74, 50, 30, 42 }, { 0, 0, 0, 0, 0, 0, 35 })
  local want = { { 8, 47 }, { 61, 86 }, { 153, 56 }, { 215, 102 }, { 323, 78 }, { 407, 58 }, { 471, 111 } }
  for i, w in ipairs(want) do box("chip " .. i, chips[i], w[1], 662.9, w[2], 30, 1) end
end)

test("decor_ui: the letter sheet stacks kicker, title, paragraphs, signature and quest", function()
  local L = UI.sheet(390, 844, { title_lines = 1, paragraphs = { 1, 7 }, quest = true })
  eq(L.sheet.x, 16); eq(L.sheet.w, 358)
  -- The web's sheet turns -0.6deg, so its measured boxes are bounding boxes: compare offsets.
  -- A box's top right corner rises 0.0105 of its width from the sheet's middle: unturned, the sheet's
  -- top is 232.5 and each text box's top 1.65 px below its measured one; x moves up to 1.5 px with the turn.
  local top = L.sheet.y
  box("title", { x = L.title.x, y = L.title.y - top }, 38.5, 273.8 + 1.65 - 232.5, nil, nil, 2)
  box("p1", { x = L.paragraphs[1].x, y = L.paragraphs[1].y - top }, 38.9, 313 + 1.65 - 232.5, nil, nil, 2)
  box("p2", { x = L.paragraphs[2].x, y = L.paragraphs[2].y - top }, 38.9, 347 + 1.65 - 232.5, nil, nil, 2)
  box("signature", { y = L.signature.y - top }, nil, 509.9 + 1.65 - 232.5, nil, nil, 2)
  box("quest", { y = L.quest.y - top }, nil, 551.9 + 1.65 - 232.5, nil, nil, 2)
  ok(math.abs(L.sheet.h - 379) < 6, "sheet height " .. L.sheet.h)
  box("close", L.close, 332, nil, 34, 34, 4)
end)

test("decor_ui: sheet blocks stack under the signature, ahead of the quest", function()
  local L = UI.sheet(390, 844, { title_lines = 1, paragraphs = { 1 }, quest = true, blocks = { 50 }, title_cut = 68 })
  local b = L.blocks[1]
  ok(b.y > L.signature.y and b.h == 50 and b.w == 318 and L.quest.y >= b.y + 59.9, "block " .. b.y)
  eq(L.title.w, L.text_w - 68)
  eq(#UI.sheet(390, 844, { title_lines = 1, paragraphs = { 1 } }).blocks, 0)
end)

test("decor_ui: the toolbar rides above its thing and the toast is centred under the top", function()
  local t = UI.toolbar(200, 400)
  box("toolbar", t, 162, 350, 76, 40)
  box("toast", UI.toast(390, 100), 125, 70, 140, 34)
end)

test("decor_ui: reduced motion shortens the arrival iris to 1.4 s and cuts the plaque off with it", function()
  local iris, plaque, done = UI.arrival(1.3, false)
  near(iris, 0.5); near(plaque, 0.5); ok(not done)
  iris, plaque, done = UI.arrival(0.7, true)
  near(iris, 0.5); near(plaque, 0.7 / 2.6); ok(not done)
  iris, plaque, done = UI.arrival(1.4, true)
  near(iris, 1); ok(done)
end)

test("decor_ui: the broom has the web's 2.4-second scale and golden-halo pulse", function()
  local k0, a0 = UI.broom_pulse(0)
  local k1, a1 = UI.broom_pulse(1.2)
  local k2, a2 = UI.broom_pulse(2.4)
  near(k0, 1); near(a0, 0)
  near(k1, 1.06); near(a1, 1)
  near(k2, 1); near(a2, 0)
end)

test("decor_ui: shop and Room-tab cards grow with their names and buttons, as the web's do", function()
  near(UI.card_height(2), 94.1, 0.1)
  near(UI.card_height(3, 20), 130.2, 0.1) -- a shop card with a three-line name
  near(UI.card_height(1, 58.8, true), 170.8, 0.1) -- Knock through, four lines
  local xs, total = UI.row(8, { "label", "card", "card", "label", "card" })
  eq(xs[2], 33); eq(xs[3], 121); eq(xs[4], 209); eq(xs[5], 234)
  eq(total, 306)
end)

test("decor_ui: offline, the status words follow the dot and the meter narrows to make room", function()
  local plain = UI.drawer(390, 844, { caption_lines = 1, done_text_w = 60 })
  local off = UI.drawer(390, 844, { caption_lines = 1, done_text_w = 60, status_text_w = 90 })
  near(off.meter_w, plain.meter_w - 95)
  near(off.status.x, off.dot.x + 13)
  ok(off.status.x + 90 <= off.undo.x - 6 + 0.01, "the words end before the undo button")
  ok(off.caption.x + off.meter_w <= off.dot.x, "the caption wraps before the status")
end)

test("a decorating notice shows as a toast and goes when the room clears it", function()
  eq(UI.notice_step(nil, "There is no space for that right now. Move something or put it away.", nil), "show")
  eq(UI.notice_step("A", "A", "A"), nil)
  eq(UI.notice_step("A", "B", "A"), "show")
  eq(UI.notice_step("A", nil, "A"), "hide")
  -- Another toast (Saved!, a purchase) has replaced it: leave that one alone.
  eq(UI.notice_step("A", nil, "Saved! Visitors will see your room like this."), nil)
  eq(UI.notice_step(nil, nil, nil), nil)
  eq(UI.notice_step(nil, "", nil), nil)
end)

test("Juno's builds pill drops below the toolbar where it reaches it, and below an open chat", function()
  local UI = require "lua.decor_ui"
  local phone = { left = 221, header = 56, bottom = 82 }
  eq(UI.build_top(105, 180, 16, phone, 844), 64)
  eq(UI.build_top(105, 180, 16, { left = 221, header = 56, bottom = 462 }, 844), 470)
  eq(UI.build_top(593, 180, 16, { left = 1015, header = 80, bottom = 440 }, 768), 16) -- a computer: clear already
  eq(UI.build_top(105, 180, 16, nil, 844), 16)
end)
