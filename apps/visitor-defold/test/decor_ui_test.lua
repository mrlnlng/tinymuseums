-- lua/decor_ui.lua against the boxes the web measured at 390x844 (scripts/room-web-ref.mjs boxes.json):
-- letter 1 open.
local UI = require "lua.decor_ui"

local function box(name, r, x, y, w, h, tol)
  tol = tol or 0.6
  for k, v in pairs({ x = x, y = y, w = w, h = h }) do
    if v then ok(math.abs(r[k] - v) < tol, ("%s.%s %s ~= %s"):format(name, k, r[k], v)) end
  end
end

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

test("decor_ui: the toast is centred under the top", function()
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
